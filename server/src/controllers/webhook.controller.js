import { env } from '../config/env.js';
import { prisma } from '../config/prisma.js';
import { stripe } from '../config/stripe.js';
import { AppError } from '../utils/AppError.js';
import { markOrderPaid } from '../services/payment.service.js';
import { cancelOrderWithTx } from '../services/order.service.js';

export async function handleStripeWebhook(req, res) {
  const signature = req.headers['stripe-signature'];
  if (!signature) {
    throw new AppError(400, 'Missing stripe-signature header', 'VALIDATION_ERROR');
  }

  let event;
  try {
    event = stripe.webhooks.constructEvent(req.body, signature, env.STRIPE_WEBHOOK_SECRET);
  } catch (err) {
    console.warn('[Stripe] Invalid webhook signature:', err?.message || err);
    throw new AppError(400, 'Invalid webhook signature', 'VALIDATION_ERROR');
  }

  try {
    const outcome = await prisma.$transaction(
      async (tx) => {
        // Record event.id inside the SAME transaction as markOrderPaid/cancelOrder.
        // If processing fails and rolls back, the event row rolls back too so Stripe retries.
        await tx.processedWebhookEvent.create({
          data: { eventId: event.id },
        });

        const session = event.data?.object;

        if (event.type === 'checkout.session.completed') {
          if (session?.payment_status !== 'paid') {
            return { result: 'ignored_unpaid' };
          }
          return markOrderPaid(tx, {
            stripeSessionId: session.id,
            paymentIntentId: session.payment_intent || null,
            amountTotalPaise: session.amount_total,
          });
        }

        if (event.type === 'checkout.session.async_payment_succeeded') {
          return markOrderPaid(tx, {
            stripeSessionId: session.id,
            paymentIntentId: session.payment_intent || null,
            amountTotalPaise: session.amount_total,
          });
        }

        if (event.type === 'checkout.session.expired') {
          const order = await tx.order.findUnique({
            where: { stripeSessionId: session.id },
            select: { id: true },
          });
          if (!order) {
            return { result: 'ignored' };
          }
          await cancelOrderWithTx(tx, order.id, { reason: 'expired' });
          return { result: 'cancelled_expired' };
        }

        if (event.type === 'checkout.session.async_payment_failed') {
          console.warn(`[Stripe] Async payment failed for session ${session?.id}`);
          return { result: 'logged_failure' };
        }

        return { result: 'ignored' };
      },
      { timeout: 15000 }
    );

    console.log(`[Stripe] Webhook ${event.type} (${event.id}) -> ${outcome.result}`);
    return res.status(200).json({ received: true, result: outcome.result });
  } catch (err) {
    // Duplicate delivery of the exact same Stripe event id
    if (err?.code === 'P2002') {
      console.log(`[Stripe] Duplicate webhook ${event.id} ignored`);
      return res.status(200).json({ received: true, result: 'duplicate' });
    }
    throw err;
  }
}
