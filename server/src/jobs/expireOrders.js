import { prisma } from '../config/prisma.js';
import { stripe } from '../config/stripe.js';
import { markOrderPaid } from '../services/payment.service.js';
import { cancelOrder } from '../services/order.service.js';

export async function expireStaleOrders() {
  const staleOrders = await prisma.order.findMany({
    where: {
      paymentMethod: 'ONLINE',
      status: 'PENDING',
      expiresAt: { lte: new Date() },
    },
    orderBy: { expiresAt: 'asc' },
    take: 50,
    select: { id: true, stripeSessionId: true },
  });

  const results = [];

  for (const order of staleOrders) {
    try {
      let session = null;
      if (order.stripeSessionId) {
        session = await stripe.checkout.sessions.retrieve(order.stripeSessionId);
      }

      if (session?.payment_status === 'paid') {
        const res = await prisma.$transaction(
          (tx) =>
            markOrderPaid(tx, {
              stripeSessionId: session.id,
              paymentIntentId: session.payment_intent || null,
              amountTotalPaise: session.amount_total,
            }),
          { timeout: 15000 }
        );
        results.push({ orderId: order.id, action: res.result });
      } else {
        await cancelOrder(order.id, { reason: 'expired' });
        results.push({ orderId: order.id, action: 'expired' });
      }
    } catch (err) {
      console.error(`[ExpireOrders] Failed processing order ${order.id}:`, err?.message || err);
      results.push({ orderId: order.id, action: 'error' });
    }
  }

  return results;
}

export function startExpiryJob() {
  const timer = setInterval(() => {
    expireStaleOrders().catch((err) => {
      console.error('[ExpireOrders] Unexpected job error:', err?.message || err);
    });
  }, 60_000);

  timer.unref();
  return timer;
}
