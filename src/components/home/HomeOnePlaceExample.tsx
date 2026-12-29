import { buildDestinationHref } from '../../utils/destinationModel';
import { Card } from '../ui/Card';
import { GlossaryText } from '../ui/TermDef';

const COMPANY = 'Eli Lilly';
const COMPANY_HREF = buildDestinationHref({
  kind: 'archetype',
  archetype: 'corporate-family',
  key: 'cik:0000059478',
});

/**
 * Each fact is about a past date, so it doesn't go out of date, and each is on the company's page.
 * Checked against that page on Dec 26, 2026. Compare them again before changing one.
 */
const FINDINGS: readonly { source: string; finding: string }[] = [
  { source: 'Senate lobbying reports', finding: 'It reported spending $10.6 million on lobbying in 2025.' },
  { source: 'Congressional hearing records', finding: 'Its chief executive testified in May 2023.' },
  { source: 'White House meeting log', finding: 'It asked for a meeting about a drug pricing rule. The meeting was held in January 2024.' },
  { source: 'Election commission filings', finding: 'It has had a political action committee since 1979.' },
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
          The answer is spread over four official sources. We’ve brought them together
          below.
        </p>
        <dl className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4 lg:gap-6">
          {FINDINGS.map(({ source, finding }) => (
            <div key={source} className="border-t border-line pt-3">
              <dt className="text-sm text-ink-secondary">{source}</dt>
              <dd className="mt-1 text-base leading-snug text-ink">
                <GlossaryText text={finding} />
              </dd>
            </div>
          ))}
        </dl>
        <p className="mt-4 text-base leading-relaxed text-ink">
          That’s one company reaching Congress, the White House and political campaigns.
        </p>
        <a
          href={COMPANY_HREF}
          className="mt-1 inline-flex min-h-11 items-center text-sm font-semibold text-link underline-offset-2 hover:underline sm:min-h-8"
        >
          See all of it on {COMPANY}’s page
        </a>
      </Card>
    </section>
  );
}
