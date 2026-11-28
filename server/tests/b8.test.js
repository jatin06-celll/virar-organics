import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import 'dotenv/config';
import app from '../src/app.js';
import { prisma } from '../src/config/prisma.js';
import { env } from '../src/config/env.js';
import { todayIstDateString } from '../src/utils/istDate.js';
import { getTodayLeads } from '../src/services/leads.service.js';

const runId = crypto.randomUUID().slice(0, 8);
const created = {
  userIds: [],
  leadIds: [],
};

let server;
let baseUrl;
let adminToken;
let salesUser;
let salesToken;
let custToken;

async function createUser(label, role) {
  const passwordHash = await bcrypt.hash('Password123!', 10);
  const user = await prisma.user.create({
    data: {
      name: `B8 ${label}`,
      email: `b8-${label}-${runId}@example.com`,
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

async function createLeadDirect(overrides = {}) {
  const lead = await prisma.lead.create({
    data: {
      name: `Lead ${runId}`,
      phone: '9876543210',
      email: `lead-${runId}@example.com`,
      quantity: 20,
      message: 'Bulk enquiry',
      status: 'NEW',
      ...overrides,
    },
  });
  created.leadIds.push(lead.id);
  return lead;
}

describe('PART B8 - Mini CRM for leads', () => {
  before(async () => {
    ({ token: adminToken } = await createUser('admin', 'ADMIN'));
    ({ user: salesUser, token: salesToken } = await createUser('sales', 'SALES'));
    ({ token: custToken } = await createUser('cust', 'CUSTOMER'));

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
      await prisma.user.deleteMany({ where: { id: { in: created.userIds } } });
    }
    await new Promise((resolve, reject) => {
      server.close((err) => (err ? reject(err) : resolve()));
    });
    await prisma.$disconnect();
  });

  it('1. Guest gets 401 and CUSTOMER gets 403 on every CRM route', async () => {
    const fakeId = crypto.randomUUID();
    const routes = [
      ['GET', '/api/leads'],
      ['GET', '/api/leads/today'],
      ['GET', `/api/leads/${fakeId}`],
      ['PATCH', `/api/leads/${fakeId}`],
      ['POST', `/api/leads/${fakeId}/notes`],
    ];

    for (const [method, path] of routes) {
      const guestRes = await fetch(`${baseUrl}${path}`, { method });
      assert.equal(guestRes.status, 401);

      const custRes = await fetch(`${baseUrl}${path}`, {
        method,
        headers: { Authorization: `Bearer ${custToken}` },
      });
      assert.equal(custRes.status, 403);
    }
  });

  it('2 & 3. ADMIN and SALES allowed; GET /leads filters by status and search', async () => {
    const l1 = await createLeadDirect({
      name: `Alpha Farms ${runId}`,
      status: 'NEW',
      productName: 'Wild Honey',
    });
    const l2 = await createLeadDirect({
      name: `Beta Store ${runId}`,
      status: 'CONTACTED',
      productName: 'Coconut Oil',
    });

    const admRes = await fetch(`${baseUrl}/api/leads?search=${encodeURIComponent(runId)}`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert.equal(admRes.status, 200);
    assert.equal((await admRes.json()).total, 2);

    const salesRes = await fetch(
      `${baseUrl}/api/leads?status=CONTACTED&search=${encodeURIComponent('Coconut Oil')}`,
      { headers: { Authorization: `Bearer ${salesToken}` } }
    );
    assert.equal(salesRes.status, 200);
    const salesBody = await salesRes.json();
    assert.ok(salesBody.items.some((l) => l.id === l2.id));
    assert.ok(!salesBody.items.some((l) => l.id === l1.id));
  });

  it('4. /leads/today returns today and overdue by IST date (incl. midnight boundary) and excludes CONVERTED/LOST', async () => {
    const todayStr = todayIstDateString();
    const todayDate = new Date(`${todayStr}T00:00:00.000Z`);
    const yesterdayDate = new Date(todayDate.getTime() - 86_400_000);
    const tomorrowDate = new Date(todayDate.getTime() + 86_400_000);

    const lToday = await createLeadDirect({
      name: `TodayLead ${runId}`,
      status: 'NEW',
      followUpDate: todayDate,
    });
    const lOverdue = await createLeadDirect({
      name: `OverdueLead ${runId}`,
      status: 'CONTACTED',
      followUpDate: yesterdayDate,
    });
    const lFuture = await createLeadDirect({
      name: `FutureLead ${runId}`,
      status: 'NEW',
      followUpDate: tomorrowDate,
    });
    const lConverted = await createLeadDirect({
      name: `ConvertedLead ${runId}`,
      status: 'CONVERTED',
      followUpDate: todayDate,
    });
    const lLost = await createLeadDirect({
      name: `LostLead ${runId}`,
      status: 'LOST',
      followUpDate: yesterdayDate,
    });

    const res = await fetch(`${baseUrl}/api/leads/today`, {
      headers: { Authorization: `Bearer ${salesToken}` },
    });
    assert.equal(res.status, 200);
    const body = await res.json();

    assert.ok(body.today.some((l) => l.id === lToday.id));
    assert.ok(body.overdue.some((l) => l.id === lOverdue.id));
    assert.ok(!body.today.some((l) => l.id === lFuture.id || l.id === lConverted.id));
    assert.ok(!body.overdue.some((l) => l.id === lLost.id));

    // IST midnight boundary check:
    // Fixed date 2026-12-10: 23:59 IST (18:29 UTC) is still 2026-12-10;
    // 00:01 IST next day (18:31 UTC) moves 2026-12-10 from `today` into `overdue`.
    const boundaryLead = await createLeadDirect({
      name: `BoundaryLead ${runId}`,
      status: 'NEW',
      followUpDate: new Date('2026-12-10T00:00:00.000Z'),
    });
    const beforeMidnight = await getTodayLeads(new Date('2026-12-10T18:29:00.000Z'));
    assert.ok(beforeMidnight.today.some((l) => l.id === boundaryLead.id));

    const afterMidnight = await getTodayLeads(new Date('2026-12-10T18:31:00.000Z'));
    assert.ok(afterMidnight.overdue.some((l) => l.id === boundaryLead.id));
  });

  it('5. PATCH validation: invalid status, past date, impossible date (2026-02-31), empty body -> 400; null clears date', async () => {
    const lead = await createLeadDirect({ followUpDate: new Date(`${todayIstDateString()}T00:00:00.000Z`) });

    for (const payload of [
      { status: 'INVALID' },
      { followUpDate: '2020-01-01' },
      { followUpDate: '2026-02-31' },
      {},
    ]) {
      const res = await fetch(`${baseUrl}/api/leads/${lead.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${salesToken}` },
        body: JSON.stringify(payload),
      });
      assert.equal(res.status, 400);
      assert.equal((await res.json()).code, 'VALIDATION_ERROR');
    }

    const clearRes = await fetch(`${baseUrl}/api/leads/${lead.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${salesToken}` },
      body: JSON.stringify({ followUpDate: null }),
    });
    assert.equal(clearRes.status, 200);
    assert.equal((await clearRes.json()).lead.followUpDate, null);
  });

  it('6. Status & followUpDate changes create system notes in one atomic transaction', async () => {
    const lead = await createLeadDirect();
    const todayStr = todayIstDateString();

    const patchRes = await fetch(`${baseUrl}/api/leads/${lead.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${salesToken}` },
      body: JSON.stringify({ status: 'CONTACTED', followUpDate: todayStr }),
    });
    assert.equal(patchRes.status, 200);

    const detailRes = await fetch(`${baseUrl}/api/leads/${lead.id}`, {
      headers: { Authorization: `Bearer ${salesToken}` },
    });
    assert.equal(detailRes.status, 200);
    const detail = await detailRes.json();
    assert.equal(detail.notes.length, 2);
    assert.ok(detail.notes.every((n) => n.isSystem === true));
    assert.ok(detail.notes.some((n) => n.text.includes('NEW') && n.text.includes('CONTACTED')));
    assert.ok(detail.notes.some((n) => n.text.includes(todayStr)));

    // Transaction atomicity: if leadNote.create fails inside $transaction, lead.status rolls back
    const origTx = prisma.$transaction.bind(prisma);
    prisma.$transaction = async (fn, opts) =>
      origTx(async (tx) => {
        tx.leadNote.create = async () => {
          throw new Error('Simulated note insert failure');
        };
        return fn(tx);
      }, opts);

    try {
      const failPatch = await fetch(`${baseUrl}/api/leads/${lead.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${salesToken}` },
        body: JSON.stringify({ status: 'CONVERTED' }),
      });
      assert.equal(failPatch.status, 500);
    } finally {
      prisma.$transaction = origTx;
    }

    const afterFail = await prisma.lead.findUnique({ where: { id: lead.id } });
    assert.equal(afterFail.status, 'CONTACTED');
  });

  it('7. POST /leads/:id/notes trims text, validates 1..1000 chars, and sets author from token', async () => {
    const lead = await createLeadDirect();

    for (const badText of ['', '   ', 'a'.repeat(1001)]) {
      const badRes = await fetch(`${baseUrl}/api/leads/${lead.id}/notes`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${salesToken}` },
        body: JSON.stringify({ text: badText }),
      });
      assert.equal(badRes.status, 400);
    }

    const okRes = await fetch(`${baseUrl}/api/leads/${lead.id}/notes`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${salesToken}` },
      body: JSON.stringify({ text: '   Called customer, requested sample   ' }),
    });
    assert.equal(okRes.status, 201);
    const { note } = await okRes.json();
    assert.equal(note.text, 'Called customer, requested sample');
    assert.equal(note.isSystem, false);
    assert.deepEqual(note.author, { id: salesUser.id, name: salesUser.name });
  });

  it('8. Unknown or malformed lead id returns 404 NOT_FOUND', async () => {
    for (const badId of [crypto.randomUUID(), 'not-a-uuid']) {
      const g = await fetch(`${baseUrl}/api/leads/${badId}`, {
        headers: { Authorization: `Bearer ${salesToken}` },
      });
      assert.equal(g.status, 404);
      assert.equal((await g.json()).code, 'NOT_FOUND');

      const p = await fetch(`${baseUrl}/api/leads/${badId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${salesToken}` },
        body: JSON.stringify({ status: 'CONTACTED' }),
      });
      assert.equal(p.status, 404);

      const n = await fetch(`${baseUrl}/api/leads/${badId}/notes`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${salesToken}` },
        body: JSON.stringify({ text: 'Hello' }),
      });
      assert.equal(n.status, 404);
    }
  });

  it('9. SALES calling /admin/products, /admin/orders, and /admin/dashboard gets 403', async () => {
    for (const path of ['/api/admin/products', '/api/admin/orders', '/api/admin/dashboard']) {
      const res = await fetch(`${baseUrl}${path}`, {
        headers: { Authorization: `Bearer ${salesToken}` },
      });
      assert.equal(res.status, 403);
      assert.equal((await res.json()).code, 'FORBIDDEN');
    }
  });
});
