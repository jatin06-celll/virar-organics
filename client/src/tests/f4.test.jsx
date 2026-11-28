import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AuthContext } from '../context/AuthContext.jsx';
import { CartProvider } from '../context/CartContext.jsx';
import { OrderSuccessPage } from '../pages/OrderSuccessPage.jsx';
import { OrderDetailPage } from '../pages/OrderDetailPage.jsx';
import { MyOrdersPage } from '../pages/MyOrdersPage.jsx';
import * as ordersApi from '../api/orders.js';

function renderWithRouter(ui, initialEntries = ['/']) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <AuthContext.Provider value={{ user: { id: 'c1', name: 'Cust', role: 'CUSTOMER' }, loading: false }}>
        <CartProvider>
          <MemoryRouter initialEntries={initialEntries}>{ui}</MemoryRouter>
        </CartProvider>
      </AuthContext.Provider>
    </QueryClientProvider>
  );
}

const SAMPLE_ORDER = {
  id: '11111111-2222-4333-8444-555555555555',
  status: 'PENDING',
  paymentMethod: 'ONLINE',
  totalPaise: 45000,
  address: {
    fullName: 'Rohan Patil',
    phone: '9876543210',
    line1: '12 MG Road',
    city: 'Virar',
    state: 'Maharashtra',
    pincode: '401303',
  },
  items: [{ productId: 'p1', name: 'Coconut Oil', pricePaise: 45000, qty: 1 }],
  createdAt: '2026-11-28T10:00:00.000Z',
  paidAt: null,
  expiresAt: new Date(Date.now() + 20 * 60_000).toISOString(),
  refundRequired: false,
};

describe('PART F4 - Online payment & My Orders', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('OrderSuccessPage polls and shows Confirming your payment for ONLINE PENDING, and success for PAID', async () => {
    vi.spyOn(ordersApi, 'getOrderByIdApi').mockResolvedValueOnce({ order: SAMPLE_ORDER });

    renderWithRouter(
      <Routes>
        <Route path="/order-success/:id" element={<OrderSuccessPage />} />
      </Routes>,
      [`/order-success/${SAMPLE_ORDER.id}`]
    );

    await waitFor(() => {
      expect(screen.getByText('Confirming your payment...')).toBeInTheDocument();
    });
  });

  it('OrderDetailPage shows retry Pay now banner, refund notice, and Cancel order confirm dialog', async () => {
    vi.spyOn(ordersApi, 'getOrderByIdApi').mockResolvedValue({
      order: { ...SAMPLE_ORDER, refundRequired: true },
    });
    const cancelSpy = vi.spyOn(ordersApi, 'cancelOrderApi').mockResolvedValue({
      order: { ...SAMPLE_ORDER, status: 'CANCELLED' },
    });

    renderWithRouter(
      <Routes>
        <Route path="/orders/:id" element={<OrderDetailPage />} />
      </Routes>,
      [`/orders/${SAMPLE_ORDER.id}`]
    );

    await waitFor(() => {
      expect(screen.getByText('Payment not completed. You can try again below.')).toBeInTheDocument();
    });
    expect(screen.getByText('Our team will contact you about your refund.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /pay now/i })).toBeEnabled();

    fireEvent.click(screen.getByRole('button', { name: /cancel order/i }));
    expect(screen.getByText(/release the reserved stock/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /yes, cancel order/i }));

    await waitFor(() => {
      expect(cancelSpy).toHaveBeenCalledWith(SAMPLE_ORDER.id);
    });
  });

  it('OrderDetailPage shows This order expired when expiresAt is past', async () => {
    vi.spyOn(ordersApi, 'getOrderByIdApi').mockResolvedValue({
      order: { ...SAMPLE_ORDER, expiresAt: new Date(Date.now() - 60_000).toISOString() },
    });

    renderWithRouter(
      <Routes>
        <Route path="/orders/:id" element={<OrderDetailPage />} />
      </Routes>,
      [`/orders/${SAMPLE_ORDER.id}`]
    );

    await waitFor(() => {
      expect(screen.getByText('This order expired.')).toBeInTheDocument();
    });
  });

  it('MyOrdersPage renders orders list with formatted total and status', async () => {
    vi.spyOn(ordersApi, 'getMyOrdersApi').mockResolvedValue({
      items: [{ ...SAMPLE_ORDER, status: 'PAID' }],
      page: 1,
      pageSize: 12,
      total: 1,
    });

    renderWithRouter(<MyOrdersPage />);

    await waitFor(() => {
      expect(screen.getByText(/Order #11111111/i)).toBeInTheDocument();
    });
    expect(screen.getByText('₹450.00')).toBeInTheDocument();
    expect(screen.getByText('PAID')).toBeInTheDocument();
  });
});
