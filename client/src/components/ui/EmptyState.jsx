import { createElement } from 'react';
import { PackageOpen } from 'lucide-react';
import { Button } from './Button.jsx';

export function EmptyState({
  icon = PackageOpen,
  title,
  message,
  actionLabel,
  onAction,
}) {
  return (
    <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-borderWarm bg-white px-6 py-12 text-center">
      <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-primary-50 text-primary-600">
        {createElement(icon, { className: 'h-6 w-6' })}
      </div>
      {title && <h3 className="text-base font-semibold text-slate-900">{title}</h3>}
      {message && <p className="mt-1 max-w-md text-sm text-slate-600">{message}</p>}
      {actionLabel && onAction && (
        <Button className="mt-4" onClick={onAction}>
          {actionLabel}
        </Button>
      )}
    </div>
  );
}
