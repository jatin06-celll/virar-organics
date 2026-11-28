import { forwardRef } from 'react';
import { cn } from '../../utils/cn.js';

export const Textarea = forwardRef(function Textarea(
  { error, rows = 3, className, id, ...props },
  ref
) {
  const describedBy = props['aria-describedby'] ?? (error && id ? `${id}-error` : undefined);
  return (
    <textarea
      ref={ref}
      id={id}
      rows={rows}
      aria-invalid={error ? 'true' : undefined}
      aria-describedby={describedBy}
      className={cn(
        'w-full rounded-lg border bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 transition-colors disabled:bg-slate-50',
        error ? 'border-red-400 focus:border-red-500' : 'border-borderWarm focus:border-primary-500',
        className
      )}
      {...props}
    />
  );
});
