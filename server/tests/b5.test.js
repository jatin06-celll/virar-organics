import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import 'dotenv/config';
import app from '../src/app.js';
import { prisma } from '../src/config/prisma.js';
import { env } from '../src/config/env.js';
import { cancelOrder } from '../src/services/order.service.js';

const runId = crypto.randomUUID().slice(0, 8);
const created = {
  userIds: [],
  categoryIds: [],
  productIds: [],
};

let server;
let baseUrl;
let cat;
let cust1Token;
let cust1;
let cust2Token;
let cust2;
let adminToken;
let salesToken;

const VALID_ADDRESS = {
  fullName: 'Rohan Patil',
  phone: '+91 9876543210',
  line1: '12 MG Road, Virar West',
  line2: 'Near Station',
  city: 'Virar',
  state: 'Maharashtra',
  pincode: '401303',
};

async function createUserWithToken(label, role) {
  const passwordHash = await bcrypt.hash('Password123!', 10);
  const user = await prisma.user.create({
    data: {
      name: `B5 ${label}`,
      email: `b5-${label}-${runId}@example.com`,
      passwordHash,
      role,
    },
  });
  created.userIds.push(user.id);
  const token = jwt.sign({ sub: user.id }, env.JWT_SECRET, { algorithm: 'HS256', expiresIn: '1h' });
  return { user, token };
}

async function createProduct(name, pricePaise, stock, isActive = true) {
  const p = await prisma.product.create({
    data: {
      name: `${name}-${runId}`,
      description: 'Test product',
      pricePaise,
      imageUrl: 'https://example.com/p.jpg',
      stock,
      isActive,
      categoryId: cat.id,
    },
  });
  created.productIds.push(p.id);
  return p;
}

