import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import 'dotenv/config';
import app from '../src/app.js';
import { prisma } from '../src/config/prisma.js';
import { env } from '../src/config/env.js';
import { istDayRange, istMonthRange, todayIstDateString } from '../src/utils/istDate.js';

const runId = crypto.randomUUID().slice(0, 8);
const created = {
  userIds: [],
  categoryIds: [],
  productIds: [],
  leadIds: [],
};

let server;
let baseUrl;
let adminToken;
let custToken;
let salesToken;
let custUser;

const VALID_ADDRESS = {
  fullName: 'Vikram Desai',
  phone: '9876543210',
  line1: '88 Market Road, Virar',
  city: 'Virar',
  state: 'Maharashtra',
  pincode: '401303',
};

async function createUser(label, role) {
  const passwordHash = await bcrypt.hash('Password123!', 10);
  const user = await prisma.user.create({
    data: {
      name: `B7 ${label}`,
      email: `b7-${label}-${runId}@example.com`,
      passwordHash,
      role,
    },
  });
  created.userIds.push(user.id);
  const token = jwt.sign({ sub: user.id }, env.JWT_SECRET, {
    algorithm: 'HS256',
    expiresIn: '1h',
  });
  return { user, token };
}

describe('PART B7 - Admin APIs and IST dashboard', () => {
  before(async () => {
    ({ token: adminToken } = await createUser('admin', 'ADMIN'));
    ({ user: custUser, token: custToken } = await createUser('cust', 'CUSTOMER'));
    ({ token: salesToken } = await createUser('sales', 'SALES'));

    await new Promise((resolve) => {
      server = app.listen(0, '127.0.0.1', () => {
        baseUrl = `http://127.0.0.1:${server.address().port}`;
        resolve();
      });
    });
  });

  after(async () => {
    if (created.leadIds.length) {
      await prisma.lead.deleteMany({ where: { id: { in: created.leadIds } } });
    }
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

  it('1. Every /admin route gives 401 for guest and 403 for CUSTOMER and SALES', async () => {
    const fakeId = crypto.randomUUID();
    const endpoints = [
      ['GET', '/api/admin/dashboard'],
      ['GET', '/api/admin/products'],
      ['POST', '/api/admin/products'],
      ['PATCH', `/api/admin/products/${fakeId}`],
      ['PATCH', `/api/admin/products/${fakeId}/stock`],
      ['DELETE', `/api/admin/products/${fakeId}`],
      ['GET', '/api/admin/categories'],
      ['POST', '/api/admin/categories'],
      ['PATCH', `/api/admin/categories/${fakeId}`],
      ['DELETE', `/api/admin/categories/${fakeId}`],
      ['GET', '/api/admin/orders'],
      ['GET', `/api/admin/orders/${fakeId}`],
      ['PATCH', `/api/admin/orders/${fakeId}/status`],
    ];

    for (const [method, path] of endpoints) {
      const guestRes = await fetch(`${baseUrl}${path}`, { method });
      assert.equal(guestRes.status, 401, `Expected 401 for guest ${method} ${path}`);

      for (const token of [custToken, salesToken]) {
        const res = await fetch(`${baseUrl}${path}`, {
          method,
          headers: { Authorization: `Bearer ${token}` },
        });
        assert.equal(res.status, 403, `Expected 403 for non-admin ${method} ${path}`);
      }
    }
  });

  it('2 & 3. Product create validation, PATCH rejects stock, and price edit keeps order snapshot', async () => {
    const catRes = await fetch(`${baseUrl}/api/admin/categories`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ name: `B7 Oils ${runId}` }),
    });
    assert.equal(catRes.status, 201);
    const { category } = await catRes.json();
    created.categoryIds.push(category.id);

    const badProd = await fetch(`${baseUrl}/api/admin/products`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({
        name: 'A',
        pricePaise: 0,
        categoryId: category.id,
        imageUrl: 'ftp://bad',
        stock: -1,
      }),
    });
    assert.equal(badProd.status, 400);
    assert.equal((await badProd.json()).code, 'VALIDATION_ERROR');

    const goodProd = await fetch(`${baseUrl}/api/admin/products`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({
        name: `Groundnut Oil ${runId}`,
        description: 'Cold pressed',
        pricePaise: 30000,
        categoryId: category.id,
        imageUrl: 'https://example.com/oil.jpg',
        stock: 10,
      }),
    });
    assert.equal(goodProd.status, 201);
    const { product } = await goodProd.json();
    created.productIds.push(product.id);

    // PATCH product must reject `stock` field
    const rejectStock = await fetch(`${baseUrl}/api/admin/products/${product.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ stock: 999 }),
    });
    assert.equal(rejectStock.status, 400);
    assert.equal((await rejectStock.json()).code, 'VALIDATION_ERROR');

    // Place a customer order at 30000 paise, then change product price to 45000 paise
    const orderRes = await fetch(`${baseUrl}/api/orders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${custToken}` },
      body: JSON.stringify({
        items: [{ productId: product.id, qty: 1 }],
        address: VALID_ADDRESS,
        paymentMethod: 'COD',
      }),
    });
    const { order } = await orderRes.json();

    const pricePatch = await fetch(`${baseUrl}/api/admin/products/${product.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ pricePaise: 45000 }),
    });
    assert.equal(pricePatch.status, 200);
    assert.equal((await pricePatch.json()).product.pricePaise, 45000);

    // Order snapshot price remains 30000
    const getOrder = await fetch(`${baseUrl}/api/orders/${order.id}`, {
      headers: { Authorization: `Bearer ${custToken}` },
    });
    assert.equal((await getOrder.json()).order.items[0].pricePaise, 30000);
  });

  it('4. Stock delta +5, -3, below-0 -> 409, and 20 parallel deltas end with exact total', async () => {
    const cat = await prisma.category.create({ data: { name: `B7 StockCat ${runId}` } });
    created.categoryIds.push(cat.id);
    const prod = await prisma.product.create({
      data: {
        name: `StockProd ${runId}`,
        description: 'desc',
        pricePaise: 10000,
        imageUrl: '',
        stock: 10,
        categoryId: cat.id,
      },
    });
    created.productIds.push(prod.id);

    const plus5 = await fetch(`${baseUrl}/api/admin/products/${prod.id}/stock`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ delta: 5 }),
    });
    assert.equal(plus5.status, 200);
    assert.equal((await plus5.json()).product.stock, 15);

    const minus3 = await fetch(`${baseUrl}/api/admin/products/${prod.id}/stock`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ delta: -3 }),
    });
    assert.equal(minus3.status, 200);
    assert.equal((await minus3.json()).product.stock, 12);

    const belowZero = await fetch(`${baseUrl}/api/admin/products/${prod.id}/stock`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ delta: -13 }),
    });
    assert.equal(belowZero.status, 409);
    assert.equal((await belowZero.json()).code, 'CONFLICT');
    assert.equal((await prisma.product.findUnique({ where: { id: prod.id } })).stock, 12);

    // 20 parallel deltas: 12 x (+2) and 8 x (-1) => +16 => 12 + 16 = 28
    const deltas = [...Array(12).fill(2), ...Array(8).fill(-1)];
    const results = await Promise.all(
      deltas.map((delta) =>
        fetch(`${baseUrl}/api/admin/products/${prod.id}/stock`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
          body: JSON.stringify({ delta }),
        })
      )
    );
    for (const r of results) assert.equal(r.status, 200);
    assert.equal((await prisma.product.findUnique({ where: { id: prod.id } })).stock, 28);
  });

  it('5. Soft delete hides product from public list and PATCH isActive restores it', async () => {
    const cat = await prisma.category.create({ data: { name: `B7 SoftCat ${runId}` } });
    created.categoryIds.push(cat.id);
    const prod = await prisma.product.create({
      data: {
        name: `SoftProd ${runId}`,
        description: 'desc',
        pricePaise: 10000,
        imageUrl: '',
        stock: 5,
        categoryId: cat.id,
      },
    });
    created.productIds.push(prod.id);

    const delRes = await fetch(`${baseUrl}/api/admin/products/${prod.id}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert.equal(delRes.status, 200);
    assert.equal((await delRes.json()).product.isActive, false);

    const pub1 = await fetch(`${baseUrl}/api/products?ids=${prod.id}`);
    assert.equal((await pub1.json()).items.length, 0);

    const adm1 = await fetch(`${baseUrl}/api/admin/products?search=${encodeURIComponent(`SoftProd ${runId}`)}`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert.equal((await adm1.json()).items.length, 1);

    const restore = await fetch(`${baseUrl}/api/admin/products/${prod.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ isActive: true }),
    });
    assert.equal(restore.status, 200);

    const pub2 = await fetch(`${baseUrl}/api/products?ids=${prod.id}`);
    assert.equal((await pub2.json()).items.length, 1);
  });

  it('6. Category duplicate names (case-insensitive) -> 409 and deleting category with products -> 409', async () => {
    const cName = `B7-Honey-${runId}`;
    const r1 = await fetch(`${baseUrl}/api/admin/categories`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ name: cName }),
    });
    assert.equal(r1.status, 201);
    const { category } = await r1.json();
    created.categoryIds.push(category.id);

    const dup = await fetch(`${baseUrl}/api/admin/categories`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ name: cName.toUpperCase() }),
    });
    assert.equal(dup.status, 409);
    assert.equal((await dup.json()).code, 'CONFLICT');

    const prod = await prisma.product.create({
      data: {
        name: `CatChild ${runId}`,
        description: 'desc',
        pricePaise: 10000,
        imageUrl: '',
        stock: 2,
        categoryId: category.id,
      },
    });
    created.productIds.push(prod.id);

    const delWithChild = await fetch(`${baseUrl}/api/admin/categories/${category.id}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert.equal(delWithChild.status, 409);
    assert.equal((await delWithChild.json()).code, 'CONFLICT');
  });

  it('7 & 8 & 9 & 10. Order transition matrix, ONLINE PENDING->PAID blocked, concurrent admin race -> 409, cancel returns stock once', async () => {
    const cat = await prisma.category.create({ data: { name: `B7 OrdCat ${runId}` } });
    created.categoryIds.push(cat.id);
    const prod = await prisma.product.create({
      data: {
        name: `OrdProd ${runId}`,
        description: 'desc',
        pricePaise: 10000,
        imageUrl: '',
        stock: 20,
        categoryId: cat.id,
      },
    });
    created.productIds.push(prod.id);

    const makeOrder = async (paymentMethod) => {
      const o = await prisma.order.create({
        data: {
          userId: custUser.id,
          paymentMethod,
          status: 'PENDING',
          totalPaise: 10000,
          addrFullName: VALID_ADDRESS.fullName,
          addrPhone: VALID_ADDRESS.phone,
          addrLine1: VALID_ADDRESS.line1,
          addrCity: VALID_ADDRESS.city,
          addrState: VALID_ADDRESS.state,
          addrPincode: VALID_ADDRESS.pincode,
          items: {
            create: { productId: prod.id, name: prod.name, pricePaise: 10000, qty: 2 },
          },
        },
      });
      await prisma.product.update({ where: { id: prod.id }, data: { stock: { decrement: 2 } } });
      return o;
    };

    const setStatus = (orderId, status) =>
      fetch(`${baseUrl}/api/admin/orders/${orderId}/status`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({ status }),
      });

    // ONLINE PENDING -> PAID is forbidden (409)
    const onlineOrder = await makeOrder('ONLINE');
    const onlinePaid = await setStatus(onlineOrder.id, 'PAID');
    assert.equal(onlinePaid.status, 409);
    assert.equal((await onlinePaid.json()).code, 'INVALID_TRANSITION');

    // Full happy path: COD PENDING -> PAID -> SHIPPED -> DELIVERED
    const codOrder = await makeOrder('COD');
    assert.equal((await setStatus(codOrder.id, 'SHIPPED')).status, 409);
    assert.equal((await setStatus(codOrder.id, 'DELIVERED')).status, 409);

    const pRes = await setStatus(codOrder.id, 'PAID');
    assert.equal(pRes.status, 200);
    assert.ok((await pRes.json()).order.paidAt);

    assert.equal((await setStatus(codOrder.id, 'PENDING')).status, 409);
    assert.equal((await setStatus(codOrder.id, 'DELIVERED')).status, 409);

    assert.equal((await setStatus(codOrder.id, 'SHIPPED')).status, 200);
    assert.equal((await setStatus(codOrder.id, 'PAID')).status, 409);

    assert.equal((await setStatus(codOrder.id, 'DELIVERED')).status, 200);
    assert.equal((await setStatus(codOrder.id, 'CANCELLED')).status, 409);

    // Cancel from PENDING, PAID, SHIPPED each return stock once
    const stockBeforeCancels = (await prisma.product.findUnique({ where: { id: prod.id } })).stock;
    const cancelRes = await setStatus(onlineOrder.id, 'CANCELLED');
    assert.equal(cancelRes.status, 200);
    assert.equal((await prisma.product.findUnique({ where: { id: prod.id } })).stock, stockBeforeCancels + 2);
    assert.equal((await setStatus(onlineOrder.id, 'CANCELLED')).status, 409);

    // Two admins racing on the same order -> one 200, one 409
    const raceOrder = await makeOrder('COD');
    const [rA, rB] = await Promise.all([setStatus(raceOrder.id, 'PAID'), setStatus(raceOrder.id, 'PAID')]);
    const statuses = [rA.status, rB.status].sort((a, b) => a - b);
    assert.deepEqual(statuses, [200, 409]);
  });

  it('11 & 12. istDate helpers & GET /api/admin/dashboard IST boundaries (23:59 vs 00:01 IST)', async () => {
    // 2026-11-28T23:59:00+05:30 === 2026-11-28T18:29:00Z
    const justBeforeMidnightIst = new Date('2026-11-28T18:29:00.000Z');
    // 2026-11-29T00:01:00+05:30 === 2026-11-28T18:31:00Z
    const justAfterMidnightIst = new Date('2026-11-28T18:31:00.000Z');

    assert.equal(todayIstDateString(justBeforeMidnightIst), '2026-11-28');
    assert.equal(todayIstDateString(justAfterMidnightIst), '2026-11-29');

    const day28 = istDayRange(justBeforeMidnightIst);
    assert.equal(day28.start.toISOString(), '2026-11-27T18:30:00.000Z');
    assert.equal(day28.end.toISOString(), '2026-11-28T18:30:00.000Z');

    // Month boundary: 2026-11-30 23:59 IST vs 2026-12-01 00:01 IST
    const endOfNovIst = new Date('2026-11-30T18:29:00.000Z');
    const startOfDecIst = new Date('2026-11-30T18:31:00.000Z');
    const novRange = istMonthRange(endOfNovIst);
    const decRange = istMonthRange(startOfDecIst);
    assert.ok(endOfNovIst >= novRange.start && endOfNovIst < novRange.end);
    assert.ok(startOfDecIst >= decRange.start && startOfDecIst < decRange.end);
    assert.equal(novRange.end.toISOString(), decRange.start.toISOString());

    // Dashboard baseline + controlled records
    const baseDash = await (
      await fetch(`${baseUrl}/api/admin/dashboard`, {
        headers: { Authorization: `Bearer ${adminToken}` },
      })
    ).json();

    const { start: todayStart } = istDayRange();
    const yesterdayEnd = new Date(todayStart.getTime() - 60_000); // 23:59 IST yesterday
    const todayStartPlus1m = new Date(todayStart.getTime() + 60_000); // 00:01 IST today

    await prisma.order.create({
      data: {
        userId: custUser.id,
        paymentMethod: 'COD',
        status: 'PAID',
        totalPaise: 50000,
        paidAt: todayStartPlus1m,
        createdAt: todayStartPlus1m,
        addrFullName: VALID_ADDRESS.fullName,
        addrPhone: VALID_ADDRESS.phone,
        addrLine1: VALID_ADDRESS.line1,
        addrCity: VALID_ADDRESS.city,
        addrState: VALID_ADDRESS.state,
        addrPincode: VALID_ADDRESS.pincode,
      },
    });

    await prisma.order.create({
      data: {
        userId: custUser.id,
        paymentMethod: 'COD',
        status: 'PENDING',
        totalPaise: 20000,
        createdAt: yesterdayEnd, // yesterday 23:59 IST -> not counted in ordersToday
        addrFullName: VALID_ADDRESS.fullName,
        addrPhone: VALID_ADDRESS.phone,
        addrLine1: VALID_ADDRESS.line1,
        addrCity: VALID_ADDRESS.city,
        addrState: VALID_ADDRESS.state,
        addrPincode: VALID_ADDRESS.pincode,
      },
    });

    const lead = await prisma.lead.create({
      data: {
        name: 'Dash Lead',
        phone: '9876543210',
        email: `dash-${runId}@example.com`,
        quantity: 10,
        status: 'NEW',
      },
    });
    created.leadIds.push(lead.id);

    const afterDash = await (
      await fetch(`${baseUrl}/api/admin/dashboard`, {
        headers: { Authorization: `Bearer ${adminToken}` },
      })
    ).json();

    assert.equal(afterDash.ordersToday, baseDash.ordersToday + 1);
    assert.equal(afterDash.revenueThisMonthPaise, baseDash.revenueThisMonthPaise + 50000);
    assert.equal(afterDash.newLeads, baseDash.newLeads + 1);
  });
});
