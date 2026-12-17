import { MoneyItem } from '../../types/civic';
import { formatUsdCompact } from '../../utils/formatters';
import { CivicLink } from '../CivicLink';

interface ProportionalBarBlockProps {
  title: string;
  note: string;
  items: MoneyItem[];
  barClass?: string;
}

export function ProportionalBarBlock({
  title,
  note,
  items,
  barClass = 'bg-[#245c3a]',
}: ProportionalBarBlockProps) {
  if (items.length === 0) return null;
  const useAmountScale = items.some((m) => m.hideSharePct);
  const maxShare = Math.max(...items.map((m) => m.sharePct), 1);
  const maxAmount = Math.max(...items.map((m) => Math.abs(m.amountUsd)), 1);

  return (
    <section className="rounded-xl border border-[#dfe5dc] bg-white p-5 sm:p-6">
      <div>
        <h2 className="font-editorial font-normal text-2xl text-[#1a211d]">
          {title}
        </h2>
        <p className="mt-1 text-xs sm:text-sm text-[#4f6055]">{note}</p>
      </div>

      <div className="mt-5 space-y-4">
        {items.map((item) => {
          const widthPct = useAmountScale
            ? Math.max(3, Math.round((Math.abs(item.amountUsd) / maxAmount) * 100))
            : Math.max(6, Math.round((item.sharePct / maxShare) * 100));
          return (
            <div key={item.label}>
              <div className="flex flex-wrap items-baseline justify-between gap-2 text-sm">
                <CivicLink
                  text={item.label}
                  destination={item.destination}
                  className="font-medium"
                  fallbackClassName="font-medium text-[#1a211d]"
                />
                <div className="flex items-baseline gap-2 font-mono tabular-nums">
                  <span className="font-semibold text-[#1a211d]">
                    {item.valueLabel ?? formatUsdCompact(item.amountUsd)}
                  </span>
                  {item.shareLabel ? (
                    <span className="text-xs text-[#6c7d72]">
                      ({item.shareLabel})
                    </span>
                  ) : !item.hideSharePct ? (
                    <span className="text-xs text-[#6c7d72]">
                      ({item.sharePct}%)
                    </span>
                  ) : null}
                </div>
              </div>
              <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-[#edf1eb]">
                <div
                  className={`h-full rounded-full ${barClass}`}
                  style={{ width: `${widthPct}%` }}
                />
              </div>
              <div className="mt-1 text-xs text-[#6c7d72]">
                {item.sourceLabel}
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
