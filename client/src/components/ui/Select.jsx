import { forwardRef } from 'react';
import { cn } from '../../utils/cn.js';

export const Select = forwardRef(function Select({ error, className, id, children, ...props }, ref) {
  const describedBy = props['aria-describedby'] ?? (error && id ? `${id}-error` : undefined);
  return (
    <select
      ref={ref}
      id={id}
      aria-invalid={error ? 'true' : undefined}
      aria-describedby={describedBy}
      className={cn(
        'w-full min-h-[40px] rounded-lg border bg-white px-3 text-sm text-slate-900 transition-colors disabled:bg-slate-50',
        error ? 'border-red-400 focus:border-red-500' : 'border-borderWarm focus:border-primary-500',
        className
      )}
      {...props}
    >
      {children}
    </select>
  );
});
