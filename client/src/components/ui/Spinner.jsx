import { Loader2 } from 'lucide-react';
import { cn } from '../../utils/cn.js';

export function Spinner({ size = 'md', className }) {
  const sizes = {
    sm: 'h-4 w-4',
    md: 'h-5 w-5',
    lg: 'h-8 w-8',
  };

  return (
    <Loader2
      aria-hidden="true"
      className={cn('animate-spin text-primary-600', sizes[size], className)}
    />
  );
}
