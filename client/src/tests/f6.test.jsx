import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Toaster } from 'react-hot-toast';
import { AuthContext } from '../context/AuthContext.jsx';
import { ProtectedRoute } from '../components/ProtectedRoute.jsx';
import { AdminLayout } from '../layouts/AdminLayout.jsx';
import { AdminDashboardPage } from '../pages/admin/AdminDashboardPage.jsx';
import { AdminProductsPage } from '../pages/admin/AdminProductsPage.jsx';
import { AdminCategoriesPage } from '../pages/admin/AdminCategoriesPage.jsx';
import * as adminApi from '../api/admin.js';
import { ApiError } from '../api/client.js';

if (typeof window !== 'undefined' && !window.matchMedia) {
  window.matchMedia = vi.fn().mockImplementation((query) => ({
    matches: false,
    media: query,
    onchange: null,
    addListener: vi.fn(),
    removeListener: vi.fn(),
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    dispatchEvent: vi.fn(),
  }));
}

function renderWithProviders(ui, { user = { id: 'a1', name: 'Admin', role: 'ADMIN' }, route = '/admin' } = {}) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <AuthContext.Provider value={{ user, loading: false, logout: vi.fn() }}>
        <MemoryRouter initialEntries={[route]}>
          {ui}
          <Toaster />
        </MemoryRouter>
      </AuthContext.Provider>
    </QueryClientProvider>
  );
}

