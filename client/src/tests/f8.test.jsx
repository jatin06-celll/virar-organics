import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Toaster } from 'react-hot-toast';
import { AdminLeadsPage } from '../pages/admin/AdminLeadsPage.jsx';
import * as leadsApi from '../api/leads.js';
import { todayIstDateString } from '../utils/format.js';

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

function renderLeadsPage() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter>
        <AdminLeadsPage />
        <Toaster />
      </MemoryRouter>
    </QueryClientProvider>
  );
}

const sampleLeads = [
  {
    id: 'lead-1',
    name: 'Vikram Desai',
    phone: '9876543210',
    email: 'vikram@example.com',
    productId: 'p1',
    productName: 'Organic Moong Dal',
    quantity: 50,
    message: 'Need 50kg\nPlease call back',
    status: 'NEW',
    followUpDate: todayIstDateString(),
    createdAt: '2026-11-28T09:00:00.000Z',
    updatedAt: '2026-11-28T09:00:00.000Z',
  },
];

describe('PART F8 - Mini CRM screens (/admin/leads)', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('shows empty follow-ups message and rolls back optimistic Mark contacted on error', async () => {
    vi.spyOn(leadsApi, 'getTodayLeadsApi').mockResolvedValue({ today: [], overdue: [] });
    vi.spyOn(leadsApi, 'getLeadsApi').mockResolvedValue({
      items: sampleLeads,
      page: 1,
      pageSize: 12,
      total: 1,
    });
    const updateSpy = vi
      .spyOn(leadsApi, 'updateLeadApi')
      .mockRejectedValue(new Error('Network error'));

    renderLeadsPage();

    await waitFor(() => {
      expect(screen.getByText('No follow-ups due today')).toBeInTheDocument();
    });

    const markBtn = screen.getAllByRole('button', { name: /mark contacted/i })[0];
    fireEvent.click(markBtn);

    await waitFor(() => {
      expect(updateSpy).toHaveBeenCalledWith('lead-1', { status: 'CONTACTED' });
      expect(screen.getByText('Network error')).toBeInTheDocument();
    });
    // Rolled back to NEW so Mark contacted button is still visible
    expect(screen.getAllByRole('button', { name: /mark contacted/i }).length).toBeGreaterThan(0);
  });

  it('opens drawer from follow-ups, validates past date, saves note with Ctrl+Enter as plain text', async () => {
    vi.spyOn(leadsApi, 'getTodayLeadsApi').mockResolvedValue({
      today: [sampleLeads[0]],
      overdue: [
        {
          ...sampleLeads[0],
          id: 'lead-overdue',
          name: 'Overdue Buyer',
          followUpDate: '2026-01-01',
        },
      ],
    });
    vi.spyOn(leadsApi, 'getLeadsApi').mockResolvedValue({
      items: sampleLeads,
      page: 1,
      pageSize: 12,
      total: 1,
    });
    vi.spyOn(leadsApi, 'getLeadByIdApi').mockResolvedValue({
      lead: sampleLeads[0],
      notes: [
        {
          id: 'n-sys',
          text: 'Status changed from NEW to CONTACTED',
          isSystem: true,
          createdAt: '2026-11-28T10:00:00.000Z',
          author: null,
        },
        {
          id: 'n-human',
          text: '<script>alert(1)</script>\nLine 2',
          isSystem: false,
          createdAt: '2026-11-28T09:30:00.000Z',
          author: { id: 's1', name: 'Sales Rep' },
        },
      ],
    });
    const updateSpy = vi.spyOn(leadsApi, 'updateLeadApi').mockResolvedValue({
      lead: { ...sampleLeads[0], status: 'CONTACTED' },
    });
    const noteSpy = vi.spyOn(leadsApi, 'addLeadNoteApi').mockResolvedValue({
      note: {
        id: 'n-new',
        text: 'Called customer',
        isSystem: false,
        createdAt: '2026-11-28T11:00:00.000Z',
        author: { id: 's1', name: 'Sales Rep' },
      },
    });

    renderLeadsPage();

    await waitFor(() => {
      expect(screen.getByText('Overdue Buyer')).toBeInTheDocument();
    });

    // Click due-today item to open drawer
    fireEvent.click(screen.getAllByText('Vikram Desai')[0]);

    await waitFor(() => {
      expect(screen.getByRole('link', { name: /whatsapp/i })).toHaveAttribute(
        'href',
        'https://wa.me/919876543210'
      );
    });
    expect(screen.getByRole('link', { name: /9876543210/i })).toHaveAttribute(
      'href',
      'tel:9876543210'
    );
    expect(screen.getByRole('link', { name: /vikram@example\.com/i })).toHaveAttribute(
      'href',
      'mailto:vikram@example.com'
    );

    // System vs human note rendered safely as text
    await waitFor(() => {
      expect(screen.getByText('System')).toBeInTheDocument();
    });
    expect(screen.getByText('Sales Rep')).toBeInTheDocument();
    expect(screen.getByText(/<script>alert\(1\)<\/script>/)).toBeInTheDocument();

    // Past follow-up date blocked
    fireEvent.change(screen.getByLabelText('Follow-up date'), {
      target: { value: '2020-01-01' },
    });
    expect(screen.getByText('Follow-up date cannot be in the past')).toBeInTheDocument();

    // Status change saves immediately
    fireEvent.change(screen.getByLabelText('Status'), { target: { value: 'CONTACTED' } });
    await waitFor(() => {
      expect(updateSpy).toHaveBeenCalledWith('lead-1', { status: 'CONTACTED' });
    });

    // Add note with Ctrl+Enter
    const noteArea = screen.getByLabelText('Add note');
    fireEvent.change(noteArea, { target: { value: 'Called customer' } });
    fireEvent.keyDown(noteArea, { key: 'Enter', ctrlKey: true });

    await waitFor(() => {
      expect(noteSpy).toHaveBeenCalledWith('lead-1', { text: 'Called customer' });
    });
  });
});
