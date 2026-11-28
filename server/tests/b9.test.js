import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import 'dotenv/config';
import app from '../src/app.js';
import { prisma } from '../src/config/prisma.js';
import { todayIstDateString } from '../src/utils/istDate.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const serverRoot = path.resolve(__dirname, '..');

let server;
let baseUrl;

function runNodeScript(scriptPath, args = [], extraEnv = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [scriptPath, ...args], {
      cwd: serverRoot,
      env: { ...process.env, ...extraEnv },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (d) => (stdout += d.toString()));
    child.stderr.on('data', (d) => (stderr += d.toString()));
    child.on('error', reject);
    child.on('close', (status) => resolve({ status, stdout, stderr }));
  });
}

describe('PART B9 - Seed data and automated proof scripts', () => {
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
    await new Promise((resolve, reject) => {
      server.close((err) => (err ? reject(err) : resolve()));
    });
    await prisma.$disconnect();
  });

  it('1. Seed refuses to run in NODE_ENV=production without --force', async () => {
    const res = await runNodeScript('prisma/seed.js', [], { NODE_ENV: 'production' });
    assert.notEqual(res.status, 0);
    assert.match(res.stderr, /--force/);
  });

  it('2 & 3. Seed runs twice idempotently and matches the exact spec', async () => {
    const run1 = await runNodeScript('prisma/seed.js', [], { NODE_ENV: 'development' });
    assert.equal(run1.status, 0, run1.stderr);

    const counts1 = {
      users: await prisma.user.count(),
      categories: await prisma.category.count(),
      products: await prisma.product.count(),
      leads: await prisma.lead.count(),
      orders: await prisma.order.count(),
    };

    const run2 = await runNodeScript('prisma/seed.js', [], { NODE_ENV: 'development' });
    assert.equal(run2.status, 0, run2.stderr);

    const counts2 = {
      users: await prisma.user.count(),
      categories: await prisma.category.count(),
      products: await prisma.product.count(),
      leads: await prisma.lead.count(),
      orders: await prisma.order.count(),
    };

    assert.deepEqual(counts2, counts1);

    // Verify 3 seed users
    const seedUsers = await prisma.user.findMany({
      where: {
        email: {
          in: [
            'admin@virarorganics.test',
            'sales@virarorganics.test',
            'customer@virarorganics.test',
          ],
        },
      },
    });
    assert.equal(seedUsers.length, 3);
    assert.equal(seedUsers.find((u) => u.email === 'admin@virarorganics.test').role, 'ADMIN');
    assert.equal(seedUsers.find((u) => u.email === 'sales@virarorganics.test').role, 'SALES');
    assert.equal(seedUsers.find((u) => u.email === 'customer@virarorganics.test').role, 'CUSTOMER');

    // Verify 4 seed categories & 14 seed products (stock 1, stock 0, 1 inactive)
    const seedCats = await prisma.category.findMany({
      where: {
        name: {
          in: ['Grains and Flours', 'Pulses', 'Oils and Ghee', 'Spices and Sweeteners'],
        },
      },
    });
    assert.equal(seedCats.length, 4);

    const seedProds = await prisma.product.findMany({
      where: { id: { startsWith: '00000000-0000-4000-8000-0000000001' } },
    });
    assert.equal(seedProds.length, 14);
    assert.ok(seedProds.some((p) => p.stock === 1 && p.isActive));
    assert.ok(seedProds.some((p) => p.stock === 0 && p.isActive));
    assert.ok(seedProds.some((p) => !p.isActive));

    // Verify consistent stock after the 4 seeded orders
    const pWheat = seedProds.find((p) => p.id.endsWith('0101'));
    const pOil = seedProds.find((p) => p.id.endsWith('0108'));
    const pGhee = seedProds.find((p) => p.id.endsWith('0109'));
    const pHoney = seedProds.find((p) => p.id.endsWith('0114'));
    assert.equal(pWheat.stock, 24);
    assert.equal(pOil.stock, 18);
    assert.equal(pGhee.stock, 11);
    assert.equal(pHoney.stock, 19);

    // Verify 4 seed orders
    const cust = seedUsers.find((u) => u.email === 'customer@virarorganics.test');
    const seedOrders = await prisma.order.findMany({
      where: { userId: cust.id, idempotencyKey: { startsWith: 'seed-order-' } },
    });
    assert.equal(seedOrders.length, 4);
    assert.ok(seedOrders.some((o) => o.paymentMethod === 'COD' && o.status === 'PENDING'));
    assert.ok(seedOrders.some((o) => o.paymentMethod === 'ONLINE' && o.status === 'PAID'));
    assert.ok(seedOrders.some((o) => o.paymentMethod === 'COD' && o.status === 'SHIPPED'));
    assert.ok(
      seedOrders.some(
        (o) => o.paymentMethod === 'ONLINE' && o.status === 'CANCELLED' && o.stockReturned
      )
    );

    // Verify 7 seed leads (2 due today IST, 1 overdue)
    const seedLeads = await prisma.lead.findMany({
      where: { email: { endsWith: '@virarorganics.test' } },
    });
    assert.equal(seedLeads.length, 7);
    const todayStr = todayIstDateString();
    const dueToday = seedLeads.filter(
      (l) => l.followUpDate && l.followUpDate.toISOString().slice(0, 10) === todayStr
    );
    const overdue = seedLeads.filter(
      (l) => l.followUpDate && l.followUpDate.toISOString().slice(0, 10) < todayStr
    );
    assert.equal(dueToday.length, 2);
    assert.equal(overdue.length, 1);
  });

  it('4. All 3 seeded test accounts can log in', async () => {
    const accounts = [
      ['admin@virarorganics.test', 'Admin@12345', 'ADMIN'],
      ['sales@virarorganics.test', 'Sales@12345', 'SALES'],
      ['customer@virarorganics.test', 'Customer@12345', 'CUSTOMER'],
    ];

    for (const [idx, [email, password, role]] of accounts.entries()) {
      const res = await fetch(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Forwarded-For': `10.66.0.${idx + 1}`,
        },
        body: JSON.stringify({ email, password }),
      });
      assert.equal(res.status, 200);
      const body = await res.json();
      assert.equal(body.user.role, role);
    }
  });

  it('5. concurrency-test.js and role-matrix-test.js both exit 0', async () => {
    const conc = await runNodeScript('scripts/concurrency-test.js');
    assert.equal(conc.status, 0, conc.stderr || conc.stdout);

    const roles = await runNodeScript('scripts/role-matrix-test.js');
    assert.equal(roles.status, 0, roles.stderr || roles.stdout);
  });
});
