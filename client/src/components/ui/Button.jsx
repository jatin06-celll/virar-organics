import { forwardRef } from 'react';
import { Spinner } from './Spinner.jsx';
import { cn } from '../../utils/cn.js';

const VARIANTS = {
  primary: 'bg-primary-600 text-white hover:bg-primary-700 shadow-sm',
  secondary: 'bg-white text-slate-800 border border-borderWarm hover:bg-slate-50',
  ghost: 'bg-transparent text-slate-700 hover:bg-slate-100',
  danger: 'bg-red-600 text-white hover:bg-red-700 shadow-sm',
};

const SIZES = {
  sm: 'min-h-[40px] px-3 text-sm',
  md: 'min-h-[40px] px-4 text-sm',
  lg: 'min-h-[44px] px-5 text-base',
};

export const Button = forwardRef(function Button(
  {
    variant = 'primary',
    size = 'md',
    loading = false,
    disabled = false,
    type = 'button',
    className,
    children,
    ...props
  },
  ref
) {
  const isDisabled = disabled || loading;

  return (
    <button
      ref={ref}
      type={type}
      disabled={isDisabled}
      className={cn(
        'inline-flex items-center justify-center gap-2 rounded-lg font-medium transition-colors',
        'disabled:cursor-not-allowed disabled:opacity-55',
        VARIANTS[variant],
        SIZES[size],
        className
      )}
      {...props}
    >
      {loading && (
        <Spinner
          size="sm"
          className={variant === 'primary' || variant === 'danger' ? 'text-white' : undefined}
        />
      )}
      {children}
    </button>
  );
});
