import { AlertCircle, CheckCircle2, Clock, Info } from 'lucide-react';

type StatusTone = 'success' | 'warning' | 'danger' | 'info';

interface StatusTextProps {
  tone: StatusTone;
  label: string;
}

const toneStyles: Record<StatusTone, string> = {
  success: 'text-emerald-700',
  warning: 'text-amber-700',
  danger: 'text-red-700',
  info: 'text-blue-700',
};

export function StatusText({ tone, label }: StatusTextProps) {
  const Icon =
    tone === 'success'
      ? CheckCircle2
      : tone === 'warning'
        ? Clock
        : tone === 'danger'
          ? AlertCircle
          : Info;

  return (
    <span className={`inline-flex items-center gap-1.5 text-xs font-semibold whitespace-nowrap ${toneStyles[tone]}`}>
      <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      <span>{label}</span>
    </span>
  );
}
