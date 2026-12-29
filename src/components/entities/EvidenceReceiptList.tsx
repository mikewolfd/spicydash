import type { ReactNode } from 'react';
import { ArrowUpRight, ChevronDown, ChevronRight, FileText } from 'lucide-react';
import type { EvidenceReceipt } from '../../types/spicyEntities.ts';
import {
  formatEntityDateSpan,
  formatEntityEpisodeMeta,
  formatEntitySource,
  isSafeHttpsHref,
} from '../../utils/entities/format.ts';
import { countOf } from '../../utils/joinNames.ts';
import { parseEvidenceLocator } from '../../utils/entities/transport.ts';
import { CopyButton } from '../ui/CopyButton.tsx';
import { MetaLine } from './MetaLine.tsx';
import { useLoadOnOpen } from './useLoadOnOpen.ts';

export { isSafeHttpsHref };

export interface EvidenceReceiptListProps {
  receipts?: readonly EvidenceReceipt[];
  locators?: readonly string[];
  basis?: 'primary' | 'derived';
  defaultOpen?: boolean;
  emptyLabel?: string;
  summaryLabel?: string;
  /** Stands on the same line as the button. */
  heading?: ReactNode;
  /** Whose filings these are, read out after the button text. */
  about?: string;
  /** Between that line and the opened list. */
  children?: ReactNode;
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
  heading,
  about,
  children,
  load,
}: EvidenceReceiptListProps) {
  const { open, loaded, status, toggle } = useLoadOnOpen(load, null, defaultOpen);

  const known = loaded ?? receipts;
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
    (count > 0 ? countOf(count, 'filing') : load && loaded === null ? 'See the filings' : 'No filings');
  const emptyText =
    status === 'loading' ? 'Finding the filings…' : status === 'failed' ? 'The filings did not load. Open this again to retry.' : emptyLabel;

  const toggleButton = (
    <button
      type="button"
      className="inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-sm text-xs font-semibold text-ink-secondary hover:text-link sm:min-h-8 cursor-pointer"
      aria-expanded={open}
      onClick={() => void toggle()}
    >
      <FileText className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      <span>
        {label}
        {about && <span className="sr-only"> about {about}</span>}
      </span>
      {open ? (
        <ChevronDown className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      ) : (
        <ChevronRight className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      )}
    </button>
  );

  return (
    <div>
      {heading ? (
        <div className="flex items-start justify-between gap-3">
          {heading}
          {toggleButton}
        </div>
      ) : (
        toggleButton
      )}
      {children}

      {open && (
        <div className="mt-2 rounded-md bg-subtle px-3 py-1">
          {basis === 'derived' && count > 0 && (
            <p className="pt-2 text-xs font-semibold text-ink-secondary">Used in our calculation</p>
          )}
          {count === 0 ? (
            <p className="py-2 text-xs text-ink-secondary" role="status">{emptyText}</p>
          ) : (
            <ul className="divide-y divide-line-subtle">
              {items.map((item) => (
                <ReceiptRow key={item.rawLocator} item={item} />
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}

function ReceiptRow({ item }: { item: EvidenceReceipt }) {
  const safeHref = isSafeHttpsHref(item.href) ? item.href : undefined;
  const facts = [
    item.sourceTag,
    item.assertedBy && formatEntitySource(item.assertedBy),
    (item.validFrom || item.validThrough) &&
      formatEntityDateSpan(item.validFrom ?? null, item.validThrough ?? null, false, item.datePrecision, item.assertedBy),
    ...formatEntityEpisodeMeta(item),
  ];
  return (
    <li className="flex items-start justify-between gap-3 py-2 text-xs">
      <div className="min-w-0 space-y-1">
        {safeHref ? (
          <a
            href={safeHref}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex min-h-11 sm:min-h-6 items-center gap-1 font-medium text-link underline underline-offset-2 hover:text-accent-hover civic-id-wrap"
          >
            <span>{item.label}</span>
            <ArrowUpRight className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span className="sr-only"> (opens in new tab)</span>
          </a>
        ) : (
          <span className="font-medium text-ink civic-id-wrap">{item.label}</span>
        )}
        <MetaLine parts={facts} />
      </div>
      <CopyButton
        size="compact"
        text={item.rawLocator}
        label="Copy reference"
        ariaLabel={`Copy the reference of ${item.label}`}
      />
    </li>
  );
}
