import { Minus, Plus } from 'lucide-react';

export function QuantityStepper({ value, min = 1, max = 99, onChange, disabled = false }) {
  const canDec = !disabled && value > min;
  const canInc = !disabled && value < max;

  return (
    <div className="inline-flex items-center rounded-lg border border-borderWarm bg-white">
      <button
        type="button"
        aria-label="Decrease quantity"
        disabled={!canDec}
        onClick={() => onChange(Math.max(min, value - 1))}
        className="inline-flex h-10 w-10 items-center justify-center rounded-l-lg text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
      >
        <Minus className="h-4 w-4" />
      </button>
      <span
        aria-live="polite"
        className="min-w-[2.5rem] text-center text-sm font-medium text-slate-900 price-tabular"
      >
        {value}
      </span>
      <button
        type="button"
        aria-label="Increase quantity"
        disabled={!canInc}
        onClick={() => onChange(Math.min(max, value + 1))}
        className="inline-flex h-10 w-10 items-center justify-center rounded-r-lg text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
      >
        <Plus className="h-4 w-4" />
      </button>
    </div>
  );
}
