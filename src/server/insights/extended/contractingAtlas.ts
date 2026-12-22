import type { InsightDashboard } from '../../../types/entities.ts';
import type { DataTableSection } from '../../../types/visualizations.ts';
import {
  asNumber as num,
  asString as str,
  formatIsoDate,
} from '../../../utils/civicPrimitives.ts';
import { normalizeDisplayName } from '../../../utils/displayNormalization.ts';
import { formatUsdCompact } from '../../../utils/formatters.ts';
import { countStat, rankedBars, usdStat, type KeyedStat } from '../insightStats.ts';
import {
  awardRecipientStats,
  awardRecipientsChart,
  awardRecipientsHeadline,
  awardRecipientsTable,
  awardRecipientsTakeaways,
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

interface Recipient {
  name: string;
  uei: string;
  netObligated: number;
  awards: Set<string>;
}

interface AwardTotals {
  net: number;
  downwardAdjustments: number;
  awards: number;
  recipients: Recipient[];
  /** "the Denali Commission", or several agencies joined. */
  agencies: string[];
  /** "FY 2025", or a list of years. */
  years: string;
}

/** The awarding agency as the publisher names it. The table itself holds only a code. */
function awardingAgencyName(row: Record<string, unknown>): string {
  const raw = str(row.raw_cells_json);
  if (raw) {
    const cells = JSON.parse(raw) as { awarding_agency_name?: string };
    if (cells.awarding_agency_name) return cells.awarding_agency_name;
  }
  return str(row.awarding_agency_code) ? 'one agency' : '';
}

function totalAwards(rows: Record<string, unknown>[]): AwardTotals {
  const recipients = new Map<string, Recipient>();
  const awards = new Set<string>();
  const agencies = new Set<string>();
  const years = new Set<string>();
  let net = 0;
  let downwardAdjustments = 0;
  for (const row of rows) {
    const amount = num(row.federal_action_obligation);
    net += amount;
    if (amount < 0) downwardAdjustments += 1;
    const award = str(row.award_key);
    if (award) awards.add(award);
    const agency = awardingAgencyName(row);
    if (agency) agencies.add(agency);
    if (str(row.fiscal_year)) years.add(str(row.fiscal_year));

    const uei = str(row.recipient_uei);
    const name = str(row.recipient_name, 'Recipient not named');
    const recipient = recipients.get(uei || name.toLowerCase()) ?? {
      name: normalizeDisplayName(name),
      uei,
      netObligated: 0,
      awards: new Set<string>(),
    };
    recipient.netObligated += amount;
    if (award) recipient.awards.add(award);
    recipients.set(uei || name.toLowerCase(), recipient);
  }
  return {
    net,
    downwardAdjustments,
    awards: awards.size,
    recipients: [...recipients.values()].sort((a, b) => b.netObligated - a.netObligated),
    agencies: [...agencies].sort(),
    years: years.size > 0 ? `FY ${[...years].sort().join(', ')}` : 'the years on file',
  };
}

function recipientTable(totals: AwardTotals, agency: string, notNationwide: string): DataTableSection {
  const top = totals.recipients.slice(0, 12);
  return {
    id: 'contracting-live-recipients',
    title: `One agency in detail: who received the most from the ${agency}`,
    subtitle: `Net awards in ${totals.years}, after ${totals.downwardAdjustments.toLocaleString('en-US')} reductions. Grouped by each recipient's federal ID.`,
    scopeNote: notNationwide,
    sourceTable: 'usaspending_transactions',
    totalMatches: totals.recipients.length,
    columns: [
      { key: 'recipient', label: 'Recipient' },
      { key: 'uei', label: 'Federal ID (UEI)', mono: true, officialIdType: 'uei' },
      { key: 'awards', label: 'Awards', align: 'right', mono: true },
      { key: 'amount', label: 'Net amount', align: 'right', mono: true },
    ],
    rows: top.map((r, idx) => ({
      id: `contract-${idx}`,
      cells: {
        recipient: r.name,
        uei: r.uei || 'Not reported',
        awards: r.awards.size.toLocaleString('en-US'),
        amount: formatUsdCompact(r.netObligated),
      },
      sortValues: { awards: r.awards.size, amount: r.netObligated },
    })),
    visual: rankedBars(
      `Net awards in ${totals.years}`,
      top.slice(0, 8).map((r, idx) => ({
        id: `contract-${idx}`,
        label: r.name,
        sublabel: `${r.awards.size.toLocaleString('en-US')} ${r.awards.size === 1 ? 'award' : 'awards'}`,
        value: r.netObligated,
        valueLabel: formatUsdCompact(r.netObligated),
      }))
    ),
  };
}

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

function agencyStats(totals: AwardTotals, agency: string): KeyedStat[] {
  return [
    usdStat({
      key: 'net-awards',
      label: `Net obligations, ${agency}`,
      value: totals.net,
      periodLabel: totals.years,
      plainNote: `Promised to ${totals.recipients.length.toLocaleString('en-US')} recipients in ${totals.years}, after ${totals.downwardAdjustments.toLocaleString('en-US')} reductions`,
      scopeNote: 'One agency, not all federal awards',
      stafferNote: 'usaspending_transactions · net federal_action_obligation',
      targetSectionId: 'contracting-live-recipients',
    }),
    countStat({
      key: 'awards',
      label: 'Distinct awards',
      value: totals.awards,
      periodLabel: totals.years,
      plainNote: `Made by the ${agency} in ${totals.years}`,
      scopeNote: 'One agency, not all federal awards',
      stafferNote: 'usaspending_transactions · distinct awards',
    }),
  ];
}

/**
 * The government-wide recipient list leads the page. The transaction file holds one small
 * agency, so it is shown only as a labelled detail, or leads when the list is missing.
 */
export function transformContractingAtlas(
  base: InsightDashboard,
  releaseId: string,
  updatedDate: string,
  txs: ExtendedTableSlice,
  leases: ExtendedTableSlice,
  recipients?: ExtendedTableSlice
): InsightDashboard {
  const ranking = recipients ? readAwardRecipients(recipients) : null;
  const totals = totalAwards(txs.rows);
  const agency = totals.agencies.join(' and ') || 'one agency';
  const net = formatUsdCompact(totals.net);
  const oneAgencyOnly = `These awards are from the ${agency} only, not all federal awards.`;
  const lease = leaseFigures(leases);
  const [topState] = lease.states;
  const leaseSentence = `The federal government leases space under ${lease.count.toLocaleString('en-US')} building leases nationwide${topState ? `, with the most in ${topState.name} (${topState.count.toLocaleString('en-US')})` : ''}.`;
  const agencySentence = `The ${agency} awarded ${net} net in ${totals.years} to ${totals.recipients.length.toLocaleString('en-US')} recipients.`;
  const headline = ranking
    ? awardRecipientsHeadline(ranking)
    : `The ${agency} awarded ${net} in ${totals.years}, and the government holds ${lease.count.toLocaleString('en-US')} building leases nationwide`;

  return {
    ...base,
    updatedDate,
    releaseId,
    dataSource: 'live',
    cardHeadline: headline,
    cardSummary: ranking
      ? `${headline}. ${leaseSentence}`
      : `${oneAgencyOnly} ${agencySentence} ${leaseSentence}`,
    whyItMatters: ranking ? '' : oneAgencyOnly,
    takeaways: [...(ranking ? awardRecipientsTakeaways(ranking) : [agencySentence]), leaseSentence],
    stats: ranking
      ? [...awardRecipientStats(ranking), leaseStat(lease), ...agencyStats(totals, agency)]
      : [...agencyStats(totals, agency), leaseStat(lease)],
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
      recipientTable(totals, agency, oneAgencyOnly),
    ],
  };
}

export async function buildContractingAtlasInsight(
  ctx: ExtendedInsightContext
): Promise<InsightDashboard> {
  const [txs, leases, recipients] = await Promise.all([
    ctx.read(
      'usaspending_transactions',
      [
        'recipient_name',
        'recipient_uei',
        'awarding_agency_code',
        'fiscal_year',
        'federal_action_obligation',
        'award_key',
        'raw_cells_json',
      ],
      5_000
    ),
    ctx.read('gsa_iolp_leases', ['snapshot_date', 'state', 'lease_expiration_date'], 20_000),
    // One small file, read whole: a ranking of part of it would be wrong.
    ctx.read(
      'usaspending_recipients',
      ['recipient_id', 'uei', 'name', 'recipient_level', 'total_award_amount'],
      500_000
    ),
  ]);
  return transformContractingAtlas(ctx.base, ctx.releaseId, ctx.updatedDate, txs, leases, recipients);
}
