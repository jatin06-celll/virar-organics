import { cn } from '../../utils/cn.js';

export function Table({ className, children }) {
  return (
    <div className={cn('w-full overflow-x-auto rounded-xl border border-borderWarm bg-white shadow-card', className)}>
      <table className="w-full min-w-[600px] border-collapse text-left text-sm">
        {children}
      </table>
    </div>
  );
}
