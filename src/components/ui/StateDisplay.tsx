import { AlertTriangle, FileSearch, Info, RefreshCw } from 'lucide-react';
import { Button } from './Button';

export function LoadingRows({ rows = 3 }: { rows?: number }) {
  return (
    <div className="space-y-3" role="status" aria-label="Loading preview items">
      {Array.from({ length: rows }).map((_, index) => (
        <div
          key={index}
          className="rounded-xl border border-slate-200 bg-white p-5 animate-pulse"
        >
          <div className="flex items-center justify-between gap-4">
            <div className="h-4 w-1/3 rounded bg-slate-200" />
            <div className="h-4 w-24 rounded bg-slate-100" />
          </div>
          <div className="mt-3 h-3 w-4/5 rounded bg-slate-100" />
          <div className="mt-2 h-3 w-2/3 rounded bg-slate-100" />
        </div>
      ))}
    </div>
  );
}

interface EmptyStateProps {
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
}

export function EmptyState({
  title,
  description,
  actionLabel,
  onAction,
}: EmptyStateProps) {
  return (
    <div className="rounded-xl border border-slate-200 bg-slate-50/70 px-6 py-12 text-center">
      <div className="mx-auto mb-3 flex h-11 w-11 items-center justify-center rounded-lg border border-slate-200 bg-white text-blue-700">
        <FileSearch className="h-5 w-5" aria-hidden="true" />
      </div>
      <h3 className="font-display text-base font-semibold text-slate-900">{title}</h3>
      <p className="mx-auto mt-1.5 max-w-md text-sm text-slate-600">{description}</p>
      {actionLabel && onAction && (
        <div className="mt-5">
          <Button variant="secondary" size="sm" onClick={onAction}>
            {actionLabel}
          </Button>
        </div>
      )}
    </div>
  );
}

interface ErrorStateProps {
  title?: string;
  description: string;
  onRetry?: () => void;
}

export function ErrorState({
  title = 'Unable to load preview records',
  description,
  onRetry,
}: ErrorStateProps) {
  return (
    <div
      role="alert"
      className="rounded-xl border border-red-200 bg-red-50/60 px-6 py-10 text-center"
    >
      <div className="mx-auto mb-3 flex h-11 w-11 items-center justify-center rounded-lg border border-red-200 bg-white text-red-600">
        <AlertTriangle className="h-5 w-5" aria-hidden="true" />
      </div>
      <h3 className="font-display text-base font-semibold text-slate-900">{title}</h3>
      <p className="mx-auto mt-1.5 max-w-md text-sm text-slate-700">{description}</p>
      {onRetry && (
        <div className="mt-5">
          <Button variant="secondary" size="sm" onClick={onRetry}>
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            Retry View
          </Button>
        </div>
      )}
    </div>
  );
}

interface PhaseNoticeProps {
  title: string;
  body: string;
  tone?: 'info' | 'warning';
}

export function PhaseNotice({ title, body, tone = 'info' }: PhaseNoticeProps) {
  const styles =
    tone === 'warning'
      ? 'border-amber-200 bg-amber-50/70 text-amber-950'
      : 'border-blue-200 bg-blue-50/70 text-slate-900';

  const iconColor = tone === 'warning' ? 'text-amber-700' : 'text-blue-700';

  return (
    <div className={`rounded-xl border p-4 ${styles}`} role="status">
      <div className="flex items-start gap-3">
        <Info className={`mt-0.5 h-5 w-5 shrink-0 ${iconColor}`} aria-hidden="true" />
        <div className="space-y-1 text-sm">
          <p className="font-semibold">{title}</p>
          <p className="text-slate-700 leading-relaxed">{body}</p>
        </div>
      </div>
    </div>
  );
}
