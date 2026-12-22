import type { InsightDashboard } from '../../../types/entities.ts';
import { distinctKeys, measuredCounts, sourceTables } from '../../dashboardSources.ts';
import { formatReadableDate } from '../../../utils/homepageFormatting.ts';
import { takeawayList } from '../findings.ts';
import type { ExpandedGraphHydrationContext } from './expandedGraphHelpers.ts';

export function hydrateAgencyLineageInsight(
  base: InsightDashboard,
  ctx: ExpandedGraphHydrationContext
): InsightDashboard {
  const { data, refspecDate, agencyNameMap } = ctx;
  const agencyCount = data.agencies.length;
  const aliasCount = data.agencyAliases.filter((a) => a.fr_relation === 'same').length;
  const eventCount = distinctKeys(data.agencyEvents, (event) => event.event_id);
  const succCount = data.agencySuccessors.length;
  const newestFirst = [...data.agencyEvents].sort((a, b) =>
    b.effective_date.localeCompare(a.effective_date)
  );
  const agencyName = (iri: string) => agencyNameMap.get(iri) ?? iri;
  const latest = newestFirst.find(
    (ev) =>
      ev.effective_date &&
      agencyNameMap.has(ev.result) &&
      ev.originals.length > 0 &&
      ev.originals.every((o) => agencyNameMap.has(o))
  );

  return {
    ...base,
    title: 'Federal agency history and reorganizations',
    ddkTables: sourceTables({
      'refspec.agency-registry-events': 'Dated agency changes and evidence',
      'refspec.agency-registry-organizations': 'Agency names and codes',
      'refspec.agency-registry-aliases': 'Only rows marked same count as alternate names',
      'refspec.agency-registry-current-successors': 'Predecessor and current successor pairs',
    }),
    dataSource: 'live',
    releaseId: data.refspecRelease,
    updatedDate: refspecDate,
    cardHeadline: `${agencyCount.toLocaleString('en-US')} federal agencies and ${eventCount.toLocaleString('en-US')} reorganizations`,
    cardSummary: `Tracks ${agencyCount.toLocaleString('en-US')} federal agencies, ${aliasCount.toLocaleString('en-US')} alternate names, and ${succCount.toLocaleString('en-US')} successor links.`,
    takeaways: takeawayList(
      latest &&
        `The latest recorded change is ${latest.originals.map(agencyName).join(' and ')} to ${agencyName(latest.result)}, effective ${formatReadableDate(latest.effective_date)}.`
    ),
    ...measuredCounts(
      'Federal agency registry',
      'An agency can have several names or successors. The categories overlap.',
      'refspec.agency-registry-events',
      [
        ['Agency records', agencyCount, 'Includes former agencies', 'refspec.agency-registry-organizations'],
        ['Alternate names', aliasCount, 'Names mapped to the same agency', 'refspec.agency-registry-aliases'],
        ['Reorganizations', eventCount, 'Distinct events. A split can have multiple successors.'],
        ['Successor links', succCount, 'Predecessor and successor pairs', 'refspec.agency-registry-current-successors'],
      ]
    ),
    tables: [
      {
        ...base.tables[0],
        subtitle: 'One row per outcome. A single reorganization can transfer responsibilities to several agencies.',
        rows: newestFirst.map((ev, idx) => ({
          id: `${ev.event_id || 'agency-ev'}-${idx}`,
          cells: {
            date: ev.effective_date || 'Recorded',
            from: ev.originals.map(agencyName).join(', '),
            to: agencyName(ev.result),
            basis: ev.date_basis || 'Recorded agency reorganization',
          },
        })),
      },
    ],
  };
}
