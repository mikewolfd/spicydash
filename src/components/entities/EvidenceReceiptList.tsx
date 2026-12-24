import { useState } from 'react';
import { ArrowUpRight, Check, ChevronDown, ChevronRight, Copy, FileText } from 'lucide-react';
import type { EvidenceReceipt } from '../../types/spicyEntities.ts';
import {
  formatEntityDateSpan,
  formatEntityEpisodeMeta,
  formatEntitySource,
  isSafeHttpsHref,
} from '../../utils/entities/format.ts';
import { countOf } from '../../utils/joinNames.ts';
import { parseEvidenceLocator } from '../../utils/entities/transport.ts';
import { StatusBadge } from '../ui/StatusBadge.tsx';

export { isSafeHttpsHref };

export interface EvidenceReceiptListProps {
  receipts?: readonly EvidenceReceipt[];
  locators?: readonly string[];
  basis?: 'primary' | 'derived';
  defaultOpen?: boolean;
  emptyLabel?: string;
  summaryLabel?: string;
  /** Finds the filings when the reader opens the list. */
  load?: () => Promise<readonly EvidenceReceipt[]>;
}

export function EvidenceReceiptList({
  receipts,
  locators,
  basis = 'primary',
  defaultOpen = false,
  emptyLabel = 'We could not find the filing in the data loaded here.',
  summaryLabel,
  load,
}: EvidenceReceiptListProps) {
  const [open, setOpen] = useState(defaultOpen);
  const [copiedLocator, setCopiedLocator] = useState<string | null>(null);

  const [loaded, setLoaded] = useState<readonly EvidenceReceipt[] | 'loading' | 'failed' | null>(null);

  async function toggle() {
    setOpen(!open);
    if (open || !load || Array.isArray(loaded) || loaded === 'loading') return;
    setLoaded('loading');
    try {
      setLoaded(await load());
    } catch {
      // Expected: the source can be out of reach. The list says so, and opening it again retries.
      setLoaded('failed');
    }
  }

  const known = loaded === null || typeof loaded === 'string' ? receipts : loaded;
  const rawItems: EvidenceReceipt[] =
    known && known.length > 0
      ? [...known]
      : (locators ?? [])
          .filter((loc) => typeof loc === 'string' && loc.trim().length > 0)
          .map((loc) => parseEvidenceLocator(loc));

  const seenLocators = new Set<string>();
  const items: EvidenceReceipt[] = [];
  for (const item of rawItems) {
    if (seenLocators.has(item.rawLocator)) continue;
    seenLocators.add(item.rawLocator);
    items.push(item);
  }

  const count = items.length;
  const label =
    summaryLabel ??
    (count > 0 ? countOf(count, 'filing') : load && !Array.isArray(loaded) ? 'See the filings' : 'No filings');
  const emptyText =
    loaded === 'loading' ? 'Finding the filings…' : loaded === 'failed' ? 'The filings did not load. Open this again to retry.' : emptyLabel;

  async function copyLocator(raw: string) {
    try {
      await navigator.clipboard.writeText(raw);
      setCopiedLocator(raw);
      window.setTimeout(() => {
        setCopiedLocator((prev) => (prev === raw ? null : prev));
      }, 1800);
    } catch {
      // Expected: Clipboard API may be unavailable in restricted contexts.
    }
  }

  return (
    <div className="mt-2.5 border-t border-line-subtle pt-2.5">
      <button
        type="button"
        className="inline-flex min-h-9 flex-wrap items-center gap-1.5 rounded-sm text-xs font-medium text-ink-secondary hover:text-link cursor-pointer"
        aria-expanded={open}
        onClick={() => void toggle()}
      >
        {open ? (
          <ChevronDown className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        ) : (
          <ChevronRight className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        )}
        <FileText className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        <span>{label}</span>
        <StatusBadge tone={basis === 'derived' ? 'info' : 'ok'} inControl>
          {basis === 'derived' ? 'Used in our calculation' : 'Official source'}
        </StatusBadge>
      </button>

      {open && (
        <div className="mt-2 rounded-md border border-line-subtle bg-subtle p-3">
          {count === 0 ? (
            <p className="text-xs text-ink-secondary" role="status">{emptyText}</p>
          ) : (
            <ul className="space-y-2">
              {items.map((item) => {
                const safeHref = isSafeHttpsHref(item.href) ? item.href : undefined;
                const hasMeta = Boolean(
                  item.assertedBy ||
                    item.datePrecision ||
                    item.dateBasis ||
                    item.endKind ||
                    item.observedAt ||
                    item.validFrom ||
                    item.validThrough
                );
                return (
                  <li
                    key={item.rawLocator}
                    className="flex items-start justify-between gap-2.5 rounded-md border border-line-subtle bg-card p-2.5 text-xs"
                  >
                    <div className="flex min-w-0 flex-1 flex-col gap-1 sm:flex-row sm:items-start sm:gap-2.5">
                      <StatusBadge tone="neutral" className="shrink-0 self-start">
                        {item.sourceTag}
                      </StatusBadge>
                      <div className="min-w-0 flex-1 space-y-1">
                        {safeHref ? (
                          <a
                            href={safeHref}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 font-medium text-link underline underline-offset-2 hover:text-accent-hover civic-id-wrap"
                          >
                            <span>{item.label}</span>
                            <ArrowUpRight className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                            <span className="sr-only"> (opens in new tab)</span>
                          </a>
                        ) : (
                          <span className="font-medium text-ink civic-id-wrap">{item.label}</span>
                        )}
                        <code className="block font-mono text-xs text-ink-muted civic-id-wrap">
                          {item.rawLocator}
                        </code>
                        {hasMeta && (
                          <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-ink-secondary">
                            {item.assertedBy && <span>Source: {formatEntitySource(item.assertedBy)}</span>}
                            {(item.validFrom || item.validThrough) && (
                              <span>
                                {formatEntityDateSpan(item.validFrom ?? null, item.validThrough ?? null, false, item.datePrecision)}
                              </span>
                            )}
                            {formatEntityEpisodeMeta(item).map((part) => (
                              <span key={part}>{part}</span>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>
                    <button
                      type="button"
                      className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-sm border border-line bg-paper text-ink-secondary hover:border-accent-line hover:text-link cursor-pointer"
                      aria-label={`Copy the reference ${item.rawLocator}`}
                      onClick={() => void copyLocator(item.rawLocator)}
                    >
                      {copiedLocator === item.rawLocator ? (
                        <Check className="h-3.5 w-3.5 text-ok-ink" aria-hidden="true" />
                      ) : (
                        <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                      )}
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
