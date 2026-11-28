import * as orderService from '../services/order.service.js';
import * as paymentService from '../services/payment.service.js';

export async function createOrder(req, res) {
  const idempotencyKey = req.get('Idempotency-Key') || null;
  const { order, created } = await orderService.createOrder(
    req.user.id,
    req.body,
    idempotencyKey
  );

  if (order.paymentMethod === 'ONLINE') {
    if (created) {
      try {
        const session = await paymentService.createCheckoutSessionForOrder(order);
        return res.status(201).json({ order, checkout: { url: session.url } });
      } catch (err) {
        // Return reserved stock if Stripe Checkout Session creation fails.
        await paymentService.cancelOnlineOrderOnStripeFailure(order.id);
        throw err;
      }
    }

    const checkout = await paymentService.getActiveCheckoutForReplay(order);
    return res.status(200).json({ order, ...(checkout ? { checkout } : {}) });
  }

  return res.status(created ? 201 : 200).json({ order });
}

export async function payOrder(req, res) {
  const result = await paymentService.retryOrderPayment(req.user.id, req.params.id);
  res.json(result);
}

export async function getMyOrders(req, res) {
  const result = await orderService.listMyOrders(req.user.id, req.query);
  res.json(result);
}

export async function getMyOrderById(req, res) {
  const result = await orderService.getMyOrderById(req.user.id, req.params.id);
  res.json(result);
}

export async function cancelMyOrder(req, res) {
  const result = await orderService.cancelMyOrder(req.user.id, req.params.id);
  res.json(result);
}
