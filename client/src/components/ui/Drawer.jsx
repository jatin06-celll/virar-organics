import { useRef } from 'react';
import { X } from 'lucide-react';
import { cn } from '../../utils/cn.js';
import { useFocusTrap } from '../../hooks/useFocusTrap.js';

export function Drawer({
  open,
  onClose,
  title,
  side = 'left',
  widthClass = 'w-full sm:w-72',
  children,
}) {
  const panelRef = useRef(null);
  useFocusTrap(open, panelRef, onClose);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex bg-slate-900/45"
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onClick={onClose}
    >
      <div
        ref={panelRef}
        tabIndex={-1}
        className={cn(
          'flex h-full w-full max-w-full flex-col bg-white shadow-xl focus:outline-none sm:max-w-[90vw]',
          widthClass,
          side === 'right' ? 'ml-auto' : 'mr-auto'
        )}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-borderWarm px-4 py-3">
          <span className="text-base font-semibold text-slate-900">{title}</span>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close drawer"
            className="inline-flex h-10 w-10 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto p-4">{children}</div>
      </div>
    </div>
  );
}
