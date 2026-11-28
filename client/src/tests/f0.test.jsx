import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { formatDate, formatDateTime, formatPaise } from '../utils/format.js';
import { cn } from '../utils/cn.js';
import { Button, QuantityStepper, StatusBadge } from '../components/ui/index.js';
import { HomePage } from '../pages/HomePage.jsx';

describe('PART F0 - Helpers & Design System', () => {
  it('formatPaise formats integer paise in en-IN INR', () => {
    expect(formatPaise(125000)).toBe('₹1,250.00');
    expect(formatPaise(12050)).toBe('₹120.50');
    expect(formatPaise(0)).toBe('₹0.00');
  });

  it('formatDate and formatDateTime render dates in IST (Asia/Kolkata)', () => {
    // 2026-11-28T18:35:00Z is 2026-11-29 00:05 IST
    expect(formatDate('2026-11-28T18:35:00.000Z')).toMatch(/29\s+Nov\s+2026/);
    expect(formatDate('2026-11-28')).toMatch(/28\s+Nov\s+2026/);
    expect(formatDateTime('2026-11-28T18:35:00.000Z')).toMatch(/29\s+Nov\s+2026/);
  });

  it('cn joins truthy class names', () => {
    expect(cn('a', false, null, 'b', ['c'])).toBe('a b c');
  });

  it('Button disables when loading and applies variant classes', () => {
    render(<Button loading>Save</Button>);
    const btn = screen.getByRole('button', { name: /save/i });
    expect(btn).toBeDisabled();
    expect(btn.className).toContain('min-h-[40px]');
  });

  it('QuantityStepper respects min/max bounds and calls onChange', () => {
    const onChange = vi.fn();
    render(<QuantityStepper value={2} min={1} max={5} onChange={onChange} />);
    fireEvent.click(screen.getByRole('button', { name: /increase/i }));
    expect(onChange).toHaveBeenCalledWith(3);
    fireEvent.click(screen.getByRole('button', { name: /decrease/i }));
    expect(onChange).toHaveBeenCalledWith(1);
  });

  it('StatusBadge renders order and lead statuses', () => {
    render(
      <div>
        <StatusBadge status="PENDING" type="order" />
        <StatusBadge status="CONVERTED" type="lead" />
      </div>
    );
    expect(screen.getByText('PENDING')).toBeInTheDocument();
    expect(screen.getByText('CONVERTED')).toBeInTheDocument();
  });

  it('HomePage renders brand heading', () => {
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter>
          <HomePage />
        </MemoryRouter>
      </QueryClientProvider>
    );
    expect(screen.getByRole('heading', { name: /pure organic staples from virar farms/i })).toBeInTheDocument();
  });
});
