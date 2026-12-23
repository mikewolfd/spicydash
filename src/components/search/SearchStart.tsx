import { SEARCH_START_GROUPS } from '../../data/searchStartRecords';
import { getArchetypeVisual } from '../../utils/dataTypeVisuals';
import { buildDestinationHref } from '../../utils/destinationModel';
import { Card } from '../ui/Card';

/** The search page before anything is typed: what can be looked up, with records to try. */
export function SearchStart({ dashboardCount }: { dashboardCount: number }) {
  return (
    <section aria-labelledby="search-start-heading" className="mb-8">
      <h2 id="search-start-heading" className="font-editorial font-normal text-xl text-ink">
        What you can look up
      </h2>
      <div className="mt-3 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {SEARCH_START_GROUPS.map((group) => {
          const GroupIcon = getArchetypeVisual(group.records[0].archetype).Icon;
          return (
            <Card key={group.title}>
              <h3 className="flex items-center gap-2 text-base font-semibold text-ink">
                <GroupIcon className="h-4 w-4 shrink-0 text-ink-secondary" aria-hidden="true" />
                <span>{group.title}</span>
              </h3>
              <p className="mt-1 text-sm leading-relaxed text-ink-secondary">{group.hint}</p>
              <ul className="mt-3 border-t border-line-subtle pt-2">
                {group.records.map((record) => (
                  <li key={record.key}>
                    <a
                      href={buildDestinationHref({ kind: 'archetype', ...record })}
                      className="inline-flex min-h-11 sm:min-h-8 items-center text-sm font-medium text-link underline-offset-2 hover:underline"
                    >
                      {record.label}
                    </a>
                  </li>
                ))}
              </ul>
            </Card>
          );
        })}
      </div>
      <p className="mt-6 flex flex-wrap items-center gap-x-5 text-sm">
        <a
          href="#/dashboards"
          className="inline-flex min-h-11 sm:min-h-8 items-center font-semibold text-link underline-offset-2 hover:underline"
        >
          Browse all {dashboardCount} dashboards →
        </a>
        <a
          href="#/topics"
          className="inline-flex min-h-11 sm:min-h-8 items-center font-semibold text-link underline-offset-2 hover:underline"
        >
          Browse policy topics →
        </a>
      </p>
    </section>
  );
}
