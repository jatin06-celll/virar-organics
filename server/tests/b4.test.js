import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import 'dotenv/config';
import app from '../src/app.js';
import { prisma } from '../src/config/prisma.js';

const runId = crypto.randomUUID().slice(0, 8);
const created = {
  categoryIds: [],
  productIds: [],
  leadIds: [],
};

let ipCounter = 1;
let server;
let baseUrl;
let catA;
let catB;
let prodActiveInStock;
let prodActiveZeroStock;
let prodInactive;

function nextIpHeaders(extra = {}) {
  return {
    'Content-Type': 'application/json',
    'X-Forwarded-For': `10.88.0.${ipCounter++}`,
    ...extra,
  };
}

describe('PART B4 - Public catalogue and Bulk Order Enquiry', () => {
  before(async () => {
    catA = await prisma.category.create({ data: { name: `b4-Oils-${runId}` } });
    catB = await prisma.category.create({ data: { name: `b4-Honey-${runId}` } });
    created.categoryIds.push(catA.id, catB.id);

    prodActiveInStock = await prisma.product.create({
      data: {
        name: `Wood Pressed Coconut Oil ${runId}`,
        description: 'Pure cold pressed Virar organic oil',
        pricePaise: 45000,
        imageUrl: 'https://example.com/oil.jpg',
        stock: 15,
        isActive: true,
        categoryId: catA.id,
      },
    });

    prodActiveZeroStock = await prisma.product.create({
      data: {
        name: `Wild Forest Honey ${runId}`,
        description: 'Raw unfiltered honey',
        pricePaise: 60000,
        imageUrl: 'https://example.com/honey.jpg',
        stock: 0,
        isActive: true,
        categoryId: catB.id,
      },
    });

    prodInactive = await prisma.product.create({
      data: {
        name: `Discontinued Ghee ${runId}`,
        description: 'Inactive product',
        pricePaise: 80000,
        imageUrl: 'https://example.com/ghee.jpg',
        stock: 10,
        isActive: false,
        categoryId: catA.id,
      },
    });

    created.productIds.push(prodActiveInStock.id, prodActiveZeroStock.id, prodInactive.id);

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
    if (created.productIds.length) {
      await prisma.product.deleteMany({ where: { id: { in: created.productIds } } });
    }
    if (created.categoryIds.length) {
      await prisma.category.deleteMany({ where: { id: { in: created.categoryIds } } });
    }
    await new Promise((resolve, reject) => {
      server.close((err) => (err ? reject(err) : resolve()));
    });
    await prisma.$disconnect();
  });

  it('1. GET /api/categories returns categories list', async () => {
    const res = await fetch(`${baseUrl}/api/categories`);
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.ok(Array.isArray(body.items));
    assert.ok(body.items.some((c) => c.id === catA.id && c.name === catA.name));
  });

  it('2. GET /api/products returns only active products with inStock flag', async () => {
    const res = await fetch(`${baseUrl}/api/products?search=${encodeURIComponent(runId)}`);
    assert.equal(res.status, 200);
    const body = await res.json();

    assert.equal(body.total, 2);
    const ids = body.items.map((p) => p.id);
    assert.ok(ids.includes(prodActiveInStock.id));
    assert.ok(ids.includes(prodActiveZeroStock.id));
    assert.ok(!ids.includes(prodInactive.id));

    const inStockItem = body.items.find((p) => p.id === prodActiveInStock.id);
    const zeroStockItem = body.items.find((p) => p.id === prodActiveZeroStock.id);
    assert.equal(inStockItem.inStock, true);
    assert.equal(zeroStockItem.inStock, false);
    assert.deepEqual(inStockItem.category, { id: catA.id, name: catA.name });
  });

  it('3. Search is case-insensitive and ignores extra spaces', async () => {
    const res = await fetch(
      `${baseUrl}/api/products?search=${encodeURIComponent(`   cOcOnUt OIL ${runId}   `)}`
    );
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.total, 1);
    assert.equal(body.items[0].id, prodActiveInStock.id);
  });

  it('4. Category filter returns only matching category active products', async () => {
    const res = await fetch(`${baseUrl}/api/products?categoryId=${catB.id}`);
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.ok(body.items.every((p) => p.category.id === catB.id));
    assert.ok(body.items.some((p) => p.id === prodActiveZeroStock.id));
  });

  it('5. pageSize clamps (0 -> 1, 500 -> 50) and page beyond end returns empty items', async () => {
    const minRes = await fetch(
      `${baseUrl}/api/products?search=${encodeURIComponent(runId)}&pageSize=0`
    );
    assert.equal(minRes.status, 200);
    const minBody = await minRes.json();
    assert.equal(minBody.pageSize, 1);
    assert.equal(minBody.items.length, 1);

    const maxRes = await fetch(
      `${baseUrl}/api/products?search=${encodeURIComponent(runId)}&pageSize=500`
    );
    assert.equal(maxRes.status, 200);
    const maxBody = await maxRes.json();
    assert.equal(maxBody.pageSize, 50);

    const beyondRes = await fetch(
      `${baseUrl}/api/products?search=${encodeURIComponent(runId)}&page=99`
    );
    assert.equal(beyondRes.status, 200);
    const beyondBody = await beyondRes.json();
    assert.deepEqual(beyondBody.items, []);
  });

  it('6. ids filter returns matching active products; malformed ids returns 400', async () => {
    const res = await fetch(
      `${baseUrl}/api/products?ids=${prodActiveInStock.id},${prodInactive.id}`
    );
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.items.length, 1);
    assert.equal(body.items[0].id, prodActiveInStock.id);

    const badRes = await fetch(`${baseUrl}/api/products?ids=not-a-uuid,${prodActiveInStock.id}`);
    assert.equal(badRes.status, 400);
    assert.equal((await badRes.json()).code, 'VALIDATION_ERROR');
  });

  it('7. GET /api/products/:id returns 404 for missing, malformed, and inactive ids', async () => {
    const okRes = await fetch(`${baseUrl}/api/products/${prodActiveInStock.id}`);
    assert.equal(okRes.status, 200);
    assert.equal((await okRes.json()).product.id, prodActiveInStock.id);

    for (const badId of [crypto.randomUUID(), 'not-a-uuid', prodInactive.id]) {
      const res = await fetch(`${baseUrl}/api/products/${badId}`);
      assert.equal(res.status, 404);
      assert.equal((await res.json()).code, 'NOT_FOUND');
    }
  });

  it('8. Valid lead is saved with status NEW and productName snapshot', async () => {
    const res = await fetch(`${baseUrl}/api/leads`, {
      method: 'POST',
      headers: nextIpHeaders(),
      body: JSON.stringify({
        name: '  Meera Nair  ',
        phone: '9876543210',
        email: `Meera-${runId}@Example.com`,
        productId: prodActiveInStock.id,
        quantity: 25,
        message: 'Need 25 tins monthly',
      }),
    });

    assert.equal(res.status, 201);
    const body = await res.json();
    assert.equal(body.message, 'Thanks! Our team will contact you soon.');
    created.leadIds.push(body.id);

    const saved = await prisma.lead.findUnique({ where: { id: body.id } });
    assert.equal(saved.status, 'NEW');
    assert.equal(saved.followUpDate, null);
    assert.equal(saved.productName, prodActiveInStock.name);
    assert.equal(saved.email, `meera-${runId}@example.com`);
    assert.equal(saved.name, 'Meera Nair');
  });

  it('9. Invalid phone, email, quantity, and message > 1000 chars return 400 VALIDATION_ERROR', async () => {
    const cases = [
      { name: 'Test User', phone: '12345', email: 'a@b.com', quantity: 5 },
      { name: 'Test User', phone: '9876543210', email: 'bad-email', quantity: 5 },
      { name: 'Test User', phone: '9876543210', email: 'a@b.com', quantity: 0 },
      { name: 'Test User', phone: '9876543210', email: 'a@b.com', quantity: 5, message: 'x'.repeat(1001) },
    ];

    for (const payload of cases) {
      const res = await fetch(`${baseUrl}/api/leads`, {
        method: 'POST',
        headers: nextIpHeaders(),
        body: JSON.stringify(payload),
      });
      assert.equal(res.status, 400);
      assert.equal((await res.json()).code, 'VALIDATION_ERROR');
    }
  });

  it('10. +91 and 0 phone prefixes are normalised to 10 digits', async () => {
    const r1 = await fetch(`${baseUrl}/api/leads`, {
      method: 'POST',
      headers: nextIpHeaders(),
      body: JSON.stringify({
        name: 'Prefix NinetyOne',
        phone: '+91 98765-43211',
        email: `p91-${runId}@example.com`,
        quantity: 10,
      }),
    });
    assert.equal(r1.status, 201);
    const b1 = await r1.json();
    created.leadIds.push(b1.id);

    const r2 = await fetch(`${baseUrl}/api/leads`, {
      method: 'POST',
      headers: nextIpHeaders(),
      body: JSON.stringify({
        name: 'Prefix Zero',
        phone: '09876543212',
        email: `p0-${runId}@example.com`,
        quantity: 10,
      }),
    });
    assert.equal(r2.status, 201);
    const b2 = await r2.json();
    created.leadIds.push(b2.id);

    const l1 = await prisma.lead.findUnique({ where: { id: b1.id } });
    const l2 = await prisma.lead.findUnique({ where: { id: b2.id } });
    assert.equal(l1.phone, '9876543211');
    assert.equal(l2.phone, '9876543212');
  });

  it('11. Honeypot website field returns 201 but saves nothing in DB', async () => {
    const botEmail = `bot-${runId}@spam.example.com`;
    const res = await fetch(`${baseUrl}/api/leads`, {
      method: 'POST',
      headers: nextIpHeaders(),
      body: JSON.stringify({
        name: 'Spam Bot',
        phone: '9876543213',
        email: botEmail,
        quantity: 100,
        website: 'https://spam.example.com',
      }),
    });

    assert.equal(res.status, 201);
    const body = await res.json();
    assert.equal(body.message, 'Thanks! Our team will contact you soon.');

    const found = await prisma.lead.findFirst({ where: { email: botEmail } });
    assert.equal(found, null);
  });

  it('12. Deactivated productId returns 400 VALIDATION_ERROR with field details', async () => {
    const res = await fetch(`${baseUrl}/api/leads`, {
      method: 'POST',
      headers: nextIpHeaders(),
      body: JSON.stringify({
        name: 'Inactive Prod Lead',
        phone: '9876543214',
        email: `inactive-${runId}@example.com`,
        productId: prodInactive.id,
        quantity: 10,
      }),
    });

    assert.equal(res.status, 400);
    const body = await res.json();
    assert.equal(body.code, 'VALIDATION_ERROR');
    assert.ok(body.details.some((d) => d.field === 'productId'));
  });

  it('13. Strict rate limit on POST /api/leads returns 429 RATE_LIMITED after 10 requests', async () => {
    const sameIpHeaders = nextIpHeaders();
    const payload = JSON.stringify({
      name: 'Spam',
      phone: '123',
      email: 'bad',
      quantity: 0,
    });

    for (let i = 0; i < 10; i++) {
      const res = await fetch(`${baseUrl}/api/leads`, {
        method: 'POST',
        headers: sameIpHeaders,
        body: payload,
      });
      assert.equal(res.status, 400);
    }

    const blocked = await fetch(`${baseUrl}/api/leads`, {
      method: 'POST',
      headers: sameIpHeaders,
      body: payload,
    });
    assert.equal(blocked.status, 429);
    assert.equal((await blocked.json()).code, 'RATE_LIMITED');
  });
});
