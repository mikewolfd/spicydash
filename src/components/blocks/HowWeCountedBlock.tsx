import { findSourceGuideForTable, findSourceGuidesForDashboard } from '../../data/sourceRegistry';
import { Card } from '../ui/Card';
import { SectionHeader } from '../ui/SectionHeader';
import { GlossaryText } from '../ui/TermDef';

/** More sources than this make a list that nobody reads; the rest have their own pages. */
const MAX_SOURCES = 3;

/** What one record is and what is missing, for the main sources behind a page. */
export function HowWeCountedBlock({
  dashboardSlug,
  tableNames,
}: {
  dashboardSlug: string;
  tableNames: (string | undefined)[];
}) {
  const guides = [
    ...new Set([
      ...findSourceGuidesForDashboard(dashboardSlug),
      ...tableNames.flatMap((name) => (name && findSourceGuideForTable(name)) || []),
    ]),
  ];
  if (guides.length === 0) return null;
  const others = guides.length - MAX_SOURCES;
  return (
    <Card>
      <SectionHeader title="How we counted this" subtitle="What one record is in each source, and what is missing." />
      <dl className="mt-4 max-w-prose space-y-4 text-sm leading-relaxed">
        {guides.slice(0, MAX_SOURCES).map((guide) => (
          <div key={guide.id}>
            <dt className="font-semibold">
              <a href={`#/source/${guide.id}`} className="inline-flex min-h-11 sm:min-h-6 items-center text-link hover:underline underline-offset-2">
                {guide.name}
              </a>
            </dt>
            <dd className="mt-1 text-ink-secondary">
              <GlossaryText text={`One record is one ${guide.records.singular}. ${guide.knownLimits.join(' ')}`} />
            </dd>
          </div>
        ))}
      </dl>
      {others > 0 && (
        <p className="mt-4 text-sm">
          <a href="#/sources" className="inline-flex min-h-11 sm:min-h-6 items-center font-semibold text-link hover:underline underline-offset-2">
            See the limits of the other {others === 1 ? 'source' : `${others} sources`} used here
          </a>
        </p>
      )}
    </Card>
  );
}
