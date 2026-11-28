import { cn } from '../../utils/cn.js';

const ORDER_STATUS_STYLES = {
  PENDING: 'bg-amber-50 text-amber-800 border-amber-200',
  PAID: 'bg-blue-50 text-blue-800 border-blue-200',
  SHIPPED: 'bg-indigo-50 text-indigo-800 border-indigo-200',
  DELIVERED: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  CANCELLED: 'bg-red-50 text-red-800 border-red-200',
};

const LEAD_STATUS_STYLES = {
  NEW: 'bg-blue-50 text-blue-800 border-blue-200',
  CONTACTED: 'bg-amber-50 text-amber-800 border-amber-200',
  CONVERTED: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  LOST: 'bg-slate-100 text-slate-700 border-slate-200',
};

export function StatusBadge({ status, type = 'order', className }) {
  const palette = type === 'lead' ? LEAD_STATUS_STYLES : ORDER_STATUS_STYLES;
  const style = palette[status] || 'bg-slate-100 text-slate-700 border-slate-200';

  return (
    <span
      className={cn(
        'inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold tracking-wide',
        style,
        className
      )}
    >
      {status}
    </span>
  );
}
