import type { ReactNode } from 'react';
import {
  AlertCircle,
  Clock,
  ExternalLink,
  FileSearch,
  Info,
  RotateCcw,
} from 'lucide-react';
import { sanitizeUserErrorText } from '../../utils/userSafeError';
import { Button } from './Button';
import { Card } from './Card';
import { LoadingSkeleton } from './LoadingSkeleton';
import { Notice } from './Notice';

export type AsyncStateKind =
  | 'loading'
  | 'slow'
  | 'empty'
  | 'partial'
  | 'stale'
  | 'failed'
  | 'not-found'
  | 'not-covered';

export interface AsyncStateProps {
  kind: AsyncStateKind;
  subject?: string;
  title?: string;
  detail?: string;
  /** Loading skeleton props */
  variant?: 'card' | 'cards' | 'table' | 'rows' | 'list';
  rows?: number;
  /** Partial state counts */
  loadedRows?: number;
  totalRows?: number;
  sampleOrder?: string;
  /** Confirmed empty row count */
  checkedRows?: number;
  /** Stale state formatted date */
  asOfDate?: string;
  /** Not-covered available range & optional verified official external link */
  availableRange?: string;
  externalUrl?: string;
  externalLabel?: string;
  /** Retry callback — NEVER rendered on 'not-found' or when retryable is false */
  onRetry?: () => void;
  retryLabel?: string;
  retryable?: boolean;
  /** Optional secondary action or children (e.g., search box inside not-found) */
  action?: ReactNode;
  children?: ReactNode;
  compact?: boolean;
  className?: string;
}

export const SLOW_LOAD_MESSAGE =
  'Still loading — querying large federal source files. This can take up to 15 seconds on first load.';

/**
 * Single shared component rendering all eight CL-UX-1 UX-22 async states:
 * loading, slow (>4s), empty (confirmed), partial (sampled), stale (cached),
 * failed (server/network), not-found (invalid route/ID), and not-covered.
 */
export function AsyncState({
  kind,
  subject = 'records',
  title,
  detail,
  variant = 'card',
  rows = 3,
  loadedRows,
  totalRows,
  sampleOrder,
  checkedRows,
  asOfDate,
  availableRange,
  externalUrl,
  externalLabel,
  onRetry,
  retryLabel = 'Try again',
  retryable = true,
  action,
  children,
  compact = false,
  className = '',
}: AsyncStateProps) {
  if (kind === 'loading' || kind === 'slow') {
    const label = title ?? `Loading ${subject}…`;
    return (
      <div className={className}>
        <LoadingSkeleton label={label} variant={variant} rows={rows} />
        {kind === 'slow' && (
          <p role="status" className="mt-3 flex items-center gap-1.5 text-sm text-ink-muted">
            <Clock className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{detail ?? SLOW_LOAD_MESSAGE}</span>
          </p>
        )}
      </div>
    );
  }

  if (kind === 'failed') {
    const safeDetail = sanitizeUserErrorText(detail, subject);
    const showRetry = Boolean(onRetry && retryable);
    return (
      <Notice
        tone="err"
        role="alert"
        title={title ?? `Couldn’t load ${subject}`}
        className={`${compact ? '' : 'p-5 sm:p-6'} ${className}`.trim()}
        action={
          showRetry ? (
            <Button variant="secondary" onClick={onRetry}>
              <RotateCcw className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>{retryLabel}</span>
            </Button>
          ) : (
            action
          )
        }
      >
        <p className="text-sm leading-relaxed text-err-ink max-w-2xl">
          {safeDetail}
        </p>
        {children}
      </Notice>
    );
  }

  if (kind === 'stale') {
    const message =
      detail ??
      `Showing saved data${asOfDate ? ` from ${asOfDate}` : ''} because the live source could not be reached.`;
    return (
      <Notice
        tone="warn"
        title={title}
        className={className}
        action={
          onRetry ? (
            <Button variant="secondary" size="compact" onClick={onRetry}>
              <RotateCcw className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>{retryLabel === 'Try again' ? 'Try refreshing' : retryLabel}</span>
            </Button>
          ) : (
            action
          )
        }
      >
        <p className="text-sm leading-relaxed">{message}</p>
        {children}
      </Notice>
    );
  }

  if (kind === 'partial') {
    const countsText =
      typeof loadedRows === 'number' && typeof totalRows === 'number'
        ? `Showing matches from ${loadedRows.toLocaleString('en-US')} of ${totalRows.toLocaleString('en-US')} rows${sampleOrder ? ` (${sampleOrder})` : ''}. A missing match here does not confirm zero records exist.`
        : `Showing a partial sample of source rows. A missing match here does not confirm zero records exist.`;
    return (
      <Notice tone="warn" title={title} className={className} action={action}>
        <p className="text-sm leading-relaxed">{detail ?? countsText}</p>
        {children}
      </Notice>
    );
  }

  if (kind === 'not-covered') {
    const message =
      detail ??
      `Source records don’t cover ${subject}${availableRange ? ` (available: ${availableRange})` : ''}.`;
    return (
      <Notice
        tone="info"
        title={title}
        className={className}
        action={
          externalUrl ? (
            <a
              href={externalUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-11 sm:min-h-8 items-center gap-1.5 text-sm font-semibold text-link underline underline-offset-2"
            >
              <span>{externalLabel || 'View official source'}</span>
              <ExternalLink className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span className="sr-only"> (opens in new tab)</span>
            </a>
          ) : (
            action
          )
        }
      >
        <p className="flex items-start gap-2 text-sm leading-relaxed">
          <Info className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{message}</span>
        </p>
        {children}
      </Notice>
    );
  }

  if (kind === 'not-found') {
    return (
      <Card
        as="section"
        className={`max-w-2xl p-6 sm:p-8 ${className}`.trim()}
      >
        <div className="flex items-center gap-2.5 text-ink-secondary">
          <AlertCircle className="h-5 w-5 shrink-0" aria-hidden="true" />
          <span className="text-xs font-semibold">Not found</span>
        </div>
        {title && (
          <h1 className="mt-2 font-editorial font-normal text-2xl sm:text-3xl text-ink">
            {title}
          </h1>
        )}
        {detail && (
          <p className="mt-2 text-sm sm:text-base text-ink-secondary max-w-prose">
            {detail}
          </p>
        )}
        {children}
        {action && <div className="mt-6 flex flex-wrap gap-2.5">{action}</div>}
      </Card>
    );
  }

  // Confirmed empty state — only when source table was read in full
  const emptyCopy =
    detail ??
    (typeof checkedRows === 'number'
      ? `No ${subject} exist in the complete source table (${checkedRows.toLocaleString('en-US')} rows checked).`
      : `No ${subject} match this view.`);
  return (
    <Card as="section" className={`p-6 sm:p-8 text-center ${className}`.trim()}>
      <FileSearch className="mx-auto h-6 w-6 text-ink-muted" aria-hidden="true" />
      {title && (
        <h2 className="mt-3 font-editorial font-normal text-xl text-ink">
          {title}
        </h2>
      )}
      <p className="mx-auto mt-1.5 max-w-xl text-sm text-ink-secondary">
        {emptyCopy}
      </p>
      {action && (
        <div className="mt-4 flex flex-wrap justify-center gap-2">{action}</div>
      )}
      {children}
    </Card>
  );
}
