import { apiClient } from './client.js';

export async function getCategoriesApi() {
  const { data } = await apiClient.get('/categories');
  return data;
}

export async function getProductsApi(params = {}) {
  const { data } = await apiClient.get('/products', { params });
  return data;
}

export async function getProductByIdApi(id) {
  const { data } = await apiClient.get(`/products/${id}`);
  return data;
}
