import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';
import 'dotenv/config';
import app from '../src/app.js';
import { prisma } from '../src/config/prisma.js';
import { env } from '../src/config/env.js';

const runId = crypto.randomUUID().slice(0, 8);
const createdUserIds = [];
let ipCounter = 1;
let server;
let baseUrl;

function nextIpHeaders(extra = {}) {
  return {
    'Content-Type': 'application/json',
    'X-Forwarded-For': `10.99.0.${ipCounter++}`,
    ...extra,
  };
}

function testEmail(label) {
  return `b3-${label}-${runId}@example.com`;
}

describe('PART B3 - Auth and role-based access control', () => {
  before(
    () =>
      new Promise((resolve) => {
        server = app.listen(0, '127.0.0.1', () => {
          baseUrl = `http://127.0.0.1:${server.address().port}`;
          resolve();
        });
      })
  );

  after(async () => {
    if (createdUserIds.length) {
      await prisma.user.deleteMany({ where: { id: { in: createdUserIds } } });
    }
    await new Promise((resolve, reject) => {
      server.close((err) => (err ? reject(err) : resolve()));
    });
    await prisma.$disconnect();
  });

  it('1. Register works, returns no passwordHash, and JWT contains only sub', async () => {
    const email = testEmail('reg1');
    const res = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: nextIpHeaders(),
      body: JSON.stringify({
        name: 'Aarav Sharma',
        email,
        password: 'Password123!',
      }),
    });

    assert.equal(res.status, 201);
    const body = await res.json();
    assert.equal(typeof body.token, 'string');
    assert.equal(body.user.email, email);
    assert.equal(body.user.name, 'Aarav Sharma');
    assert.equal(body.user.role, 'CUSTOMER');
    assert.equal(body.user.passwordHash, undefined);
    createdUserIds.push(body.user.id);

    const decoded = jwt.verify(body.token, env.JWT_SECRET);
    assert.equal(decoded.sub, body.user.id);
    assert.equal(decoded.role, undefined);
  });

  it('2. Register always assigns CUSTOMER even when body sends role: ADMIN', async () => {
    const email = testEmail('role-ignore');
    const res = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: nextIpHeaders(),
      body: JSON.stringify({
        name: 'Sneaky User',
        email,
        password: 'Password123!',
        role: 'ADMIN',
      }),
    });

    assert.equal(res.status, 201);
    const body = await res.json();
    createdUserIds.push(body.user.id);
    assert.equal(body.user.role, 'CUSTOMER');
  });

  it('3. Duplicate email (including different capitalisation) returns 409 EMAIL_TAKEN', async () => {
    const email = testEmail('dup-cap');
    const first = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: nextIpHeaders(),
      body: JSON.stringify({ name: 'User One', email, password: 'Password123!' }),
    });
    assert.equal(first.status, 201);
    const firstBody = await first.json();
    createdUserIds.push(firstBody.user.id);

    const second = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: nextIpHeaders(),
      body: JSON.stringify({
        name: 'User Two',
        email: email.toUpperCase(),
        password: 'Password123!',
      }),
    });
    assert.equal(second.status, 409);
    const secondBody = await second.json();
    assert.equal(secondBody.code, 'EMAIL_TAKEN');
  });

  it('4. Two simultaneous registrations of the same email yield one 201 and one 409', async () => {
    const email = testEmail('race');
    const payload = JSON.stringify({
      name: 'Race User',
      email,
      password: 'Password123!',
    });

    const [r1, r2] = await Promise.all([
      fetch(`${baseUrl}/api/auth/register`, {
        method: 'POST',
        headers: nextIpHeaders(),
        body: payload,
      }),
      fetch(`${baseUrl}/api/auth/register`, {
        method: 'POST',
        headers: nextIpHeaders(),
        body: payload,
      }),
    ]);

    const b1 = await r1.json();
    const b2 = await r2.json();
    if (r1.status === 201) createdUserIds.push(b1.user.id);
    if (r2.status === 201) createdUserIds.push(b2.user.id);

    const statuses = [r1.status, r2.status].sort((a, b) => a - b);
    assert.deepEqual(statuses, [201, 409]);
    const errBody = r1.status === 409 ? b1 : b2;
    assert.equal(errBody.code, 'EMAIL_TAKEN');
  });

  it('5. Weak (<8 chars) or too long (>72 bytes) password is rejected with 400 VALIDATION_ERROR', async () => {
    const weakRes = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: nextIpHeaders(),
      body: JSON.stringify({
        name: 'Weak Pass',
        email: testEmail('weak'),
        password: 'short',
      }),
    });
    assert.equal(weakRes.status, 400);
    assert.equal((await weakRes.json()).code, 'VALIDATION_ERROR');

    const longRes = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: nextIpHeaders(),
      body: JSON.stringify({
        name: 'Long Pass',
        email: testEmail('long'),
        password: 'a'.repeat(73),
      }),
    });
    assert.equal(longRes.status, 400);
    assert.equal((await longRes.json()).code, 'VALIDATION_ERROR');

    // 30 3-byte UTF-8 chars = 30 chars but 90 bytes (> 72 bytes bcrypt limit)
    const multibyteRes = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: nextIpHeaders(),
      body: JSON.stringify({
        name: 'UTF8 Pass',
        email: testEmail('utf8'),
        password: '₹'.repeat(30),
      }),
    });
    assert.equal(multibyteRes.status, 400);
    assert.equal((await multibyteRes.json()).code, 'VALIDATION_ERROR');
  });

  it('6. Login works (even with uppercase email); wrong password and unknown email give the SAME message', async () => {
    const email = testEmail('login');
    const reg = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: nextIpHeaders(),
      body: JSON.stringify({ name: 'Login User', email, password: 'Password123!' }),
    });
    const regBody = await reg.json();
    createdUserIds.push(regBody.user.id);

    const okRes = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: nextIpHeaders(),
      body: JSON.stringify({ email: `  ${email.toUpperCase()}  `, password: 'Password123!' }),
    });
    assert.equal(okRes.status, 200);
    const okBody = await okRes.json();
    assert.equal(typeof okBody.token, 'string');
    assert.equal(okBody.user.email, email);
    assert.equal(okBody.user.passwordHash, undefined);

    const wrongPassRes = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: nextIpHeaders(),
      body: JSON.stringify({ email, password: 'WrongPassword!' }),
    });
    const unknownEmailRes = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: nextIpHeaders(),
      body: JSON.stringify({ email: testEmail('nonexistent'), password: 'Password123!' }),
    });

    assert.equal(wrongPassRes.status, 401);
    assert.equal(unknownEmailRes.status, 401);
    assert.deepEqual(await wrongPassRes.json(), await unknownEmailRes.json());
  });

  it('7. Deactivated user cannot log in and existing token is rejected with 401', async () => {
    const email = testEmail('deactivated');
    const reg = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: nextIpHeaders(),
      body: JSON.stringify({ name: 'Inactive User', email, password: 'Password123!' }),
    });
    const { token, user } = await reg.json();
    createdUserIds.push(user.id);

    await prisma.user.update({ where: { id: user.id }, data: { isActive: false } });

    const loginRes = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: nextIpHeaders(),
      body: JSON.stringify({ email, password: 'Password123!' }),
    });
    assert.equal(loginRes.status, 401);
    const loginBody = await loginRes.json();
    assert.equal(loginBody.message, 'Invalid email or password');

    const meRes = await fetch(`${baseUrl}/api/auth/me`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    assert.equal(meRes.status, 401);
  });

  it('8. GET /api/auth/me works with valid token', async () => {
    const email = testEmail('me');
    const reg = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: nextIpHeaders(),
      body: JSON.stringify({ name: 'Me User', email, password: 'Password123!' }),
    });
    const { token, user } = await reg.json();
    createdUserIds.push(user.id);

    const meRes = await fetch(`${baseUrl}/api/auth/me`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    assert.equal(meRes.status, 200);
    assert.deepEqual(await meRes.json(), { user });
  });

  it('9. Missing, malformed, tampered, and expired tokens return 401 UNAUTHORIZED', async () => {
    const noToken = await fetch(`${baseUrl}/api/auth/me`);
    assert.equal(noToken.status, 401);
    assert.equal((await noToken.json()).code, 'UNAUTHORIZED');

    const malformed = await fetch(`${baseUrl}/api/auth/me`, {
      headers: { Authorization: 'Bearer not-a-jwt' },
    });
    assert.equal(malformed.status, 401);

    const tampered = jwt.sign({ sub: crypto.randomUUID() }, 'wrong-secret-01234567890123456789012', {
      algorithm: 'HS256',
      expiresIn: '1h',
    });
    const tamperedRes = await fetch(`${baseUrl}/api/auth/me`, {
      headers: { Authorization: `Bearer ${tampered}` },
    });
    assert.equal(tamperedRes.status, 401);

    const expired = jwt.sign({ sub: crypto.randomUUID() }, env.JWT_SECRET, {
      algorithm: 'HS256',
      expiresIn: -10,
    });
    const expiredRes = await fetch(`${baseUrl}/api/auth/me`, {
      headers: { Authorization: `Bearer ${expired}` },
    });
    assert.equal(expiredRes.status, 401);
  });

  it('10. Token of a deleted user returns 401 UNAUTHORIZED', async () => {
    const email = testEmail('deleted');
    const reg = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: nextIpHeaders(),
      body: JSON.stringify({ name: 'Temp User', email, password: 'Password123!' }),
    });
    const { token, user } = await reg.json();

    await prisma.user.delete({ where: { id: user.id } });

    const meRes = await fetch(`${baseUrl}/api/auth/me`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    assert.equal(meRes.status, 401);
    assert.equal((await meRes.json()).code, 'UNAUTHORIZED');
  });

  it('11. Role change in the DB takes effect on the very next request with the same JWT', async () => {
    const email = testEmail('role-live');
    const reg = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: nextIpHeaders(),
      body: JSON.stringify({ name: 'Promoted User', email, password: 'Password123!' }),
    });
    const { token, user } = await reg.json();
    createdUserIds.push(user.id);

    const beforeAdmin = await fetch(`${baseUrl}/api/_test/admin`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    assert.equal(beforeAdmin.status, 403);

    await prisma.user.update({ where: { id: user.id }, data: { role: 'ADMIN' } });

    const afterAdmin = await fetch(`${baseUrl}/api/_test/admin`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    assert.equal(afterAdmin.status, 200);
    assert.deepEqual(await afterAdmin.json(), { ok: true, role: 'ADMIN' });
  });

  it('12. requireRole returns 403 for wrong role and 401 for guest on dev-only guard routes', async () => {
    const email = testEmail('guards');
    const reg = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: nextIpHeaders(),
      body: JSON.stringify({ name: 'Guard User', email, password: 'Password123!' }),
    });
    const { token, user } = await reg.json();
    createdUserIds.push(user.id);

    // Guest -> 401
    const guestRes = await fetch(`${baseUrl}/api/_test/customer`);
    assert.equal(guestRes.status, 401);

    // CUSTOMER -> 200 on /customer, 403 on /sales and /admin
    assert.equal(
      (await fetch(`${baseUrl}/api/_test/customer`, { headers: { Authorization: `Bearer ${token}` } })).status,
      200
    );
    const salesAsCust = await fetch(`${baseUrl}/api/_test/sales`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    assert.equal(salesAsCust.status, 403);
    assert.equal((await salesAsCust.json()).code, 'FORBIDDEN');

    // Switch DB role to SALES -> 200 on /sales, 403 on /admin & /customer
    await prisma.user.update({ where: { id: user.id }, data: { role: 'SALES' } });
    assert.equal(
      (await fetch(`${baseUrl}/api/_test/sales`, { headers: { Authorization: `Bearer ${token}` } })).status,
      200
    );
    assert.equal(
      (await fetch(`${baseUrl}/api/_test/admin`, { headers: { Authorization: `Bearer ${token}` } })).status,
      403
    );
    assert.equal(
      (await fetch(`${baseUrl}/api/_test/customer`, { headers: { Authorization: `Bearer ${token}` } })).status,
      403
    );
  });
});