describe('PART F6 - Admin shell, dashboard, products and categories', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('shows role-aware sidebar links and blocks SALES from /admin/products', () => {
    const adminRender = renderWithProviders(
      <Routes>
        <Route path="/admin" element={<AdminLayout />}>
          <Route index element={<div>Dash</div>} />
        </Route>
      </Routes>,
      { user: { id: 'a1', name: 'Admin', role: 'ADMIN' }, route: '/admin' }
    );
    expect(screen.getByRole('link', { name: 'Dashboard' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Products' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Categories' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Orders' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Leads' })).toBeInTheDocument();
    adminRender.unmount();

    renderWithProviders(
      <Routes>
        <Route path="/admin" element={<AdminLayout />}>
          <Route
            path="products"
            element={
              <ProtectedRoute roles={['ADMIN']}>
                <div>Products Secret</div>
              </ProtectedRoute>
            }
          />
        </Route>
      </Routes>,
      { user: { id: 's1', name: 'Sales', role: 'SALES' }, route: '/admin/products' }
    );

    expect(screen.queryByRole('link', { name: 'Products' })).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Leads' })).toBeInTheDocument();
    expect(screen.getByText('You do not have access')).toBeInTheDocument();
  });

  it('renders dashboard metrics with formatPaise and retries on error', async () => {
    const dashSpy = vi
      .spyOn(adminApi, 'getDashboardApi')
      .mockRejectedValueOnce(new Error('Server down'))
      .mockResolvedValueOnce({
        ordersToday: 7,
        revenueThisMonthPaise: 125050,
        newLeads: 4,
      });

    renderWithProviders(<AdminDashboardPage />);

    await waitFor(() => {
      expect(screen.getByText('Failed to load dashboard metrics')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: /retry/i }));

    await waitFor(() => {
      expect(screen.getByText('7')).toBeInTheDocument();
    });
    expect(screen.getByText('₹1,250.50')).toBeInTheDocument();
    expect(screen.getByText('4')).toBeInTheDocument();
    expect(dashSpy).toHaveBeenCalledTimes(2);
  });

  it('manages products: badges, price conversion, edit without stock, stock delta 409, deactivate/reactivate', async () => {
    const categories = [{ id: 'cat-1', name: 'Pulses' }];
    const products = [
      {
        id: 'p-1',
        name: 'Moong Dal',
        description: 'Organic split moong',
        pricePaise: 1250,
        imageUrl: '',
        stock: 3,
        inStock: true,
        isActive: true,
        category: { id: 'cat-1', name: 'Pulses' },
      },
      {
        id: 'p-2',
        name: 'Old Millets',
        description: '',
        pricePaise: 9000,
        imageUrl: '',
        stock: 0,
        inStock: false,
        isActive: false,
        category: { id: 'cat-1', name: 'Pulses' },
      },
    ];

    vi.spyOn(adminApi, 'getAdminCategoriesApi').mockResolvedValue({ items: categories });
    vi.spyOn(adminApi, 'getAdminProductsApi').mockResolvedValue({
      items: products,
      page: 1,
      pageSize: 12,
      total: 2,
    });
    const createSpy = vi.spyOn(adminApi, 'createProductApi').mockResolvedValue({ product: products[0] });
    const updateSpy = vi.spyOn(adminApi, 'updateProductApi').mockResolvedValue({ product: products[0] });
    const stockSpy = vi
      .spyOn(adminApi, 'adjustProductStockApi')
      .mockRejectedValueOnce(new ApiError({ status: 409, message: 'Conflict', code: 'CONFLICT' }))
      .mockResolvedValueOnce({ product: { ...products[0], stock: 8 } });
    const deleteSpy = vi.spyOn(adminApi, 'deleteProductApi').mockResolvedValue({ product: products[0] });

    renderWithProviders(<AdminProductsPage />);

    await waitFor(() => {
      expect(screen.getByText('Moong Dal')).toBeInTheDocument();
    });
    expect(screen.getByText('Low (3)')).toBeInTheDocument();
    expect(screen.getByText('Out of stock (0)')).toBeInTheDocument();
    expect(screen.getByText('Inactive')).toBeInTheDocument();

    // Add product with price "12.5" -> 1250 paise, and verify invalid price / URL blocked
    fireEvent.click(screen.getByRole('button', { name: /add product/i }));
    fireEvent.change(screen.getByLabelText(/Product Name/i), { target: { value: 'Chana Dal' } });
    fireEvent.change(screen.getByLabelText(/Price/i), { target: { value: '0' } });
    fireEvent.change(screen.getByLabelText(/Image URL/i), { target: { value: 'ftp://bad.url' } });
    fireEvent.click(screen.getByRole('button', { name: /create product/i }));

    await waitFor(() => {
      expect(screen.getByText(/Price must be greater than ₹0/i)).toBeInTheDocument();
    });
    expect(screen.getByText(/Image URL must start with http/i)).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/Price/i), { target: { value: '12.5' } });
    fireEvent.change(screen.getByLabelText(/Image URL/i), { target: { value: 'https://example.com/chana.jpg' } });
    fireEvent.change(screen.getByLabelText(/Initial Stock/i), { target: { value: '10' } });
    fireEvent.click(screen.getByRole('button', { name: /create product/i }));

    await waitFor(() => {
      expect(createSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          name: 'Chana Dal',
          pricePaise: 1250,
          categoryId: 'cat-1',
          stock: 10,
        })
      );
    });

    // Edit product -> must NOT send stock
    const editButtons = screen.getAllByRole('button', { name: /edit/i });
    fireEvent.click(editButtons[0]);
    fireEvent.change(screen.getByLabelText(/Price/i), { target: { value: '12.50' } });
    fireEvent.click(screen.getByRole('button', { name: /save changes/i }));

    await waitFor(() => {
      expect(updateSpy).toHaveBeenCalledWith(
        'p-1',
        expect.not.objectContaining({ stock: expect.anything() })
      );
    });

    // Stock delta 409 -> 'Stock cannot go below 0'
    fireEvent.click(screen.getByRole('button', { name: 'Decrease stock for Moong Dal' }));
    await waitFor(() => {
      expect(stockSpy).toHaveBeenCalledWith('p-1', -1);
      expect(screen.getByText('Stock cannot go below 0')).toBeInTheDocument();
    });

    // Adjust stock popover
    fireEvent.click(screen.getAllByRole('button', { name: /adjust stock/i })[0]);
    fireEvent.change(screen.getByLabelText('Stock delta'), { target: { value: '5' } });
    fireEvent.click(screen.getByRole('button', { name: 'Apply' }));
    await waitFor(() => {
      expect(stockSpy).toHaveBeenCalledWith('p-1', 5);
    });

    // Deactivate confirm dialog
    fireEvent.click(screen.getByRole('button', { name: /deactivate/i }));
    expect(
      screen.getByText('The product will be hidden from the store; old orders are not affected')
    ).toBeInTheDocument();
    fireEvent.click(screen.getAllByRole('button', { name: 'Deactivate' }).at(-1));
    await waitFor(() => {
      expect(deleteSpy).toHaveBeenCalledWith('p-1');
    });

    // Reactivate
    fireEvent.click(screen.getByRole('button', { name: /reactivate/i }));
    await waitFor(() => {
      expect(updateSpy).toHaveBeenCalledWith('p-2', { isActive: true });
    });
  });

  it('manages categories inline and shows 409 message when category still has products', async () => {
    vi.spyOn(adminApi, 'getAdminCategoriesApi').mockResolvedValue({
      items: [{ id: 'cat-1', name: 'Pulses' }],
    });
    const createSpy = vi.spyOn(adminApi, 'createCategoryApi').mockResolvedValue({
      category: { id: 'cat-2', name: 'Spices' },
    });
    const updateSpy = vi.spyOn(adminApi, 'updateCategoryApi').mockResolvedValue({
      category: { id: 'cat-1', name: 'Organic Pulses' },
    });
    vi.spyOn(adminApi, 'deleteCategoryApi').mockRejectedValue(
      new ApiError({ status: 409, message: 'Category still has products', code: 'CONFLICT' })
    );

    renderWithProviders(<AdminCategoriesPage />);

    await waitFor(() => {
      expect(screen.getByText('Pulses')).toBeInTheDocument();
    });

    // Inline add
    fireEvent.change(screen.getByLabelText('New category name'), { target: { value: 'Spices' } });
    fireEvent.click(screen.getByRole('button', { name: /add category/i }));
    await waitFor(() => {
      expect(createSpy).toHaveBeenCalledWith({ name: 'Spices' });
    });

    // Inline rename
    fireEvent.click(screen.getByRole('button', { name: /rename/i }));
    fireEvent.change(screen.getByLabelText('Rename Pulses'), {
      target: { value: 'Organic Pulses' },
    });
    fireEvent.click(screen.getByRole('button', { name: /save/i }));
    await waitFor(() => {
      expect(updateSpy).toHaveBeenCalledWith('cat-1', { name: 'Organic Pulses' });
    });

    // Delete 409
    fireEvent.click(screen.getByRole('button', { name: /delete/i }));
    fireEvent.click(screen.getAllByRole('button', { name: 'Delete' }).at(-1));
    await waitFor(() => {
      expect(
        screen.getAllByText('Cannot delete category: category still has products.').length
      ).toBeGreaterThan(0);
    });
  });
});
