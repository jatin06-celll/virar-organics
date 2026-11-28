import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Toaster } from 'react-hot-toast';
import { AdminOrdersPage } from '../pages/admin/AdminOrdersPage.jsx';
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

function renderOrdersPage() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter>
        <AdminOrdersPage />
        <Toaster />
      </MemoryRouter>
    </QueryClientProvider>
  );
}

const baseAddress = {
  fullName: 'Asha Patil',
  phone: '9876543210',
  line1: '12 MG Road',
  city: 'Virar',
  state: 'Maharashtra',
  pincode: '401303',
};

const sampleOrders = [
  {
    id: '11111111-1111-4111-8111-111111111111',
    status: 'PENDING',
    paymentMethod: 'ONLINE',
    totalPaise: 25000,
    refundRequired: false,
    createdAt: '2026-11-28T09:00:00.000Z',
    paidAt: null,
    expiresAt: '2026-11-28T09:30:00.000Z',
    customer: { id: 'c1', name: 'Asha Patil', email: 'asha@example.com' },
    address: baseAddress,
    items: [{ productId: 'p1', name: 'Organic Moong Dal', pricePaise: 12500, qty: 2 }],
  },
  {
    id: '22222222-2222-4222-8222-222222222222',
    status: 'PENDING',
    paymentMethod: 'COD',
    totalPaise: 15000,
    refundRequired: true,
    createdAt: '2026-11-28T08:00:00.000Z',
    paidAt: null,
    expiresAt: null,
    customer: { id: 'c2', name: 'Rohan Joshi', email: 'rohan@example.com' },
    address: baseAddress,
    items: [{ productId: 'p2', name: 'Turmeric Powder', pricePaise: 15000, qty: 1 }],
  },
];

describe('PART F7 - Admin orders', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('shows Refund needed badge, hides Mark as paid for PENDING ONLINE, and allows Mark as paid + Cancel on PENDING COD', async () => {
    const listSpy = vi.spyOn(adminApi, 'getAdminOrdersApi').mockResolvedValue({
      items: sampleOrders,
      page: 1,
      pageSize: 12,
      total: 2,
    });
    vi.spyOn(adminApi, 'getAdminOrderByIdApi').mockImplementation(async (id) => ({
      order: sampleOrders.find((o) => o.id === id),
    }));
    const statusSpy = vi.spyOn(adminApi, 'updateOrderStatusApi').mockResolvedValue({
      order: { ...sampleOrders[1], status: 'CANCELLED' },
    });

    renderOrdersPage();

    await waitFor(() => {
      expect(screen.getByText('Asha Patil')).toBeInTheDocument();
    });
    expect(screen.getByText('Refund needed')).toBeInTheDocument();

    // Click PENDING ONLINE order -> must NOT show Mark as paid
    fireEvent.click(screen.getByText('Asha Patil'));
    await waitFor(() => {
      expect(screen.getByText('Organic Moong Dal')).toBeInTheDocument();
    });
    expect(screen.queryByRole('button', { name: 'Mark as paid' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeInTheDocument();

    // Close drawer, open PENDING COD order -> must show Mark as paid and Cancel
    fireEvent.click(screen.getByRole('button', { name: 'Close drawer' }));
    fireEvent.click(screen.getByText('Rohan Joshi'));
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Mark as paid' })).toBeInTheDocument();
    });

    // Click Cancel -> ConfirmDialog -> Confirm
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(
      screen.getByText('Cancelling will return the stock for all items to inventory.')
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Confirm cancel' }));

    await waitFor(() => {
      expect(statusSpy).toHaveBeenCalledWith(sampleOrders[1].id, 'CANCELLED');
      expect(screen.getByText('Order cancelled, stock returned')).toBeInTheDocument();
    });
    expect(listSpy).toHaveBeenCalled();
  });

  it('handles 409 INVALID_TRANSITION and shows per-tab empty state', async () => {
    const paidOrder = {
      ...sampleOrders[0],
      id: '33333333-3333-4333-8333-333333333333',
      status: 'PAID',
    };

    const listSpy = vi
      .spyOn(adminApi, 'getAdminOrdersApi')
      .mockResolvedValueOnce({
        items: [paidOrder],
        page: 1,
        pageSize: 12,
        total: 1,
      })
      .mockResolvedValue({
        items: [],
        page: 1,
        pageSize: 12,
        total: 0,
      });

    vi.spyOn(adminApi, 'getAdminOrderByIdApi').mockResolvedValue({ order: paidOrder });
    vi.spyOn(adminApi, 'updateOrderStatusApi').mockRejectedValue(
      new ApiError({
        status: 409,
        message: 'Invalid transition',
        code: 'INVALID_TRANSITION',
      })
    );

    renderOrdersPage();

    await waitFor(() => {
      expect(screen.getByText('Asha Patil')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByText('Asha Patil'));
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Mark shipped' })).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: 'Mark shipped' }));

    await waitFor(() => {
      expect(screen.getByText('This order was changed by someone else')).toBeInTheDocument();
    });
    expect(listSpy.mock.calls.length).toBeGreaterThanOrEqual(2);

    // Close drawer and switch to Delivered tab -> empty state
    fireEvent.click(screen.getByRole('button', { name: 'Close drawer' }));
    fireEvent.click(screen.getByRole('tab', { name: 'Delivered' }));

    await waitFor(() => {
      expect(screen.getByText('No delivered orders')).toBeInTheDocument();
    });
  });
});
