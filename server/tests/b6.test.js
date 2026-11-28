import { describe, it, before, after, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import 'dotenv/config';
import app from '../src/app.js';
import { prisma } from '../src/config/prisma.js';
import { env } from '../src/config/env.js';
import { stripe } from '../src/config/stripe.js';
import { expireStaleOrders } from '../src/jobs/expireOrders.js';
import { cancelOrder } from '../src/services/order.service.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const serverRoot = path.resolve(__dirname, '..');

const runId = crypto.randomUUID().slice(0, 8);
const created = {
  userIds: [],
  categoryIds: [],
  productIds: [],
  eventIds: [],
};

let server;
let baseUrl;
let cat;
let custUser;
let custToken;
const restoredMocks = [];

const VALID_ADDRESS = {
  fullName: 'Ananya Joshi',
  phone: '9876543210',
  line1: '45 Station Road, Virar East',
  city: 'Virar',
  state: 'Maharashtra',
  pincode: '401305',
};

function mockMethod(obj, methodName, impl) {
  const original = obj[methodName];
  obj[methodName] = impl;
  restoredMocks.push(() => {
    obj[methodName] = original;
  });
}

function restoreAllMocks() {
  while (restoredMocks.length) {
    restoredMocks.pop()();
  }
}

function signWebhookPayload(eventObj) {
  const payload = JSON.stringify(eventObj);
  const signature = stripe.webhooks.generateTestHeaderString({
    payload,
    secret: env.STRIPE_WEBHOOK_SECRET,
  });
  return { payload, signature };
}

async function createProduct(name, pricePaise, stock) {
  const p = await prisma.product.create({
    data: {
      name: `${name}-${runId}`,
      description: 'Stripe test product',
      pricePaise,
      imageUrl: 'https://example.com/p.jpg',
      stock,
      isActive: true,
      categoryId: cat.id,
    },
  });
  created.productIds.push(p.id);
  return p;
}

describe('PART B6 - Stripe Checkout and webhook idempotency', () => {
  before(async () => {
    cat = await prisma.category.create({ data: { name: `b6-cat-${runId}` } });
    created.categoryIds.push(cat.id);

    const passwordHash = await bcrypt.hash('Password123!', 10);
    custUser = await prisma.user.create({
      data: {
        name: 'B6 Customer',
        email: `b6-cust-${runId}@example.com`,
        passwordHash,
        role: 'CUSTOMER',
      },
    });
    created.userIds.push(custUser.id);
    custToken = jwt.sign({ sub: custUser.id }, env.JWT_SECRET, {
      algorithm: 'HS256',
      expiresIn: '1h',
    });

    await new Promise((resolve) => {
      server = app.listen(0, '127.0.0.1', () => {
        baseUrl = `http://127.0.0.1:${server.address().port}`;
        resolve();
      });
    });
  });

  afterEach(() => {
    restoreAllMocks();
  });

  after(async () => {
    if (created.eventIds.length) {
      await prisma.processedWebhookEvent.deleteMany({
        where: { eventId: { in: created.eventIds } },
      });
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

  it('1. Creating an ONLINE order returns checkout.url and saves stripeSessionId', async () => {
    const p = await createProduct('OnlineProd', 30000, 5);
    const fakeSessionId = `cs_test_create_${runId}`;
    const fakeUrl = `https://checkout.stripe.com/c/pay/${fakeSessionId}`;

    mockMethod(stripe.checkout.sessions, 'create', async () => ({
      id: fakeSessionId,
      url: fakeUrl,
    }));

    const res = await fetch(`${baseUrl}/api/orders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${custToken}` },
      body: JSON.stringify({
        items: [{ productId: p.id, qty: 2 }],
        address: VALID_ADDRESS,
        paymentMethod: 'ONLINE',
      }),
    });

    assert.equal(res.status, 201);
    const body = await res.json();
    assert.equal(body.checkout.url, fakeUrl);
    assert.equal(body.order.status, 'PENDING');
    assert.ok(body.order.expiresAt);

    const dbOrder = await prisma.order.findUnique({ where: { id: body.order.id } });
    assert.equal(dbOrder.stripeSessionId, fakeSessionId);
  });

  it('2. If Stripe session creation fails, order is cancelled, stock returned, and response is 502', async () => {
    const p = await createProduct('StripeFailProd', 20000, 5);

    mockMethod(stripe.checkout.sessions, 'create', async () => {
      throw new Error('Stripe API down');
    });

    const res = await fetch(`${baseUrl}/api/orders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${custToken}` },
      body: JSON.stringify({
        items: [{ productId: p.id, qty: 3 }],
        address: VALID_ADDRESS,
        paymentMethod: 'ONLINE',
      }),
    });

    assert.equal(res.status, 502);
    assert.equal((await res.json()).code, 'PAYMENT_PROVIDER_ERROR');

    const dbP = await prisma.product.findUnique({ where: { id: p.id } });
    assert.equal(dbP.stock, 5);
  });

  it('3. Webhook with invalid signature or tampered body returns 400 and raw body is received as Buffer', async () => {
    let receivedRawBuffer = false;
    const origConstruct = stripe.webhooks.constructEvent.bind(stripe.webhooks);
    mockMethod(stripe.webhooks, 'constructEvent', (rawBody, sig, secret) => {
      receivedRawBuffer = Buffer.isBuffer(rawBody);
      return origConstruct(rawBody, sig, secret);
    });

    const res = await fetch(`${baseUrl}/api/webhooks/stripe`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'stripe-signature': 't=123,v1=bad_signature',
      },
      body: JSON.stringify({ id: 'evt_bad', type: 'checkout.session.completed' }),
    });

    assert.equal(res.status, 400);
    assert.equal(receivedRawBuffer, true);
  });

  it('4 & 5 & 6. Valid checkout.session.completed marks PAID; 3x duplicate event & new event id -> already_processed', async () => {
    const p = await createProduct('WebhookHappy', 25000, 5);
    const sessionId = `cs_test_happy_${runId}`;
    mockMethod(stripe.checkout.sessions, 'create', async () => ({
      id: sessionId,
      url: 'https://checkout.stripe.com/pay/happy',
    }));

    const orderRes = await fetch(`${baseUrl}/api/orders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${custToken}` },
      body: JSON.stringify({
        items: [{ productId: p.id, qty: 2 }],
        address: VALID_ADDRESS,
        paymentMethod: 'ONLINE',
      }),
    });
    const { order } = await orderRes.json();

    const evt1 = `evt_happy_1_${runId}`;
    const evt2 = `evt_happy_2_${runId}`;
    created.eventIds.push(evt1, evt2);

    const { payload, signature } = signWebhookPayload({
      id: evt1,
      type: 'checkout.session.completed',
      data: {
        object: {
          id: sessionId,
          payment_status: 'paid',
          payment_intent: `pi_happy_${runId}`,
          amount_total: order.totalPaise,
        },
      },
    });

    // Deliver the exact same event 3 times
    for (let i = 0; i < 3; i++) {
      const whRes = await fetch(`${baseUrl}/api/webhooks/stripe`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'stripe-signature': signature },
        body: payload,
      });
      assert.equal(whRes.status, 200);
      const whBody = await whRes.json();
      assert.equal(whBody.result, i === 0 ? 'marked_paid' : 'duplicate');
    }

    const dbOrder = await prisma.order.findUnique({ where: { id: order.id } });
    assert.equal(dbOrder.status, 'PAID');
    assert.ok(dbOrder.paidAt);

    // A NEW event id for the same already-PAID order returns already_processed
    const { payload: p2, signature: s2 } = signWebhookPayload({
      id: evt2,
      type: 'checkout.session.completed',
      data: {
        object: {
          id: sessionId,
          payment_status: 'paid',
          payment_intent: `pi_happy_${runId}`,
          amount_total: order.totalPaise,
        },
      },
    });

    const repeatRes = await fetch(`${baseUrl}/api/webhooks/stripe`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'stripe-signature': s2 },
      body: p2,
    });
    assert.equal(repeatRes.status, 200);
    assert.equal((await repeatRes.json()).result, 'already_processed');
  });

  it('7. Amount mismatch keeps order PENDING and sets refundRequired = true', async () => {
    const p = await createProduct('MismatchProd', 25000, 5);
    const sessionId = `cs_test_mismatch_${runId}`;
    mockMethod(stripe.checkout.sessions, 'create', async () => ({
      id: sessionId,
      url: 'https://checkout.stripe.com/pay/mismatch',
    }));

    const orderRes = await fetch(`${baseUrl}/api/orders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${custToken}` },
      body: JSON.stringify({
        items: [{ productId: p.id, qty: 1 }],
        address: VALID_ADDRESS,
        paymentMethod: 'ONLINE',
      }),
    });
    const { order } = await orderRes.json();

    const evtId = `evt_mismatch_${runId}`;
    created.eventIds.push(evtId);
    const { payload, signature } = signWebhookPayload({
      id: evtId,
      type: 'checkout.session.completed',
      data: {
        object: {
          id: sessionId,
          payment_status: 'paid',
          payment_intent: `pi_mismatch_${runId}`,
          amount_total: order.totalPaise - 100,
        },
      },
    });

    const whRes = await fetch(`${baseUrl}/api/webhooks/stripe`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'stripe-signature': signature },
      body: payload,
    });
    assert.equal(whRes.status, 200);
    assert.equal((await whRes.json()).result, 'amount_mismatch');

    const dbOrder = await prisma.order.findUnique({ where: { id: order.id } });
    assert.equal(dbOrder.status, 'PENDING');
    assert.equal(dbOrder.refundRequired, true);
  });

  it('8. If webhook processing throws, transaction rolls back event id so retry succeeds', async () => {
    const p = await createProduct('RollbackProd', 20000, 5);
    const sessionId = `cs_test_rollback_${runId}`;
    mockMethod(stripe.checkout.sessions, 'create', async () => ({
      id: sessionId,
      url: 'https://checkout.stripe.com/pay/rb',
    }));

    const orderRes = await fetch(`${baseUrl}/api/orders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${custToken}` },
      body: JSON.stringify({
        items: [{ productId: p.id, qty: 1 }],
        address: VALID_ADDRESS,
        paymentMethod: 'ONLINE',
      }),
    });
    const { order } = await orderRes.json();

    const evtId = `evt_rb_${runId}`;
    created.eventIds.push(evtId);
    const { payload, signature } = signWebhookPayload({
      id: evtId,
      type: 'checkout.session.completed',
      data: {
        object: {
          id: sessionId,
          payment_status: 'paid',
          payment_intent: `pi_rb_${runId}`,
          amount_total: order.totalPaise,
        },
      },
    });

    // Simulate a transient DB failure after ProcessedWebhookEvent.create inside $transaction
    const origUpdateMany = prisma.order.updateMany.bind(prisma.order);
    let failOnce = true;
    const origTx = prisma.$transaction.bind(prisma);
    mockMethod(prisma, '$transaction', async (fn, opts) => {
      if (failOnce) {
        failOnce = false;
        return origTx(async (tx) => {
          tx.order.updateMany = async () => {
            throw new Error('Simulated DB error inside markOrderPaid');
          };
          return fn(tx);
        }, opts);
      }
      return origTx(fn, opts);
    });

    const firstAttempt = await fetch(`${baseUrl}/api/webhooks/stripe`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'stripe-signature': signature },
      body: payload,
    });
    assert.equal(firstAttempt.status, 500);

    // Event id must NOT be stored because transaction rolled back
    const evtRow = await prisma.processedWebhookEvent.findUnique({ where: { eventId: evtId } });
    assert.equal(evtRow, null);

    // Retry succeeds
    const retryAttempt = await fetch(`${baseUrl}/api/webhooks/stripe`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'stripe-signature': signature },
      body: payload,
    });
    assert.equal(retryAttempt.status, 200);
    assert.equal((await retryAttempt.json()).result, 'marked_paid');
  });

  it('9. Late payment for CANCELLED order re-reserves stock when available, or sets refundRequired when out of stock', async () => {
    // Case A: stock available -> re-reserves and marks PAID
    const p1 = await createProduct('LateOk', 15000, 3);
    const sess1 = `cs_test_late_ok_${runId}`;
    mockMethod(stripe.checkout.sessions, 'create', async () => ({
      id: sess1,
      url: 'https://checkout.stripe.com/pay/late1',
    }));

    const r1 = await fetch(`${baseUrl}/api/orders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${custToken}` },
      body: JSON.stringify({
        items: [{ productId: p1.id, qty: 2 }],
        address: VALID_ADDRESS,
        paymentMethod: 'ONLINE',
      }),
    });
    const o1 = (await r1.json()).order;
    await cancelOrder(o1.id, { reason: 'expired' });
    assert.equal((await prisma.product.findUnique({ where: { id: p1.id } })).stock, 3);

    const evt1 = `evt_late_ok_${runId}`;
    created.eventIds.push(evt1);
    const wh1 = signWebhookPayload({
      id: evt1,
      type: 'checkout.session.completed',
      data: {
        object: {
          id: sess1,
          payment_status: 'paid',
          payment_intent: `pi_late_ok_${runId}`,
          amount_total: o1.totalPaise,
        },
      },
    });
    const res1 = await fetch(`${baseUrl}/api/webhooks/stripe`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'stripe-signature': wh1.signature },
      body: wh1.payload,
    });
    assert.equal(res1.status, 200);
    assert.equal((await res1.json()).result, 'marked_paid');
    assert.equal((await prisma.order.findUnique({ where: { id: o1.id } })).status, 'PAID');
    assert.equal((await prisma.product.findUnique({ where: { id: p1.id } })).stock, 1);

    // Case B: stock gone -> refundRequired = true, stays CANCELLED
    const p2 = await createProduct('LateNoStock', 15000, 2);
    const sess2 = `cs_test_late_oos_${runId}`;
    mockMethod(stripe.checkout.sessions, 'create', async () => ({
      id: sess2,
      url: 'https://checkout.stripe.com/pay/late2',
    }));

    const r2 = await fetch(`${baseUrl}/api/orders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${custToken}` },
      body: JSON.stringify({
        items: [{ productId: p2.id, qty: 2 }],
        address: VALID_ADDRESS,
        paymentMethod: 'ONLINE',
      }),
    });
    const o2 = (await r2.json()).order;
    await cancelOrder(o2.id, { reason: 'expired' });
    // Someone else bought the remaining stock
    await prisma.product.update({ where: { id: p2.id }, data: { stock: 1 } });

    const evt2 = `evt_late_oos_${runId}`;
    created.eventIds.push(evt2);
    const wh2 = signWebhookPayload({
      id: evt2,
      type: 'checkout.session.completed',
      data: {
        object: {
          id: sess2,
          payment_status: 'paid',
          payment_intent: `pi_late_oos_${runId}`,
          amount_total: o2.totalPaise,
        },
      },
    });
    const res2 = await fetch(`${baseUrl}/api/webhooks/stripe`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'stripe-signature': wh2.signature },
      body: wh2.payload,
    });
    assert.equal(res2.status, 200);
    assert.equal((await res2.json()).result, 'paid_but_out_of_stock');
    const dbO2 = await prisma.order.findUnique({ where: { id: o2.id } });
    assert.equal(dbO2.status, 'CANCELLED');
    assert.equal(dbO2.refundRequired, true);
  });

  it('10. Unknown stripeSessionId is ignored with 200', async () => {
    const evtId = `evt_unknown_${runId}`;
    created.eventIds.push(evtId);
    const { payload, signature } = signWebhookPayload({
      id: evtId,
      type: 'checkout.session.completed',
      data: {
        object: {
          id: `cs_unknown_${runId}`,
          payment_status: 'paid',
          payment_intent: 'pi_unknown',
          amount_total: 10000,
        },
      },
    });

    const res = await fetch(`${baseUrl}/api/webhooks/stripe`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'stripe-signature': signature },
      body: payload,
    });
    assert.equal(res.status, 200);
    assert.equal((await res.json()).result, 'ignored');
  });

  it('11. Expiry job cancels expired unpaid ONLINE orders and marks PAID if last-chance check says paid', async () => {
    const p = await createProduct('ExpiryProd', 10000, 10);
    const sessUnpaid = `cs_exp_unpaid_${runId}`;
    const sessPaid = `cs_exp_paid_${runId}`;

    let counter = 0;
    mockMethod(stripe.checkout.sessions, 'create', async () => ({
      id: counter++ === 0 ? sessUnpaid : sessPaid,
      url: 'https://checkout.stripe.com/pay/exp',
    }));

    const r1 = await fetch(`${baseUrl}/api/orders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${custToken}` },
      body: JSON.stringify({
        items: [{ productId: p.id, qty: 2 }],
        address: VALID_ADDRESS,
        paymentMethod: 'ONLINE',
      }),
    });
    const oUnpaid = (await r1.json()).order;

    const r2 = await fetch(`${baseUrl}/api/orders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${custToken}` },
      body: JSON.stringify({
        items: [{ productId: p.id, qty: 3 }],
        address: VALID_ADDRESS,
        paymentMethod: 'ONLINE',
      }),
    });
    const oPaid = (await r2.json()).order;

    // Backdate expiresAt so both orders are expired
    const past = new Date(Date.now() - 60_000);
    await prisma.order.updateMany({
      where: { id: { in: [oUnpaid.id, oPaid.id] } },
      data: { expiresAt: past },
    });

    mockMethod(stripe.checkout.sessions, 'retrieve', async (sid) => {
      if (sid === sessPaid) {
        return {
          id: sessPaid,
          payment_status: 'paid',
          payment_intent: `pi_exp_paid_${runId}`,
          amount_total: oPaid.totalPaise,
        };
      }
      return { id: sessUnpaid, payment_status: 'unpaid', status: 'open' };
    });

    await expireStaleOrders();

    const dbUnpaid = await prisma.order.findUnique({ where: { id: oUnpaid.id } });
    const dbPaid = await prisma.order.findUnique({ where: { id: oPaid.id } });
    assert.equal(dbUnpaid.status, 'CANCELLED');
    assert.equal(dbPaid.status, 'PAID');
    // Stock started at 10; 2 returned + 3 kept sold = 7
    assert.equal((await prisma.product.findUnique({ where: { id: p.id } })).stock, 7);
  });

  it('12. POST /api/orders/:id/pay returns 409 ORDER_EXPIRED when expired and checkout.url when open', async () => {
    const p = await createProduct('RetryPayProd', 10000, 5);
    const sessId = `cs_retry_${runId}`;
    const sessUrl = 'https://checkout.stripe.com/pay/retry-open';

    mockMethod(stripe.checkout.sessions, 'create', async () => ({ id: sessId, url: sessUrl }));
    mockMethod(stripe.checkout.sessions, 'retrieve', async () => ({
      id: sessId,
      status: 'open',
      url: sessUrl,
    }));

    const r = await fetch(`${baseUrl}/api/orders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${custToken}` },
      body: JSON.stringify({
        items: [{ productId: p.id, qty: 1 }],
        address: VALID_ADDRESS,
        paymentMethod: 'ONLINE',
      }),
    });
    const { order } = await r.json();

    const okPay = await fetch(`${baseUrl}/api/orders/${order.id}/pay`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${custToken}` },
    });
    assert.equal(okPay.status, 200);
    assert.deepEqual(await okPay.json(), { checkout: { url: sessUrl } });

    await prisma.order.update({
      where: { id: order.id },
      data: { expiresAt: new Date(Date.now() - 10_000) },
    });

    const expiredPay = await fetch(`${baseUrl}/api/orders/${order.id}/pay`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${custToken}` },
    });
    assert.equal(expiredPay.status, 409);
    assert.equal((await expiredPay.json()).code, 'ORDER_EXPIRED');
  });

