import { ArrowRight } from 'lucide-react';
import type { CoverageCardItem } from '../../../types/visualizations';
import { CivicLink } from '../../CivicLink';
import { CardWell } from '../../ui/Card';

export interface CoverageGridVisualProps {
  items: CoverageCardItem[];
  onOpenRecordId?: (recordId: string) => void;
}

const ACCENT_MAP: Record<NonNullable<CoverageCardItem['tone']>, string> = {
  forest: 'text-link',
  marigold: 'text-warn-ink',
  teal: 'text-info-ink',
  crimson: 'text-err-ink',
};

export function CoverageGridVisual({
  items,
  onOpenRecordId,
}: CoverageGridVisualProps) {
  return (
    <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 gap-3.5">
      {items.map((item) => {
        const accent = ACCENT_MAP[item.tone ?? 'forest'];
        return (
          <CardWell
            key={item.id}
            className="flex flex-col justify-between gap-3"
          >
            <div>
              <div className="flex items-start justify-between gap-2">
                <h3 className="text-sm font-semibold text-ink">
                  <CivicLink
                    text={item.title}
                    destination={item.destination}
                    targetRecordId={item.targetRecordId}
                    className="font-semibold"
                  />
                </h3>
                {item.targetRecordId && onOpenRecordId && (
                  <button
                    type="button"
                    aria-label={`Open ${item.title}`}
                    onClick={() => onOpenRecordId(item.targetRecordId!)}
                    className="inline-flex min-h-11 sm:min-h-6 items-center gap-1 text-xs font-medium text-link hover:underline cursor-pointer shrink-0"
                  >
                    <span>Open</span>
                    <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                )}
              </div>
              <p className="mt-1 text-xs leading-relaxed text-ink-secondary">
                {item.description}
              </p>
            </div>

            <div className="grid grid-cols-2 gap-3 border-t border-line-subtle pt-3">
              <div>
                <div className="text-xs text-ink-muted">{item.primaryLabel}</div>
                <div
                  className={`mt-0.5 font-mono text-base font-semibold tabular-nums ${accent}`}
                >
                  {item.primaryMetric}
                </div>
              </div>
              <div>
                <div className="text-xs text-ink-muted">{item.secondaryLabel}</div>
                <div className="mt-0.5 font-mono text-base font-semibold tabular-nums text-ink">
                  {item.secondaryMetric}
                </div>
              </div>
            </div>
          </CardWell>
        );
      })}
    </div>
  );
}
