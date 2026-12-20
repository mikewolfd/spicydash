import { ArrowRight } from 'lucide-react';
import type { CoverageCardItem } from '../../../types/visualizations';
import { CivicLink } from '../../CivicLink';

export interface CoverageGridVisualProps {
  items: CoverageCardItem[];
  onOpenRecordId?: (recordId: string) => void;
}

const ACCENT_MAP: Record<NonNullable<CoverageCardItem['tone']>, string> = {
  forest: 'text-[#245c3a]',
  marigold: 'text-[#824e09]',
  teal: 'text-[#2f6f8f]',
  crimson: 'text-[#b84434]',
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
          <div
            key={item.id}
            className="rounded-lg border border-[#e5ebe2] bg-[#fcfcf7] p-4 flex flex-col justify-between gap-3"
          >
            <div>
              <div className="flex items-start justify-between gap-2">
                <h3 className="text-sm font-semibold text-[#1a211d]">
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
                    onClick={() => onOpenRecordId(item.targetRecordId!)}
                    className="inline-flex items-center gap-0.5 text-xs font-medium text-[#245c3a] hover:underline cursor-pointer shrink-0"
                  >
                    <span>Open</span>
                    <ArrowRight className="h-3 w-3" aria-hidden="true" />
                  </button>
                )}
              </div>
              <p className="mt-1 text-xs leading-relaxed text-[#4f6055]">
                {item.description}
              </p>
            </div>

            <div className="grid grid-cols-2 gap-3 border-t border-[#e5ebe2] pt-3">
              <div>
                <div className="text-xs text-muted">{item.primaryLabel}</div>
                <div
                  className={`mt-0.5 font-mono text-base font-semibold tabular-nums ${accent}`}
                >
                  {item.primaryMetric}
                </div>
              </div>
              <div>
                <div className="text-xs text-muted">{item.secondaryLabel}</div>
                <div className="mt-0.5 font-mono text-base font-semibold tabular-nums text-[#1a211d]">
                  {item.secondaryMetric}
                </div>
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}
