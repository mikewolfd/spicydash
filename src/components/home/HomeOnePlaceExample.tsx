import { buildDestinationHref } from '../../utils/destinationModel';
import { Card } from '../ui/Card';

const COMPANY = 'Eli Lilly';
const COMPANY_HREF = buildDestinationHref({
  kind: 'archetype',
  archetype: 'corporate-family',
  key: 'cik:0000059478',
});

/**
 * Stat-first editorial scan modules verified against Eli Lilly's record page on Dec 26, 2026.
 * Fixed past dates keep these facts stable across catalog refreshes.
 */
const FINDINGS: readonly { stat: string; detail: string; source: string }[] = [
  { stat: '$10.6M', detail: 'reported lobbying in 2025', source: 'Senate LDA' },
  { stat: 'May 2023', detail: 'CEO testified before Congress', source: 'Hearing records' },
  { stat: 'Jan 2024', detail: 'White House OIRA meeting on drug pricing rule', source: 'OIRA meeting log' },
  { stat: 'Since 1979', detail: 'active corporate PAC', source: 'FEC filings' },
];

/** One question answered from four official sources, to show what having them in one place is for. */
export function HomeOnePlaceExample() {
  return (
    <section aria-labelledby="one-place-heading" className="mt-8">
      <Card>
        <p className="text-sm text-ink-secondary">For example</p>
        <h2 id="one-place-heading" className="mt-1 font-editorial font-normal text-xl sm:text-2xl text-ink text-balance">
          How does {COMPANY} make its case in Washington?
        </h2>
        <p className="mt-1 text-sm leading-relaxed text-ink-secondary">
          Four official records, connected on one page:
        </p>
        <dl className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4 lg:gap-6">
          {FINDINGS.map(({ stat, detail, source }) => (
            <div key={source} className="border-t border-line pt-3">
              <dt className="text-xs font-medium text-ink-muted">{source}</dt>
              <dd className="mt-1">
                <span className="num-tabular block text-xl font-semibold text-ink">{stat}</span>
                <span className="mt-0.5 block text-sm leading-snug text-ink-secondary">{detail}</span>
              </dd>
            </div>
          ))}
        </dl>
        <a
          href={COMPANY_HREF}
          className="mt-4 inline-flex min-h-11 items-center text-sm font-semibold text-link underline-offset-2 hover:underline sm:min-h-8"
        >
          See all of it on {COMPANY}’s page
        </a>
      </Card>
    </section>
  );
}
