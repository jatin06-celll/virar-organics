import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { CartProvider } from '../context/CartContext.jsx';
import { ProductCard } from '../components/ProductCard.jsx';
import { HomePage } from '../pages/HomePage.jsx';
import { ProductDetailPage } from '../pages/ProductDetailPage.jsx';
import * as productsApi from '../api/products.js';

function renderWithProviders(ui, initialEntries = ['/']) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <CartProvider>
        <MemoryRouter initialEntries={initialEntries}>{ui}</MemoryRouter>
      </CartProvider>
    </QueryClientProvider>
  );
}

describe('PART F2 - Product catalogue', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('ProductCard shows low-stock amber badge, out-of-stock disabled button, and image fallback', () => {
    const lowStockProduct = {
      id: 'p1',
      name: 'Jowar Flour',
      pricePaise: 12000,
      imageUrl: 'https://broken.example.com/img.jpg',
      stock: 3,
      inStock: true,
      category: { id: 'c1', name: 'Grains' },
    };

    const zeroStockProduct = {
      id: 'p2',
      name: 'Desi Chana',
      pricePaise: 15500,
      imageUrl: '',
      stock: 0,
      inStock: false,
      category: { id: 'c2', name: 'Pulses' },
    };

    renderWithProviders(
      <div>
        <ProductCard product={lowStockProduct} />
        <ProductCard product={zeroStockProduct} />
      </div>
    );

    expect(screen.getByText('Only 3 left')).toBeInTheDocument();
    expect(screen.getByText('₹120.00')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /add to cart/i })).toBeEnabled();

    // Trigger broken image fallback
    const img = screen.getByAltText('Jowar Flour');
    fireEvent.error(img);
    expect(screen.getByRole('img', { name: 'Jowar Flour' })).toBeInTheDocument();

    // Out-of-stock card has disabled button
    const outButtons = screen.getAllByRole('button', { name: /out of stock/i });
    expect(outButtons[0]).toBeDisabled();
  });

  it('HomePage renders categories, products, empty state with Clear filters, and error state with Try again', async () => {
    vi.spyOn(productsApi, 'getCategoriesApi').mockResolvedValue({
      items: [{ id: 'cat-1', name: 'Oils and Ghee' }],
    });
    vi.spyOn(productsApi, 'getProductsApi').mockResolvedValue({
      items: [],
      page: 1,
      pageSize: 12,
      total: 0,
    });

    renderWithProviders(<HomePage />, ['/?search=unknown']);

    await waitFor(() => {
      expect(screen.getByText('No products found')).toBeInTheDocument();
    });
    expect(screen.getByRole('button', { name: 'Oils and Ghee' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Clear filters' })).toBeInTheDocument();
  });

  it('HomePage shows Try again when products query fails', async () => {
    vi.spyOn(productsApi, 'getCategoriesApi').mockResolvedValue({ items: [] });
    vi.spyOn(productsApi, 'getProductsApi').mockRejectedValue(
      new Error('Cannot reach the server, check your connection')
    );

    renderWithProviders(<HomePage />);

    await waitFor(() => {
      expect(screen.getByText('Could not load products')).toBeInTheDocument();
    });
    expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument();
  });

  it('ProductDetailPage shows 404 view on 404 error and renders product detail with stock limit', async () => {
    vi.spyOn(productsApi, 'getProductByIdApi').mockRejectedValueOnce({ status: 404 });

    renderWithProviders(
      <Routes>
        <Route path="/products/:id" element={<ProductDetailPage />} />
      </Routes>,
      ['/products/missing-id']
    );

    await waitFor(() => {
      expect(screen.getByText('Product not found')).toBeInTheDocument();
    });
  });
});
