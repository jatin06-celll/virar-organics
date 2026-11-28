import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { CART_STORAGE_KEY, CartProvider } from '../context/CartContext.jsx';
import { AuthContext } from '../context/AuthContext.jsx';
import { useCart } from '../hooks/useCart.js';
import { CartPage } from '../pages/CartPage.jsx';
import { CheckoutPage } from '../pages/CheckoutPage.jsx';
import { indianPhoneSchema, pincodeSchema, rupeesToPaise } from '../utils/validators.js';
import * as productsApi from '../api/products.js';
import * as ordersApi from '../api/orders.js';
import { ApiError } from '../api/client.js';

function CartHarness() {
  const { items, cartCount, addItem, setQty, removeItem, clearCart } = useCart();
  return (
    <div>
      <span data-testid="count">{cartCount}</span>
      <span data-testid="items">{JSON.stringify(items)}</span>
      <button onClick={() => addItem('prod-1', 150)}>Add150</button>
      <button onClick={() => setQty('prod-1', 0)}>Set0</button>
      <button onClick={() => removeItem('prod-1')}>Remove</button>
      <button onClick={clearCart}>Clear</button>
    </div>
  );
}

function renderApp(ui, authUser = null) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <AuthContext.Provider
        value={{ user: authUser, token: authUser ? 'tok' : null, loading: false }}
      >
        <CartProvider>
          <MemoryRouter>{ui}</MemoryRouter>
        </CartProvider>
      </AuthContext.Provider>
    </QueryClientProvider>
  );
}

describe('PART F3 - Cart, validators, and COD Checkout', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.restoreAllMocks();
  });

  it('validators: phone, pincode, and rupeesToPaise work accurately', () => {
    expect(indianPhoneSchema.parse('+91 98765-43210')).toBe('9876543210');
    expect(() => indianPhoneSchema.parse('12345')).toThrow();
    expect(pincodeSchema.parse('401303')).toBe('401303');
    expect(() => pincodeSchema.parse('4013')).toThrow();
    expect(rupeesToPaise('19.99')).toBe(1999);
    expect(rupeesToPaise(120.5)).toBe(12050);
  });

  it('CartContext clamps qty 1..99 and resets corrupted localStorage', () => {
    localStorage.setItem(CART_STORAGE_KEY, '{not-valid-json');
    render(
      <CartProvider>
        <CartHarness />
      </CartProvider>
    );
    expect(screen.getByTestId('count')).toHaveTextContent('0');

    fireEvent.click(screen.getByText('Add150'));
    expect(screen.getByTestId('count')).toHaveTextContent('99');

    fireEvent.click(screen.getByText('Set0'));
    expect(screen.getByTestId('count')).toHaveTextContent('1');

    fireEvent.click(screen.getByText('Clear'));
    expect(screen.getByTestId('count')).toHaveTextContent('0');
  });

  it('CartPage shows Staff restriction for ADMIN/SALES and flags unavailable/price-changed items', async () => {
    localStorage.setItem(
      CART_STORAGE_KEY,
      JSON.stringify([
        { productId: 'p-ok', qty: 2 },
        { productId: 'p-gone', qty: 1 },
      ])
    );
    localStorage.setItem('vo_cart_seen_prices', JSON.stringify({ 'p-ok': 10000 }));

    vi.spyOn(productsApi, 'getProductsApi').mockResolvedValue({
      items: [
        {
          id: 'p-ok',
          name: 'Organic Rice',
          pricePaise: 12000,
          imageUrl: '',
          stock: 10,
          inStock: true,
          isActive: true,
        },
      ],
      page: 1,
      pageSize: 50,
      total: 1,
    });

    renderApp(<CartPage />, { id: 's1', name: 'Sales', role: 'SALES' });

    await waitFor(() => {
      expect(screen.getByText('Organic Rice')).toBeInTheDocument();
    });
    expect(screen.getByText(/Price changed/i)).toBeInTheDocument();
    expect(screen.getByText(/No longer available/i)).toBeInTheDocument();
    expect(screen.getByText('Staff accounts cannot place orders')).toBeInTheDocument();
  });

  it('CheckoutPage handles 409 OUT_OF_STOCK and Update my cart button adjusts qty', async () => {
    localStorage.setItem(CART_STORAGE_KEY, JSON.stringify([{ productId: 'p-1', qty: 3 }]));

    vi.spyOn(productsApi, 'getProductsApi').mockResolvedValue({
      items: [
        {
          id: 'p-1',
          name: 'Moong Dal',
          pricePaise: 18500,
          imageUrl: '',
          stock: 3,
          inStock: true,
          isActive: true,
        },
      ],
      page: 1,
      pageSize: 50,
      total: 1,
    });

    vi.spyOn(ordersApi, 'createOrderApi').mockRejectedValueOnce(
      new ApiError({
        status: 409,
        message: 'Out of stock',
        code: 'OUT_OF_STOCK',
        extra: {
          items: [{ productId: 'p-1', name: 'Moong Dal', requested: 3, available: 1 }],
        },
      })
    );

    renderApp(<CheckoutPage />, { id: 'c1', name: 'Cust', role: 'CUSTOMER' });

    await waitFor(() => {
      expect(screen.getByText(/Moong Dal × 3/i)).toBeInTheDocument();
    });

    fireEvent.change(screen.getByLabelText(/Full Name/i), { target: { value: 'Rohan Patil' } });
    fireEvent.change(screen.getByLabelText(/Mobile Number/i), { target: { value: '9876543210' } });
    fireEvent.change(screen.getByLabelText(/Address Line 1/i), {
      target: { value: '12 MG Road, Virar' },
    });
    fireEvent.change(screen.getByLabelText(/City/i), { target: { value: 'Virar' } });
    fireEvent.change(screen.getByLabelText(/Pincode/i), { target: { value: '401303' } });

    fireEvent.click(screen.getByRole('button', { name: /place order/i }));

    await waitFor(() => {
      expect(screen.getByText(/Only 1 left of Moong Dal/i)).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: /update my cart/i }));
    await waitFor(() => {
      expect(screen.getByText(/Moong Dal × 1/i)).toBeInTheDocument();
    });
  });
});
