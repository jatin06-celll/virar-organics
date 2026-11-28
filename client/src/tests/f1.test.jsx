import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { getDefaultRouteForRole, getSafeNextPath } from '../utils/safeRedirect.js';
import { ProtectedRoute } from '../components/ProtectedRoute.jsx';
import { AuthContext } from '../context/AuthContext.jsx';
import {
  TOKEN_STORAGE_KEY,
  apiClient,
  normalizeAxiosError,
  setUnauthorizedHandler,
} from '../api/client.js';

function renderWithAuth(authValue, initialEntry = '/admin', roles = ['ADMIN']) {
  return render(
    <AuthContext.Provider value={authValue}>
      <MemoryRouter initialEntries={[initialEntry]}>
        <Routes>
          <Route
            path="/admin"
            element={
              <ProtectedRoute roles={roles}>
                <div>Secret Admin View</div>
              </ProtectedRoute>
            }
          />
          <Route path="/login" element={<div>Login Screen</div>} />
        </Routes>
      </MemoryRouter>
    </AuthContext.Provider>
  );
}

describe('PART F1 - API client, Auth & Route Guards', () => {
  beforeEach(() => {
    localStorage.clear();
    setUnauthorizedHandler(null);
  });

  it('getSafeNextPath rejects open redirects and allows internal paths', () => {
    expect(getSafeNextPath('//evil.com')).toBe('/');
    expect(getSafeNextPath('https://evil.com')).toBe('/');
    expect(getSafeNextPath('/\\evil.com')).toBe('/');
    expect(getSafeNextPath('/orders/123?tab=items')).toBe('/orders/123?tab=items');
  });

  it('getDefaultRouteForRole routes ADMIN, SALES, and CUSTOMER properly', () => {
    expect(getDefaultRouteForRole('ADMIN', '/orders')).toBe('/admin');
    expect(getDefaultRouteForRole('SALES', '/orders')).toBe('/admin/leads');
    expect(getDefaultRouteForRole('CUSTOMER', '/orders/1')).toBe('/orders/1');
    expect(getDefaultRouteForRole('CUSTOMER', '//evil.com')).toBe('/');
  });

  it('ProtectedRoute shows spinner while loading, redirects guest to /login?next=..., and blocks wrong role', () => {
    renderWithAuth({ user: null, token: null, loading: true });
    expect(screen.getByLabelText('Checking session')).toBeInTheDocument();

    renderWithAuth({ user: null, token: null, loading: false }, '/admin?tab=1');
    expect(screen.getByText('Login Screen')).toBeInTheDocument();

    renderWithAuth({
      user: { id: 'u1', name: 'Cust', email: 'c@test.com', role: 'CUSTOMER' },
      token: 'tok',
      loading: false,
    });
    expect(screen.getByText('You do not have access')).toBeInTheDocument();

    renderWithAuth({
      user: { id: 'u2', name: 'Adm', email: 'a@test.com', role: 'ADMIN' },
      token: 'tok',
      loading: false,
    });
    expect(screen.getByText('Secret Admin View')).toBeInTheDocument();
  });

  it('normalizeAxiosError handles network errors and contract error shapes', () => {
    const netErr = normalizeAxiosError({ message: 'Network Error' });
    expect(netErr.status).toBe(0);
    expect(netErr.code).toBe('NETWORK_ERROR');
    expect(netErr.message).toBe('Cannot reach the server, check your connection');

    const apiErr = normalizeAxiosError({
      response: {
        status: 409,
        data: {
          message: 'Out of stock',
          code: 'OUT_OF_STOCK',
          items: [{ productId: 'p1', available: 0 }],
        },
      },
    });
    expect(apiErr.status).toBe(409);
    expect(apiErr.code).toBe('OUT_OF_STOCK');
    expect(apiErr.extra.items).toHaveLength(1);
  });

  it('apiClient clears token and triggers unauthorizedHandler on 401 when Authorization header was sent', async () => {
    localStorage.setItem(TOKEN_STORAGE_KEY, 'expired-jwt');
    const onUnauth = vi.fn();
    setUnauthorizedHandler(onUnauth);

    const originalAdapter = apiClient.defaults.adapter;
    apiClient.defaults.adapter = async (config) => {
      const err = new Error('Unauthorized');
      err.config = config;
      err.response = {
        status: 401,
        data: { message: 'Invalid or expired token', code: 'UNAUTHORIZED' },
      };
      throw err;
    };

    try {
      await expect(apiClient.get('/auth/me')).rejects.toMatchObject({
        status: 401,
        code: 'UNAUTHORIZED',
      });
      expect(localStorage.getItem(TOKEN_STORAGE_KEY)).toBeNull();
      expect(onUnauth).toHaveBeenCalledTimes(1);
    } finally {
      apiClient.defaults.adapter = originalAdapter;
    }
  });
});
