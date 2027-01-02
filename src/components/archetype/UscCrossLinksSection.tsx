import { useEffect, useState } from 'react';
import { usCodeCitationOf, usCodeSectionHeading } from '../../data/usCodeCitations';
import { ddkSearchEngine } from '../../utils/ddkSearchEngine';
import { buildAppRouteHash } from '../../utils/destinationModel';
import {
  filterUscCrossLinks,
  type UscCrossLinkItem,
  type UscCrossLinksResult,
} from '../../utils/uscCrossLinks';
import { Card } from '../ui/Card';

function CrossLinkGroup({
  heading,
  items,
}: {
  heading: string;
  items: readonly UscCrossLinkItem[];
}) {
  if (items.length === 0) return null;
  return (
    <div className="mt-4 first:mt-3">
      <h3 className="text-sm font-semibold text-ink">{heading}</h3>
      <ul className="mt-2 divide-y divide-line-subtle border-y border-line-subtle">
        {items.map((item) => (
          <li key={`${item.kind}:${item.key}`}>
            <a
              href={item.href}
              className="flex min-h-11 flex-col justify-center gap-0.5 py-2.5 text-sm hover:bg-subtle px-1"
            >
              <span className="font-medium text-link underline-offset-2 hover:underline">
                {item.title}
              </span>
              {item.subtitle && (
                <span className="text-xs text-ink-secondary">{item.subtitle}</span>
              )}
            </a>
          </li>
        ))}
      </ul>
    </div>
  );
}

/**
 * Surfaces matching CRS reports, bills, and CFR parts found via the site's federated search index
 * for a U.S. Code section. Hides cleanly when no verified exact-section matches exist.
 */
export function UscCrossLinksSection({ uscKey }: { uscKey: string }) {
  const [result, setResult] = useState<UscCrossLinksResult | null>(null);
  const query = usCodeCitationOf(uscKey);
  const label = usCodeSectionHeading(uscKey);

  useEffect(() => {
    const controller = new AbortController();
    let active = true;
    setResult(null);
    ddkSearchEngine
      .search(query, { exact: false, signal: controller.signal })
      .then((res) => {
        if (!active) return;
        setResult(filterUscCrossLinks(uscKey, res.matches));
      })
      .catch((err: unknown) => {
        if (!active || (err instanceof Error && err.name === 'AbortError')) return;
        // Optional cross-link panel degrades silently when federated search is unavailable.
        setResult(null);
      });
    return () => {
      active = false;
      controller.abort();
    };
  }, [uscKey, query]);

  if (!result) return null;
  const total = result.crsReports.length + result.bills.length + result.cfrParts.length;
  if (total === 0) return null;

  return (
    <Card id="usc-related-records" className="scroll-mt-24">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-baseline sm:justify-between">
        <h2 className="font-editorial text-xl font-semibold text-ink">
          Related CRS reports, bills &amp; regulations
        </h2>
        <a
          href={buildAppRouteHash({ kind: 'results', query })}
          className="inline-flex min-h-11 sm:min-h-6 items-center text-sm font-medium text-link underline-offset-2 hover:underline"
        >
          Search all mentions of {label}
        </a>
      </div>
      <p className="mt-1 text-sm text-ink-secondary">
        Matched by exact section citation ({query}) across indexed reports, legislation, and federal rules.
      </p>
      <CrossLinkGroup heading="CRS reports" items={result.crsReports} />
      <CrossLinkGroup heading="Bills mentioning this section" items={result.bills} />
      <CrossLinkGroup heading="Related CFR parts" items={result.cfrParts} />
    </Card>
  );
}
