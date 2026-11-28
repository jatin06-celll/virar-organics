import { apiClient } from './client.js';

export async function createPublicLeadApi(payload) {
  const { data } = await apiClient.post('/leads', payload);
  return data;
}

export async function getLeadsApi(params = {}) {
  const { data } = await apiClient.get('/leads', { params });
  return data;
}

export async function getTodayLeadsApi() {
  const { data } = await apiClient.get('/leads/today');
  return data;
}

export async function getLeadByIdApi(id) {
  const { data } = await apiClient.get(`/leads/${id}`);
  return data;
}

export async function updateLeadApi(id, payload) {
  const { data } = await apiClient.patch(`/leads/${id}`, payload);
  return data;
}

export async function addLeadNoteApi(id, payload) {
  const { data } = await apiClient.post(`/leads/${id}/notes`, payload);
  return data;
}
