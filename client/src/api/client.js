import axios from 'axios';

export const TOKEN_STORAGE_KEY = 'vo_token';

let unauthorizedHandler = null;

export function setUnauthorizedHandler(fn) {
  unauthorizedHandler = fn;
}

export class ApiError extends Error {
  constructor({ status, message, code = null, details = [], extra = {} }) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.details = details;
    this.extra = extra;
  }
}

export function normalizeAxiosError(error) {
  if (!error.response) {
    return new ApiError({
      status: 0,
      message: 'Cannot reach the server, check your connection',
      code: 'NETWORK_ERROR',
      details: [],
      extra: {},
    });
  }

  const { status, data } = error.response;
  const payload = data && typeof data === 'object' ? data : {};
  const { message, code = null, details = [], ...extra } = payload;

  return new ApiError({
    status,
    message: message || 'Something went wrong. Please try again.',
    code,
    details: Array.isArray(details) ? details : [],
    extra,
  });
}

export const apiClient = axios.create({
  baseURL: import.meta.env.VITE_API_URL || 'http://localhost:5000/api',
  timeout: 15_000,
});

apiClient.interceptors.request.use((config) => {
  const token = localStorage.getItem(TOKEN_STORAGE_KEY);
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

apiClient.interceptors.response.use(
  (response) => response,
  (error) => {
    const normalized = normalizeAxiosError(error);
    const hadAuthHeader = Boolean(error.config?.headers?.Authorization);

    // Only treat 401 as an expired session when a Bearer token was actually sent.
    if (normalized.status === 401 && hadAuthHeader) {
      localStorage.removeItem(TOKEN_STORAGE_KEY);
      if (unauthorizedHandler) {
        unauthorizedHandler('Session expired, please log in again');
      }
    }

    return Promise.reject(normalized);
  }
);
