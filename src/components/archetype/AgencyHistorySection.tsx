import type { AgencyHistory, HistoryAgency } from '../../types/agencyHistory';
import { AGENCY_CHANGES_NOTE, describeAgencyChange, isRecentChange, RECENT_CHANGE_NOTE } from '../../utils/agencyChanges';
import { EVIDENCE_LABELS } from '../../utils/nameLookup';
import { formatRecordDate } from '../../utils/recordDates';
import { ActionDestination } from '../ActionDestination';
import { Card } from '../ui/Card';
import { ExternalLink } from '../ui/ExternalLink';
import { SourceLine } from '../ui/SourceLine';

function PeriodAgency({ agency, isThisPage }: { agency: HistoryAgency; isThisPage: boolean }) {
  return (
    <li className={`rounded-md border p-3 ${isThisPage ? 'border-accent-line bg-tint' : 'border-line bg-card'}`}>
      {agency.shortName && <p className="text-base font-semibold text-ink">{agency.shortName}</p>}
      {agency.key && !isThisPage ? (
        <ActionDestination
          destination={{ kind: 'archetype', archetype: 'federal-agency', key: agency.key }}
          text={agency.name}
          className="text-sm"
        />
      ) : (
        <p className="text-sm text-ink-secondary">{agency.name}</p>
      )}
      {isThisPage && <p className="mt-1 text-xs font-semibold text-link">This page</p>}
    </li>
  );
}

/** Who did this agency's work over time, and the record behind each change. */
export function AgencyHistorySection({ history, agencyKey }: { history: AgencyHistory; agencyKey: string }) {
  const names = new Set(history.periods.flatMap(({ agencies }) => agencies.map(({ name }) => name)));
  return (
    <Card as="section" id="agency-history" className="scroll-mt-24">
      <h2 className="font-editorial font-normal text-xl sm:text-2xl text-ink">How this work moved between agencies</h2>
      <p className="mt-2 max-w-prose text-base text-ink-secondary">
        {`It has been done under ${names.size} agency names. Records filed under one name do not show up under the others, so check each.`}
      </p>
      {history.changes.some(({ date }) => isRecentChange(date)) && (
        <p className="mt-2 max-w-prose text-base text-ink-secondary">{RECENT_CHANGE_NOTE}</p>
      )}
      <ol className="mt-4 flex flex-col gap-4 lg:flex-row lg:flex-wrap">
        {history.periods.map(({ since, agencies }) => (
          <li key={since ?? 'first'} className="min-w-0 lg:flex-1 lg:basis-48">
            <h3 className="border-b border-line pb-1 text-sm font-semibold text-ink-muted">
              {since ? `From ${formatRecordDate(since)}` : `Before ${formatRecordDate(history.changes[0].date)}`}
            </h3>
            <ul className="mt-2 space-y-2">
              {agencies.map((agency) => (
                <PeriodAgency key={agency.key ?? agency.name} agency={agency} isThisPage={agency.key === agencyKey} />
              ))}
            </ul>
          </li>
        ))}
      </ol>
      <h3 className="mt-6 text-base font-semibold text-ink">What changed</h3>
      <ol className="mt-2 divide-y divide-line-subtle border-y border-line-subtle">
        {history.changes.map(({ date, from, to, record }) => (
          <li key={`${date}|${from.join('|')}`} className="grid gap-x-6 gap-y-0.5 py-2.5 sm:grid-cols-4">
            <time dateTime={date} className="text-sm text-ink-muted">{formatRecordDate(date)}</time>
            <div className="sm:col-span-3">
              <p className="text-base text-ink">{describeAgencyChange({ from, to })}</p>
              {record && (
                <p className="mt-0.5 text-sm">
                  <ExternalLink href={record.url}>{record.citation}</ExternalLink>
                </p>
              )}
            </div>
          </li>
        ))}
      </ol>
      <p className="mt-4 text-sm text-ink-secondary">
        <strong className="font-semibold text-ink">{EVIDENCE_LABELS.reviewed}.</strong>{' '}
        {AGENCY_CHANGES_NOTE}
      </p>
      <SourceLine sourceTable="refspec.agency-registry-events" />
    </Card>
  );
}
