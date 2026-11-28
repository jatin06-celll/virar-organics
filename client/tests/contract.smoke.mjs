import assert from 'node:assert/strict';

const API_URL = process.env.API_URL || 'http://localhost:5000/api';

const ACCOUNTS = [
  { email: 'admin@virarorganics.test', password: process.env.TEST_ADMIN_PASSWORD, role: 'ADMIN' },
  { email: 'sales@virarorganics.test', password: process.env.TEST_SALES_PASSWORD, role: 'SALES' },
  {
    email: 'customer@virarorganics.test',
    password: process.env.TEST_CUSTOMER_PASSWORD,
    role: 'CUSTOMER',
  },
];

for (const acc of ACCOUNTS) {
  if (!acc.password) {
    console.error(`Missing password env var for ${acc.role}`);
    process.exit(1);
  }
}

async function main() {
  // 1. Login + /auth/me for all 3 seeded roles
  const tokens = {};
  for (const acc of ACCOUNTS) {
    const loginRes = await fetch(`${API_URL}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: acc.email, password: acc.password }),
    });
    assert.equal(loginRes.status, 200, `Login failed for ${acc.role}`);
    const loginData = await loginRes.json();
    tokens[acc.role] = loginData.token;
    assert.equal(typeof loginData.token, 'string');
    assert.equal(loginData.user.role, acc.role);
    assert.equal(typeof loginData.user.id, 'string');
    assert.equal(typeof loginData.user.name, 'string');
    assert.equal(loginData.user.email, acc.email);

    const meRes = await fetch(`${API_URL}/auth/me`, {
      headers: { Authorization: `Bearer ${loginData.token}` },
    });
    assert.equal(meRes.status, 200, `/auth/me failed for ${acc.role}`);
    const meData = await meRes.json();
    assert.deepEqual(meData.user, loginData.user);
  }

  // 2. Public categories & products endpoints
  const catRes = await fetch(`${API_URL}/categories`);
  assert.equal(catRes.status, 200);
  const catData = await catRes.json();
  assert.ok(Array.isArray(catData.items));

  const prodRes = await fetch(`${API_URL}/products?page=1&pageSize=12`);
  assert.equal(prodRes.status, 200);
  const prodData = await prodRes.json();
  assert.ok(Array.isArray(prodData.items));
  assert.equal(typeof prodData.page, 'number');
  assert.equal(typeof prodData.pageSize, 'number');
  assert.equal(typeof prodData.total, 'number');

  if (prodData.items.length > 0) {
    const p = prodData.items[0];
    assert.equal(typeof p.id, 'string');
    assert.equal(typeof p.name, 'string');
    assert.equal(typeof p.pricePaise, 'number');
    assert.equal(typeof p.stock, 'number');
    assert.equal(typeof p.inStock, 'boolean');
    assert.equal(typeof p.category?.id, 'string');
    assert.equal(typeof p.category?.name, 'string');

    const detailRes = await fetch(`${API_URL}/products/${p.id}`);
    assert.equal(detailRes.status, 200);
    const detailData = await detailRes.json();
    assert.equal(detailData.product.id, p.id);
    assert.equal(typeof detailData.product.description, 'string');
  }

  const missingProdRes = await fetch(`${API_URL}/products/00000000-0000-4000-8000-999999999999`);
  assert.equal(missingProdRes.status, 404);

  // 3. Cart refresh (?ids=) and CUSTOMER /orders/my
  if (prodData.items.length > 0) {
    const idsRes = await fetch(`${API_URL}/products?ids=${prodData.items[0].id}&pageSize=50`);
    assert.equal(idsRes.status, 200);
    const idsData = await idsRes.json();
    assert.equal(idsData.items[0].id, prodData.items[0].id);
  }

  const myOrdersRes = await fetch(`${API_URL}/orders/my`, {
    headers: { Authorization: `Bearer ${tokens.CUSTOMER}` },
  });
  assert.equal(myOrdersRes.status, 200);
  const myOrdersData = await myOrdersRes.json();
  assert.ok(Array.isArray(myOrdersData.items));

  if (myOrdersData.items.length > 0) {
    const o = myOrdersData.items[0];
    const orderDetailRes = await fetch(`${API_URL}/orders/${o.id}`, {
      headers: { Authorization: `Bearer ${tokens.CUSTOMER}` },
    });
    assert.equal(orderDetailRes.status, 200);
    const orderDetail = await orderDetailRes.json();
    assert.equal(orderDetail.order.id, o.id);
    assert.equal(typeof orderDetail.order.totalPaise, 'number');
    assert.equal(typeof orderDetail.order.refundRequired, 'boolean');
  }

  const missingOrderRes = await fetch(`${API_URL}/orders/00000000-0000-4000-8000-999999999999`, {
    headers: { Authorization: `Bearer ${tokens.CUSTOMER}` },
  });
  assert.equal(missingOrderRes.status, 404);

  // 4. Public bulk enquiry (with honeypot so no test row is persisted)
  const leadRes = await fetch(`${API_URL}/leads`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      name: 'Smoke Test',
      phone: '9876543210',
      email: 'smoke@example.com',
      quantity: 10,
      website: 'smoke-honeypot',
    }),
  });
  assert.equal(leadRes.status, 201);
  const leadData = await leadRes.json();
  assert.equal(typeof leadData.id, 'string');
  assert.equal(typeof leadData.message, 'string');

  console.log('contract.smoke.mjs: ALL F1-F5 CONTRACT CHECKS PASSED');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
