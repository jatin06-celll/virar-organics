import { apiClient } from './client.js';

export async function getDashboardApi() {
  const { data } = await apiClient.get('/admin/dashboard');
  return data;
}

export async function getAdminProductsApi(params = {}) {
  const { data } = await apiClient.get('/admin/products', { params });
  return data;
}

export async function createProductApi(payload) {
  const { data } = await apiClient.post('/admin/products', payload);
  return data;
}

export async function updateProductApi(id, payload) {
  const { data } = await apiClient.patch(`/admin/products/${id}`, payload);
  return data;
}

export async function adjustProductStockApi(id, delta) {
  const { data } = await apiClient.patch(`/admin/products/${id}/stock`, { delta });
  return data;
}

export async function deleteProductApi(id) {
  const { data } = await apiClient.delete(`/admin/products/${id}`);
  return data;
}

export async function getAdminCategoriesApi() {
  const { data } = await apiClient.get('/admin/categories');
  return data;
}

export async function createCategoryApi(payload) {
  const { data } = await apiClient.post('/admin/categories', payload);
  return data;
}

export async function updateCategoryApi(id, payload) {
  const { data } = await apiClient.patch(`/admin/categories/${id}`, payload);
  return data;
}

export async function deleteCategoryApi(id) {
  const { data } = await apiClient.delete(`/admin/categories/${id}`);
  return data;
}

export async function getAdminOrdersApi(params = {}) {
  const { data } = await apiClient.get('/admin/orders', { params });
  return data;
}

export async function getAdminOrderByIdApi(id) {
  const { data } = await apiClient.get(`/admin/orders/${id}`);
  return data;
}

export async function updateOrderStatusApi(id, status) {
  const { data } = await apiClient.patch(`/admin/orders/${id}/status`, { status });
  return data;
}

export async function createSalesUserApi(payload) {
  const { data } = await apiClient.post('/admin/users', payload);
  return data;
}

export async function uploadProductImageApi(file) {
  const { data } = await apiClient.post('/admin/uploads/product-image', file, {
    headers: { 'Content-Type': file.type },
  });
  return data;
}
