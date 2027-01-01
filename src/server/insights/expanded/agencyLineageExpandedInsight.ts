import { SITE_NAME } from '../../../data/siteName.ts';
import { isRecentChange, listAgencies, RECENT_CHANGE_NOTE } from '../../../utils/agencyChanges.ts';
import type { ComparisonPoint } from '../../../types/visualizations.ts';
import type { InsightDashboard } from '../../../types/entities.ts';
import type { RefspecAgencyEventRow } from '../../graph/graphTypes.ts';
import { sourceTables } from '../../dashboardSources.ts';
import { formatShortDate } from '../core/coreTypes.ts';
import { countStat } from '../insightStats.ts';
import type { ExpandedGraphHydrationContext } from './expandedGraphHelpers.ts';

/** One reorganization. The source has a row for every successor of the same event. */
interface Reorganization {
  id: string;
  date: string;
  from: string[];
  to: string[];
}

function groupReorganizations(
  events: RefspecAgencyEventRow[],
  agencyName: (iri: string) => string
): Reorganization[] {
  const byId = new Map<string, Reorganization>();
  for (const event of events) {
    const id = event.event_id || `${event.effective_date}|${event.originals.join('|')}`;
    const entry = byId.get(id) ?? {
      id,
      date: event.effective_date,
      from: event.originals.map(agencyName),
      to: [],
    };
    entry.to.push(agencyName(event.result));
    byId.set(id, entry);
  }
  return [...byId.values()].sort((a, b) => b.date.localeCompare(a.date));
}

function eventsPerYear(reorganizations: Reorganization[]): ComparisonPoint[] {
  const byYear = new Map<string, Reorganization[]>();
  for (const event of reorganizations) {
    const year = event.date.slice(0, 4);
    if (!year) continue;
    byYear.set(year, [...(byYear.get(year) ?? []), event]);
  }
  return [...byYear.entries()]
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([year, events]) => ({
      label: year,
      meta: events.map((e) => e.from.join(', ')).join('; '),
      primaryValue: events.length,
      primaryLabel: `${events.length} ${events.length === 1 ? 'reorganization' : 'reorganizations'}`,
      tableFilter: { filter: year },
    }));
}

export function hydrateAgencyLineageInsight(
  base: InsightDashboard,
  ctx: ExpandedGraphHydrationContext
): InsightDashboard {
  const { data, refspecDate, agencyNameMap } = ctx;
  const agencyName = (iri: string) => agencyNameMap.get(iri) ?? 'Agency not named in the registry';
  const reorganizations = groupReorganizations(data.agencyEvents, agencyName);
  const newest = reorganizations[0];
  const firstYear = reorganizations.at(-1)?.date.slice(0, 4);
  const aliasCount = data.agencyAliases.filter((a) => a.fr_relation === 'same').length;
  const agencyCount = data.agencies.length.toLocaleString('en-US');
  const scope = `${reorganizations.length} recorded reorganizations${firstYear ? ` since ${firstYear}` : ''}, among ${agencyCount} current and former agencies`;
  const headline = newest
    ? `The newest of ${reorganizations.length} recorded reorganizations moves the work of ${listAgencies(newest.from)} to ${listAgencies(newest.to)}. It is dated ${formatShortDate(newest.date)}`
    : `${agencyCount} current and former federal agencies`;
  const summary = `${SITE_NAME} has ${scope}. This is not a full history of agency changes.${newest && isRecentChange(newest.date) ? ` ${RECENT_CHANGE_NOTE}` : ''}`;

  return {
    ...base,
    title: 'How federal agencies were renamed and merged',
    ddkTables: sourceTables({
      'refspec.agency-registry-events': 'Dated agency changes and evidence',
      'refspec.agency-registry-organizations': 'Agency names and codes',
      'refspec.agency-registry-aliases': 'Alternate names for the same agency',
      'refspec.agency-registry-current-successors': 'Former agencies and the agencies that replaced them',
    }),
    dataSource: 'live',
    releaseId: data.refspecRelease,
    updatedDate: refspecDate,
    cardHeadline: headline,
    cardSummary: newest ? `${headline}. ${summary}` : summary,
    plainSummary: summary,
    stats: [
      countStat({
        key: 'reorganizations',
        label: 'Recorded reorganizations',
        value: reorganizations.length,
        plainNote: firstYear
          ? `Mergers, splits and new names since ${firstYear}. Earlier changes are not covered.`
          : 'Mergers, splits and new names',
        stafferNote: 'refspec.agency-registry-events · distinct events',
        targetSectionId: base.tables[0]?.id,
      }),
      countStat({
        key: 'agencies',
        label: 'Agency records',
        value: data.agencies.length,
        plainNote: 'Current and former federal agencies',
        stafferNote: 'refspec.agency-registry-organizations',
      }),
      countStat({
        key: 'aliases',
        label: 'Alternate names',
        value: aliasCount,
        plainNote: 'Other names confirmed to mean the same agency',
        stafferNote: 'refspec.agency-registry-aliases',
      }),
      countStat({
        key: 'successors',
        label: 'Replaced agencies',
        value: new Set(data.agencySuccessors.map((s) => s.original)).size,
        plainNote: 'Former agencies whose work is linked to a current agency',
        stafferNote: 'refspec.agency-registry-current-successors · distinct former agencies',
      }),
    ],
    comparisonChart: {
      id: 'agency-reorganizations-by-year',
      title: 'Recorded agency reorganizations by year',
      subtitle: 'Years without a bar have no recorded change. That does not prove nothing changed. The records table has one row for each new agency.',
      variant: 'horizontal',
      primarySeriesName: 'Reorganizations',
      unit: 'count',
      sourceTable: 'refspec.agency-registry-events',
      points: eventsPerYear(reorganizations),
    },
    tables: [
      {
        ...base.tables[0],
        columns: [
          { key: 'date', label: 'Effective date', mono: true },
          { key: 'from', label: 'Former agency' },
          { key: 'to', label: 'Successor agency' },
        ],
        subtitle: 'One row per successor. A single reorganization can hand work to several agencies.',
        rows: [...data.agencyEvents]
          .sort((a, b) => b.effective_date.localeCompare(a.effective_date))
          .map((ev, idx) => ({
            id: `agency-change-${idx}`,
            cells: {
              date: ev.effective_date || 'Not reported',
              from: ev.originals.map(agencyName).join(', '),
              to: agencyName(ev.result),
            },
            sortValues: { date: ev.effective_date },
          })),
      },
    ],
  };
}
