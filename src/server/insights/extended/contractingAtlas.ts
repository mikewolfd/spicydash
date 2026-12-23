import type { InsightDashboard } from '../../../types/entities.ts';
import type { DataTableSection } from '../../../types/visualizations.ts';
import {
  formatIsoDate,
} from '../../../utils/civicPrimitives.ts';
import { countStat, rankedBars, type KeyedStat } from '../insightStats.ts';
import {
  awardRecipientStats,
  awardRecipientsChart,
  awardRecipientsHeadline,
  awardRecipientsTable,
  readAwardRecipients,
} from './awardRecipients.ts';
import {
  makeBars,
  readableSpan,
  topCounts,
  type ExtendedInsightContext,
  type ExtendedTableSlice,
} from './extendedHelpers.ts';
import { postalAreaName } from '../../placeNames.ts';

const LEASES_TABLE_ID = 'leases-by-state';
const NO_STATE = 'State not reported';

interface LeaseFigures {
  count: number;
  states: { code: string; name: string; count: number }[];
  listDate: string;
  expired: number;
}

function leaseFigures(leases: ExtendedTableSlice): LeaseFigures {
  const expired = leases.rows.filter((r) => {
    const end = formatIsoDate(r.lease_expiration_date);
    return end && end < formatIsoDate(r.snapshot_date);
  }).length;
  return {
    count: leases.totalRows,
    states: topCounts(leases.rows, 'state', NO_STATE).map((s) => ({
      code: s.key,
      name: postalAreaName(s.key),
      count: s.count,
    })),
    listDate: readableSpan(leases.rows.map((r) => formatIsoDate(r.snapshot_date))),
    expired,
  };
}

const leaseText = (count: number): string => `${count.toLocaleString('en-US')} leases`;

function leasesTable(leases: LeaseFigures): DataTableSection {
  const top = leases.states.slice(0, 10);
  return {
    id: LEASES_TABLE_ID,
    title: 'Federal building leases by state',
    subtitle: `The ${top.length} states with the most leases in the government's list dated ${leases.listDate}. Leases past their end date are included.`,
    sourceTable: 'gsa_iolp_leases',
    totalMatches: leases.states.length,
    columns: [
      { key: 'state', label: 'State' },
      { key: 'leases', label: 'Leases', align: 'right', mono: true },
    ],
    rows: top.map((s) => ({
      id: `leases-${s.name}`,
      cells: { state: s.name, leases: s.count.toLocaleString('en-US') },
      sortValues: { leases: s.count },
    })),
    visual: rankedBars(
      'Leases',
      top.map((s) => ({
        id: `leases-${s.name}`,
        label: s.name,
        value: s.count,
        valueLabel: leaseText(s.count),
      }))
    ),
  };
}

function leaseStat(leases: LeaseFigures): KeyedStat {
  return countStat({
    key: 'leases',
    label: 'GSA federal leases',
    value: leases.count,
    plainNote: `Building leases nationwide, in a list dated ${leases.listDate}`,
    scopeNote:
      leases.expired > 0
        ? `${leases.expired.toLocaleString('en-US')} had already passed their end date`
        : undefined,
    stafferNote: 'gsa_iolp_leases · rows',
    targetSectionId: LEASES_TABLE_ID,
  });
}

/** Who received the most federal money, and where the government rents buildings. */
export function transformContractingAtlas(
  base: InsightDashboard,
  releaseId: string,
  updatedDate: string,
  leases: ExtendedTableSlice,
  recipients?: ExtendedTableSlice
): InsightDashboard {
  const ranking = recipients ? readAwardRecipients(recipients) : null;
  const lease = leaseFigures(leases);
  const [topState] = lease.states;
  const leaseSentence = `The federal government leases space under ${lease.count.toLocaleString('en-US')} building leases nationwide${topState ? `, with the most in ${topState.name} (${topState.count.toLocaleString('en-US')})` : ''}.`;
  const headline = ranking ? awardRecipientsHeadline(ranking) : leaseSentence.replace(/\.$/, '');

  return {
    ...base,
    updatedDate,
    releaseId,
    dataSource: 'live',
    cardHeadline: headline,
    cardSummary: ranking ? `${headline}. ${leaseSentence}` : leaseSentence,
    takeaways: [],
    stats: [...(ranking ? awardRecipientStats(ranking) : []), leaseStat(lease)],
    comparisonChart: ranking
      ? awardRecipientsChart(ranking, updatedDate)
      : {
          id: 'contracting-leases-state',
          title: 'Federal building leases by state',
          subtitle: `The states with the most leases in the list dated ${lease.listDate}. Leases past their end date are included.`,
          sourceTable: 'gsa_iolp_leases',
          primarySeriesName: 'Leases',
          unit: 'count',
          points: makeBars(
            lease.states.map((s) => ({
              label: s.name,
              value: s.count,
              valueLabel: leaseText(s.count),
              tableFilter: s.code === NO_STATE ? undefined : { tab: 'leases', filter: s.code },
            }))
          ),
        },
    tables: [
      ...(ranking ? [awardRecipientsTable(ranking)] : []),
      leasesTable(lease),
    ],
  };
}

export async function buildContractingAtlasInsight(
  ctx: ExtendedInsightContext
): Promise<InsightDashboard> {
  const [leases, recipients] = await Promise.all([
    ctx.read('gsa_iolp_leases', ['snapshot_date', 'state', 'lease_expiration_date'], 20_000),
    // One small file, read whole: a ranking of part of it would be wrong.
    ctx.read(
      'usaspending_recipients',
      ['recipient_id', 'uei', 'name', 'recipient_level', 'total_award_amount'],
      500_000
    ),
  ]);
  return transformContractingAtlas(ctx.base, ctx.releaseId, ctx.updatedDate, leases, recipients);
}
