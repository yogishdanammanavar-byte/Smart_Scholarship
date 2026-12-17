import type { DataViewState } from '../../types';

interface DataStateToolbarProps {
  state: DataViewState;
  onChange: (next: DataViewState) => void;
  label?: string;
}

const states: Array<{ value: DataViewState; label: string }> = [
  { value: 'ready', label: 'Populated' },
  { value: 'loading', label: 'Loading' },
  { value: 'empty', label: 'Empty' },
  { value: 'error', label: 'Error' },
];

export function DataStateToolbar({
  state,
  onChange,
  label = 'Preview UI State',
}: DataStateToolbarProps) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 px-4 py-2.5">
      <span className="text-xs font-medium text-slate-600">{label}</span>
      <div className="flex flex-wrap items-center gap-1 rounded-lg bg-slate-200/70 p-1">
        {states.map((item) => {
          const active = state === item.value;
          return (
            <button
              key={item.value}
              type="button"
              onClick={() => onChange(item.value)}
              className={`rounded-md px-3 py-1 text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                active
                  ? 'bg-white text-blue-700 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {item.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}
