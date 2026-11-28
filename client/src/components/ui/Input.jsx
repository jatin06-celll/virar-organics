import { forwardRef } from 'react';
import { cn } from '../../utils/cn.js';

const fieldBase =
  'w-full rounded-lg border bg-white px-3 text-sm text-slate-900 placeholder:text-slate-400 transition-colors disabled:bg-slate-50 disabled:text-slate-500';

export const Input = forwardRef(function Input({ error, className, id, ...props }, ref) {
  const describedBy = props['aria-describedby'] ?? (error && id ? `${id}-error` : undefined);
  return (
    <input
      ref={ref}
      id={id}
      aria-invalid={error ? 'true' : undefined}
      aria-describedby={describedBy}
      className={cn(
        fieldBase,
        'min-h-[40px]',
        error ? 'border-red-400 focus:border-red-500' : 'border-borderWarm focus:border-primary-500',
        className
      )}
      {...props}
    />
  );
});
