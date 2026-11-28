import { apiClient } from './client.js';

export async function createOrderApi(payload, idempotencyKey) {
  const headers = idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : {};
  const { data } = await apiClient.post('/orders', payload, { headers });
  return data;
}

export async function getMyOrdersApi(params = {}) {
  const { data } = await apiClient.get('/orders/my', { params });
  return data;
}

export async function getOrderByIdApi(id) {
  const { data } = await apiClient.get(`/orders/${id}`);
  return data;
}

export async function payOrderApi(id) {
  const { data } = await apiClient.post(`/orders/${id}/pay`);
  return data;
}

export async function cancelOrderApi(id) {
  const { data } = await apiClient.post(`/orders/${id}/cancel`);
  return data;
}