function runSimulateScript(args) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, ['scripts/simulate-webhook.js', ...args], {
      cwd: serverRoot,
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

  it('13. scripts/simulate-webhook.js works against the local server', async () => {
    const p = await createProduct('SimScriptProd', 10000, 5);
    const sessId = `cs_sim_${runId}`;
    mockMethod(stripe.checkout.sessions, 'create', async () => ({
      id: sessId,
      url: 'https://checkout.stripe.com/pay/sim',
    }));

    const r = await fetch(`${baseUrl}/api/orders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${custToken}` },
      body: JSON.stringify({
        items: [{ productId: p.id, qty: 1 }],
        address: VALID_ADDRESS,
        paymentMethod: 'ONLINE',
      }),
    });
    const { order } = await r.json();

    const evt1 = `evt_sim_1_${runId}`;
    const evt2 = `evt_sim_2_${runId}`;
    created.eventIds.push(evt1, evt2);

    const run1 = await runSimulateScript([sessId, evt1, baseUrl]);
    assert.equal(run1.status, 0);
    assert.match(run1.stdout, /marked_paid/);

    const run1Repeat = await runSimulateScript([sessId, evt1, baseUrl]);
    assert.equal(run1Repeat.status, 0);
    assert.match(run1Repeat.stdout, /duplicate/);

    const run2 = await runSimulateScript([sessId, evt2, baseUrl]);
    assert.equal(run2.status, 0);
    assert.match(run2.stdout, /already_processed/);

    const dbOrder = await prisma.order.findUnique({ where: { id: order.id } });
    assert.equal(dbOrder.status, 'PAID');
  });
});
