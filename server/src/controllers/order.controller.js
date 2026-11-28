import * as orderService from '../services/order.service.js';

export async function createOrder(req, res) {
  const idempotencyKey = req.get('Idempotency-Key') || null;
  const { order, created } = await orderService.createOrder(
    req.user.id,
    req.body,
    idempotencyKey
  );
  res.status(created ? 201 : 200).json({ order });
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
