import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AuthContext } from '../context/AuthContext.jsx';
import { BulkEnquiryPage } from '../pages/BulkEnquiryPage.jsx';
import * as productsApi from '../api/products.js';
import * as leadsApi from '../api/leads.js';
import { ApiError } from '../api/client.js';

function renderBulk(user = null) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <AuthContext.Provider value={{ user, loading: false }}>
        <MemoryRouter>
          <BulkEnquiryPage />
        </MemoryRouter>
      </AuthContext.Provider>
    </QueryClientProvider>
  );
}

describe('PART F5 - Bulk Order Enquiry', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('prefills logged-in user name/email, survives product load failure, normalizes phone, and shows thank-you card', async () => {
    vi.spyOn(productsApi, 'getProductsApi').mockRejectedValue(new Error('Network fail'));
    const leadSpy = vi.spyOn(leadsApi, 'createPublicLeadApi').mockResolvedValue({
      id: 'lead-1',
      message: 'Thanks! Our team will contact you soon.',
    });

    renderBulk({ id: 'u1', name: 'Meera Nair', email: 'meera@example.com', role: 'CUSTOMER' });

    expect(screen.getByLabelText(/^Name/i)).toHaveValue('Meera Nair');
    expect(screen.getByLabelText(/^Email/i)).toHaveValue('meera@example.com');
    expect(screen.getByRole('option', { name: 'Not sure / multiple products' })).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/Mobile Number/i), {
      target: { value: '+91 98765-43210' },
    });
    fireEvent.change(screen.getByLabelText(/Estimated Quantity/i), { target: { value: '50' } });
    fireEvent.change(screen.getByLabelText(/Message/i), { target: { value: 'Need 50kg' } });

    fireEvent.click(screen.getByRole('button', { name: /submit enquiry/i }));

    await waitFor(() => {
      expect(screen.getByText('Thanks! Our team will contact you soon.')).toBeInTheDocument();
    });

    expect(leadSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        name: 'Meera Nair',
        phone: '9876543210',
        email: 'meera@example.com',
        quantity: 50,
        website: '',
      })
    );

    fireEvent.click(screen.getByRole('button', { name: /submit another enquiry/i }));
    expect(screen.getByRole('button', { name: /submit enquiry/i })).toBeInTheDocument();
  });

  it('shows friendly 429 rate-limit message', async () => {
    vi.spyOn(productsApi, 'getProductsApi').mockResolvedValue({ items: [] });
    vi.spyOn(leadsApi, 'createPublicLeadApi').mockRejectedValue(
      new ApiError({ status: 429, message: 'Too many requests', code: 'RATE_LIMITED' })
    );

    renderBulk();

    fireEvent.change(screen.getByLabelText(/^Name/i), { target: { value: 'Test User' } });
    fireEvent.change(screen.getByLabelText(/Mobile Number/i), { target: { value: '9876543210' } });
    fireEvent.change(screen.getByLabelText(/^Email/i), { target: { value: 't@example.com' } });
    fireEvent.click(screen.getByRole('button', { name: /submit enquiry/i }));

    await waitFor(() => {
      expect(
        screen.getByText('Too many attempts, please try again in a few minutes')
      ).toBeInTheDocument();
    });
  });
});
