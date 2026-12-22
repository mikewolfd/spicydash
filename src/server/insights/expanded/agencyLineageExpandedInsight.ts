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

/** What kind of document fixes the date. The research notes behind it stay in the source data. */
function dateSource(note: string): string {
  if (/\b\d+ FR \d+\b|federal register/i.test(note)) return 'Federal Register notice';
  if (/reorganization plan|reorganization order|organizational order|secretary's order/i.test(note)) {
    return 'Reorganization order';
  }
  if (/\bsec\. ?\d+|\bact\b|approval date/i.test(note)) return 'Act of Congress';
  return 'Federal record';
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
    ? `${newest.from.join(' and ')} became ${newest.to.join(' and ')} on ${formatShortDate(newest.date)}, the newest of ${reorganizations.length} recorded reorganizations`
    : `${agencyCount} current and former federal agencies`;
  const summary = `The data holds ${scope}. This is not a full history of agency changes.`;

  return {
    ...base,
    title: 'Federal agency history and reorganizations',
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
      subtitle: 'Years without a bar have no recorded change. That does not prove nothing changed.',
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
          { key: 'basis', label: 'Date comes from' },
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
              basis: dateSource(ev.date_basis),
            },
            sortValues: { date: ev.effective_date },
          })),
      },
    ],
  };
}
