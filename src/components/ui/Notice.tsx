import type { ReactNode } from 'react';
import { AlertCircle, AlertTriangle, CheckCircle2, Info } from 'lucide-react';
import type { StatusTone } from './StatusBadge';

export interface NoticeProps {
  tone?: Exclude<StatusTone, 'neutral'>;
  title?: string;
  children: ReactNode;
  action?: ReactNode;
  role?: 'status' | 'alert' | 'note';
  className?: string;
}

const NOTICE_STYLES: Record<Exclude<StatusTone, 'neutral'>, string> = {
  ok: 'border-ok-line bg-ok-bg text-ok-ink',
  live: 'border-live-line bg-live-bg text-live-ink',
  closing: 'border-closing-line bg-closing-bg text-closing-ink',
  warn: 'border-warn-line bg-warn-bg text-warn-ink',
  err: 'border-err-line bg-err-bg text-err-ink',
  info: 'border-info-line bg-info-bg text-info-ink',
};

function NoticeIcon({ tone }: { tone: Exclude<StatusTone, 'neutral'> }) {
  if (tone === 'ok' || tone === 'live') return <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />;
  if (tone === 'warn' || tone === 'closing') return <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />;
  if (tone === 'err') return <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />;
  return <Info className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />;
}

export function Notice({
  tone = 'info',
  title,
  children,
  action,
  role,
  className = '',
}: NoticeProps) {
  const effectiveRole = role ?? (tone === 'err' ? 'alert' : 'status');
  return (
    <div
      role={effectiveRole}
      aria-live={effectiveRole === 'note' ? undefined : effectiveRole === 'alert' ? 'assertive' : 'polite'}
      className={`flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-md border px-4 py-3 font-sans text-sm ${NOTICE_STYLES[tone]} ${className}`.trim()}
    >
      <div className="flex items-start gap-2.5 min-w-0">
        <NoticeIcon tone={tone} />
        <div className="min-w-0 space-y-0.5">
          {title && <div className="font-semibold">{title}</div>}
          <div>{children}</div>
        </div>
      </div>
      {action && <div className="shrink-0">{action}</div>}
    </div>
  );
}