describe('PART B5 - Orders, checkout and stock-safety', () => {
  before(async () => {
    cat = await prisma.category.create({ data: { name: `b5-cat-${runId}` } });
    created.categoryIds.push(cat.id);

    ({ user: cust1, token: cust1Token } = await createUserWithToken('cust1', 'CUSTOMER'));
    ({ user: cust2, token: cust2Token } = await createUserWithToken('cust2', 'CUSTOMER'));
    ({ token: adminToken } = await createUserWithToken('admin', 'ADMIN'));
    ({ token: salesToken } = await createUserWithToken('sales', 'SALES'));

    await new Promise((resolve) => {
      server = app.listen(0, '127.0.0.1', () => {
        baseUrl = `http://127.0.0.1:${server.address().port}`;
        resolve();
      });
    });
  });

  after(async () => {
    if (created.userIds.length) {
      await prisma.order.deleteMany({ where: { userId: { in: created.userIds } } });
    }
    if (created.productIds.length) {
      await prisma.product.deleteMany({ where: { id: { in: created.productIds } } });
    }
    if (created.categoryIds.length) {
      await prisma.category.deleteMany({ where: { id: { in: created.categoryIds } } });
    }
    if (created.userIds.length) {
      await prisma.user.deleteMany({ where: { id: { in: created.userIds } } });
    }
    await new Promise((resolve, reject) => {
      server.close((err) => (err ? reject(err) : resolve()));
    });
    await prisma.$disconnect();
  });

  it('1. COD happy path: ignores client price, merges duplicate productIds, and decrements stock', async () => {
    const p1 = await createProduct('Ghee', 25000, 10);
    const p2 = await createProduct('Honey', 15000, 10);

    const res = await fetch(`${baseUrl}/api/orders`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${cust1Token}`,
      },
      body: JSON.stringify({
        items: [
          { productId: p1.id, qty: 2, pricePaise: 1 },
          { productId: p1.id, qty: 1, pricePaise: 1 },
          { productId: p2.id, qty: 2 },
        ],
        address: VALID_ADDRESS,
        paymentMethod: 'COD',
      }),
    });

    assert.equal(res.status, 201);
    const { order } = await res.json();
    assert.equal(order.status, 'PENDING');
    assert.equal(order.paymentMethod, 'COD');
    assert.equal(order.totalPaise, 25000 * 3 + 15000 * 2);
    assert.equal(order.items.length, 2);
    assert.equal(order.expiresAt, null);
    assert.equal(order.paidAt, null);
    assert.equal(order.refundRequired, false);
    assert.equal(order.address.phone, '9876543210');

    const dbP1 = await prisma.product.findUnique({ where: { id: p1.id } });
    const dbP2 = await prisma.product.findUnique({ where: { id: p2.id } });
    assert.equal(dbP1.stock, 7);
    assert.equal(dbP2.stock, 8);
  });

  it('2. qty > stock returns 409 OUT_OF_STOCK with available count and rolls back multi-item cart', async () => {
    const p1 = await createProduct('Oil', 10000, 5);
    const p2 = await createProduct('Salt', 5000, 2);

    const res = await fetch(`${baseUrl}/api/orders`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${cust1Token}`,
      },
      body: JSON.stringify({
        items: [
          { productId: p1.id, qty: 3 },
          { productId: p2.id, qty: 4 },
        ],
        address: VALID_ADDRESS,
        paymentMethod: 'COD',
      }),
    });

    assert.equal(res.status, 409);
    const body = await res.json();
    assert.equal(body.code, 'OUT_OF_STOCK');
    assert.equal(body.items.length, 1);
    assert.deepEqual(body.items[0], {
      productId: p2.id,
      name: p2.name,
      requested: 4,
      available: 2,
    });

    // First item must have rolled back to 5
    const dbP1 = await prisma.product.findUnique({ where: { id: p1.id } });
    const dbP2 = await prisma.product.findUnique({ where: { id: p2.id } });
    assert.equal(dbP1.stock, 5);
    assert.equal(dbP2.stock, 2);
  });

  it('3. Inactive product in cart is rejected with 409 OUT_OF_STOCK and stock untouched', async () => {
    const active = await createProduct('ActiveItem', 10000, 5, true);
    const inactive = await createProduct('InactiveItem', 10000, 5, false);

    const res = await fetch(`${baseUrl}/api/orders`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${cust1Token}`,
      },
      body: JSON.stringify({
        items: [
          { productId: active.id, qty: 1 },
          { productId: inactive.id, qty: 1 },
        ],
        address: VALID_ADDRESS,
        paymentMethod: 'COD',
      }),
    });

    assert.equal(res.status, 409);
    const body = await res.json();
    assert.equal(body.code, 'OUT_OF_STOCK');
    assert.equal(body.items[0].available, 0);

    const dbActive = await prisma.product.findUnique({ where: { id: active.id } });
    assert.equal(dbActive.stock, 5);
  });

  it('4. Empty cart and qty limits (0, 101) return 400 VALIDATION_ERROR', async () => {
    const p = await createProduct('LimitItem', 10000, 500);

    for (const items of [[], [{ productId: p.id, qty: 0 }], [{ productId: p.id, qty: 101 }]]) {
      const res = await fetch(`${baseUrl}/api/orders`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${cust1Token}`,
        },
        body: JSON.stringify({ items, address: VALID_ADDRESS, paymentMethod: 'COD' }),
      });
      assert.equal(res.status, 400);
      assert.equal((await res.json()).code, 'VALIDATION_ERROR');
    }
  });

  it('5. Same Idempotency-Key twice returns 200 with same order and single stock decrement', async () => {
    const p = await createProduct('IdemItem', 12000, 10);
    const key = crypto.randomUUID();
    const payload = JSON.stringify({
      items: [{ productId: p.id, qty: 2 }],
      address: VALID_ADDRESS,
      paymentMethod: 'COD',
    });

    const r1 = await fetch(`${baseUrl}/api/orders`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${cust1Token}`,
        'Idempotency-Key': key,
      },
      body: payload,
    });
    assert.equal(r1.status, 201);
    const b1 = await r1.json();

    const r2 = await fetch(`${baseUrl}/api/orders`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${cust1Token}`,
        'Idempotency-Key': key,
      },
      body: payload,
    });
    assert.equal(r2.status, 200);
    const b2 = await r2.json();

    assert.equal(b1.order.id, b2.order.id);
    const dbP = await prisma.product.findUnique({ where: { id: p.id } });
    assert.equal(dbP.stock, 8);
  });

  it('6. Two simultaneous requests with the same Idempotency-Key create only one order', async () => {
    const p = await createProduct('IdemRace', 12000, 10);
    const key = crypto.randomUUID();
    const payload = JSON.stringify({
      items: [{ productId: p.id, qty: 3 }],
      address: VALID_ADDRESS,
      paymentMethod: 'COD',
    });

    const reqInit = {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${cust1Token}`,
        'Idempotency-Key': key,
      },
      body: payload,
    };

    const [r1, r2] = await Promise.all([
      fetch(`${baseUrl}/api/orders`, reqInit),
      fetch(`${baseUrl}/api/orders`, reqInit),
    ]);

    const b1 = await r1.json();
    const b2 = await r2.json();
    const statuses = [r1.status, r2.status].sort((a, b) => a - b);
    assert.deepEqual(statuses, [200, 201]);
    assert.equal(b1.order.id, b2.order.id);

    const dbP = await prisma.product.findUnique({ where: { id: p.id } });
    assert.equal(dbP.stock, 7);
  });

  it('7. 10 parallel buyers of the last unit -> exactly 1 succeeds (201) and 9 get 409; final stock 0', async () => {
    const p = await createProduct('LastUnit', 10000, 1);
    const payload = JSON.stringify({
      items: [{ productId: p.id, qty: 1 }],
      address: VALID_ADDRESS,
      paymentMethod: 'COD',
    });

    const responses = await Promise.all(
      Array.from({ length: 10 }, () =>
        fetch(`${baseUrl}/api/orders`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${cust1Token}`,
          },
          body: payload,
        })
      )
    );

    const statusCounts = responses.reduce((acc, r) => {
      acc[r.status] = (acc[r.status] || 0) + 1;
      return acc;
    }, {});

    assert.equal(statusCounts[201], 1);
    assert.equal(statusCounts[409], 9);

    const dbP = await prisma.product.findUnique({ where: { id: p.id } });
    assert.equal(dbP.stock, 0);
  });

  it('8. Stock 5 and 10 parallel buyers -> exactly 5 succeed and 5 get 409; final stock 0', async () => {
    const p = await createProduct('FiveUnits', 10000, 5);
    const payload = JSON.stringify({
      items: [{ productId: p.id, qty: 1 }],
      address: VALID_ADDRESS,
      paymentMethod: 'COD',
    });

    const responses = await Promise.all(
      Array.from({ length: 10 }, () =>
        fetch(`${baseUrl}/api/orders`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${cust1Token}`,
          },
          body: payload,
        })
      )
    );

    const statusCounts = responses.reduce((acc, r) => {
      acc[r.status] = (acc[r.status] || 0) + 1;
      return acc;
    }, {});

    assert.equal(statusCounts[201], 5);
    assert.equal(statusCounts[409], 5);

    const dbP = await prisma.product.findUnique({ where: { id: p.id } });
    assert.equal(dbP.stock, 0);
  });

  it('9. 20 parallel orders with opposite cart orders [A,B] and [B,A] -> zero 500 errors (no deadlocks)', async () => {
    const pA = await createProduct('DeadlockA', 10000, 50);
    const pB = await createProduct('DeadlockB', 10000, 50);

    const requests = Array.from({ length: 20 }, (_, idx) => {
      const items =
        idx % 2 === 0
          ? [
              { productId: pA.id, qty: 1 },
              { productId: pB.id, qty: 1 },
            ]
          : [
              { productId: pB.id, qty: 1 },
              { productId: pA.id, qty: 1 },
            ];
      return fetch(`${baseUrl}/api/orders`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${cust1Token}`,
        },
        body: JSON.stringify({ items, address: VALID_ADDRESS, paymentMethod: 'COD' }),
      });
    });

    const responses = await Promise.all(requests);
    for (const res of responses) {
      assert.equal(res.status, 201);
    }

    const dbA = await prisma.product.findUnique({ where: { id: pA.id } });
    const dbB = await prisma.product.findUnique({ where: { id: pB.id } });
    assert.equal(dbA.stock, 30);
    assert.equal(dbB.stock, 30);
  });

  it('10. ADMIN and SALES tokens get 403 on POST /api/orders', async () => {
    const p = await createProduct('RoleItem', 10000, 10);
    const payload = JSON.stringify({
      items: [{ productId: p.id, qty: 1 }],
      address: VALID_ADDRESS,
      paymentMethod: 'COD',
    });

    for (const token of [adminToken, salesToken]) {
      const res = await fetch(`${baseUrl}/api/orders`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: payload,
      });
      assert.equal(res.status, 403);
      assert.equal((await res.json()).code, 'FORBIDDEN');
    }
  });

  it('11. GET /orders/my returns own orders newest first; another customer order returns 404', async () => {
    const p = await createProduct('OwnerItem', 10000, 10);

    const r1 = await fetch(`${baseUrl}/api/orders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${cust2Token}` },
      body: JSON.stringify({
        items: [{ productId: p.id, qty: 1 }],
        address: VALID_ADDRESS,
        paymentMethod: 'COD',
      }),
    });
    const o1 = (await r1.json()).order;

    const myRes = await fetch(`${baseUrl}/api/orders/my`, {
      headers: { Authorization: `Bearer ${cust2Token}` },
    });
    assert.equal(myRes.status, 200);
    const myBody = await myRes.json();
    assert.ok(myBody.items.some((o) => o.id === o1.id));

    // Customer 1 cannot view or cancel Customer 2's order -> 404 (not 403)
    const otherGet = await fetch(`${baseUrl}/api/orders/${o1.id}`, {
      headers: { Authorization: `Bearer ${cust1Token}` },
    });
    assert.equal(otherGet.status, 404);
    assert.equal((await otherGet.json()).code, 'NOT_FOUND');

    const otherCancel = await fetch(`${baseUrl}/api/orders/${o1.id}/cancel`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${cust1Token}` },
    });
    assert.equal(otherCancel.status, 404);
  });

  it('12. Cancel own PENDING order returns stock; cancelling twice returns stock once; non-PENDING -> 409', async () => {
    const p = await createProduct('CancelItem', 10000, 10);

    const createRes = await fetch(`${baseUrl}/api/orders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${cust1Token}` },
      body: JSON.stringify({
        items: [{ productId: p.id, qty: 4 }],
        address: VALID_ADDRESS,
        paymentMethod: 'COD',
      }),
    });
    const { order } = (await createRes.json());
    assert.equal((await prisma.product.findUnique({ where: { id: p.id } })).stock, 6);

    // First cancel via HTTP
    const cancelRes1 = await fetch(`${baseUrl}/api/orders/${order.id}/cancel`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${cust1Token}` },
    });
    assert.equal(cancelRes1.status, 200);
    assert.equal((await cancelRes1.json()).order.status, 'CANCELLED');
    assert.equal((await prisma.product.findUnique({ where: { id: p.id } })).stock, 10);

    // Second cancel via HTTP -> 409 INVALID_TRANSITION
    const cancelRes2 = await fetch(`${baseUrl}/api/orders/${order.id}/cancel`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${cust1Token}` },
    });
    assert.equal(cancelRes2.status, 409);
    assert.equal((await cancelRes2.json()).code, 'INVALID_TRANSITION');

    // Direct double call to shared cancelOrder() returns stock only once
    await cancelOrder(order.id, { reason: 'duplicate_test' });
    assert.equal((await prisma.product.findUnique({ where: { id: p.id } })).stock, 10);

    // Non-PENDING order (PAID) cannot be cancelled via customer endpoint -> 409
    const paidRes = await fetch(`${baseUrl}/api/orders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${cust1Token}` },
      body: JSON.stringify({
        items: [{ productId: p.id, qty: 1 }],
        address: VALID_ADDRESS,
        paymentMethod: 'COD',
      }),
    });
    const paidOrder = (await paidRes.json()).order;
    await prisma.order.update({ where: { id: paidOrder.id }, data: { status: 'PAID', paidAt: new Date() } });

    const cancelPaid = await fetch(`${baseUrl}/api/orders/${paidOrder.id}/cancel`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${cust1Token}` },
    });
    assert.equal(cancelPaid.status, 409);
    assert.equal((await cancelPaid.json()).code, 'INVALID_TRANSITION');
  });
});
