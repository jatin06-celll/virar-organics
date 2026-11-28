import { cn } from '../../utils/cn.js';

export function Card({ className, children, ...props }) {
  return (
    <div
      className={cn(
        'rounded-xl border border-borderWarm bg-white shadow-card',
        className
      )}
      {...props}
    >
      {children}
    </div>
  );
}
