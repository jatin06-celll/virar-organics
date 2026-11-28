import crypto from 'node:crypto';
import { env } from '../src/config/env.js';
import { prisma } from '../src/config/prisma.js';
import { stripe } from '../src/config/stripe.js';

async function main() {
  const [, , stripeSessionId, customEventId, serverUrlArg] = process.argv;

  if (!stripeSessionId) {
    console.error('Usage: node scripts/simulate-webhook.js <stripeSessionId> [eventId] [serverUrl]');
    process.exit(1);
  }

  const order = await prisma.order.findUnique({
    where: { stripeSessionId },
    select: { id: true, totalPaise: true },
  });

  if (!order) {
    console.error(`No order found with stripeSessionId=${stripeSessionId}`);
    process.exit(1);
  }

  const eventId = customEventId || `evt_sim_${crypto.randomUUID().slice(0, 12)}`;
  const serverUrl = serverUrlArg || `http://127.0.0.1:${env.PORT}`;

  const payload = JSON.stringify({
    id: eventId,
    object: 'event',
    type: 'checkout.session.completed',
    data: {
      object: {
        id: stripeSessionId,
        object: 'checkout.session',
        payment_status: 'paid',
        payment_intent: `pi_sim_${crypto.randomUUID().slice(0, 12)}`,
        amount_total: order.totalPaise,
      },
    },
  });

  const signature = stripe.webhooks.generateTestHeaderString({
    payload,
    secret: env.STRIPE_WEBHOOK_SECRET,
  });

  const res = await fetch(`${serverUrl}/api/webhooks/stripe`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'stripe-signature': signature,
    },
    body: payload,
  });

  const text = await res.text();
  console.log(`POST ${serverUrl}/api/webhooks/stripe (${eventId}) -> ${res.status} ${text}`);
  await prisma.$disconnect();
}

main().catch(async (err) => {
  console.error(err);
  await prisma.$disconnect();
  process.exit(1);
});
