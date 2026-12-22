import type { ComparisonChartSection, DataTableRow } from '../../../types/visualizations.ts';
import type { InsightDashboard } from '../../../types/entities.ts';
import {
  asNumber as num,
  asString as str,
  formatIsoDate,
} from '../../../utils/civicPrimitives.ts';
import { normalizeDisplayName } from '../../../utils/displayNormalization.ts';
import { formatStateName } from '../../../utils/districtParser.ts';
import { formatUsdCompact } from '../../../utils/formatters.ts';
import {
  makeBars,
  spanOf,
  topCounts,
  type ExtendedInsightContext,
  type ExtendedTableSlice,
} from './extendedHelpers.ts';
import { partOf, takeawayList } from '../findings.ts';

const UEI_NOT_LISTED = 'Not listed';

export function transformContractingAtlas(
  base: InsightDashboard,
  releaseId: string,
  updatedDate: string,
  txs: ExtendedTableSlice,
  leases: ExtendedTableSlice
): InsightDashboard {
  let totalNetObligated = 0;
  let negativeAdjustmentCount = 0;
  const distinctAwards = new Set<string>();
  const distinctUeis = new Set<string>();
  const fiscalYears = new Set<string>();
  const agencyCodes = new Set<string>();
  const awardFamilies = new Set<string>();

  const byRecipient = new Map<
    string,
    {
      name: string;
      uei: string;
      agencyCode: string;
      state: string;
      netObligated: number;
      awards: Set<string>;
      txCount: number;
    }
  >();

  for (const r of txs.rows) {
    const amt = num(r.federal_action_obligation);
    totalNetObligated += amt;
    if (amt < 0) negativeAdjustmentCount += 1;

    const awardKey = str(r.award_key);
    if (awardKey) distinctAwards.add(awardKey);
    const uei = str(r.recipient_uei);
    if (uei) distinctUeis.add(uei);
    const fy = str(r.fiscal_year);
    if (fy) fiscalYears.add(fy);
    const ag = str(r.awarding_agency_code);
    if (ag) agencyCodes.add(ag);
    const fam = str(r.award_family);
    if (fam) awardFamilies.add(fam);

    const name = normalizeDisplayName(str(r.recipient_name, 'Unnamed recipient'));
    const key = uei || name.toLowerCase();
    const prev = byRecipient.get(key) ?? {
      name,
      uei: uei || UEI_NOT_LISTED,
      agencyCode: ag || 'Listed',
      state: str(r.recipient_state_code, 'US'),
      netObligated: 0,
      awards: new Set<string>(),
      txCount: 0,
    };
    prev.netObligated += amt;
    if (awardKey) prev.awards.add(awardKey);
    prev.txCount += 1;
    byRecipient.set(key, prev);
  }

  const fyLabel =
    fiscalYears.size > 0
      ? Array.from(fiscalYears)
          .sort()
          .map((y) => `FY${y}`)
          .join(', ')
      : 'Observed fiscal years';
  const agencyLabel =
    agencyCodes.size > 0
      ? `agency ${Array.from(agencyCodes).sort().join(', ')}`
      : 'selected agency';
  const familyLabel =
    awardFamilies.size > 0
      ? Array.from(awardFamilies).sort().join(', ')
      : 'federal awards';
  const txScopePhrase = `${fyLabel} ${agencyLabel} ${familyLabel} extract`;

  const topRecipients = Array.from(byRecipient.values())
    .sort((a, b) => b.netObligated - a.netObligated)
    .slice(0, 12);

  const leasesByState = topCounts(leases.rows, 'state', 'Other').slice(0, 7);

  const rows: DataTableRow[] = topRecipients.map((r, idx) => ({
    id: `contract-${idx}`,
    cells: {
      recipient: r.name,
      uei: r.uei,
      awards: `${r.awards.size.toLocaleString('en-US')} (${r.txCount} transactions)`,
      amount: formatUsdCompact(r.netObligated),
      scope: `${fyLabel} · Agency ${r.agencyCode}`,
    },
    sortValues: {
      awards: r.awards.size,
      amount: r.netObligated,
    },
  }));

  const leaseDates = spanOf(
    leases.rows.map((r) => formatIsoDate(r.snapshot_date))
  );

  const recipientRanking: ComparisonChartSection = {
    id: 'contracting-recipients',
    title: 'Recipients with the largest net awards',
    subtitle: `Awards minus later reductions in the ${txScopePhrase}. This is a sample, not nationwide spending.`,
    sourceTable: 'usaspending_transactions',
    primarySeriesName: 'Net obligations',
    unit: 'usd',
    points: makeBars(
      topRecipients
        .filter((r) => r.netObligated > 0)
        .map((r) => ({
          label: r.name,
          meta: `${r.awards.size.toLocaleString('en-US')} ${r.awards.size === 1 ? 'award' : 'awards'}`,
          value: r.netObligated,
          valueLabel: formatUsdCompact(r.netObligated),
          explorerFilter: { tab: 'awards', query: r.uei === UEI_NOT_LISTED ? r.name : r.uei },
        }))
    ),
  };
  const leaseRanking: ComparisonChartSection = {
    id: 'contracting-leases-state',
    title: 'GSA federal leases by state',
    subtitle: `The seven largest state totals in the ${leaseDates} inventory. Counts include all listed leases, regardless of expiration date.`,
    sourceTable: 'gsa_iolp_leases',
    primarySeriesName: 'GSA leases',
    unit: 'count',
    points: makeBars(
      leasesByState.map((s) => ({
        label: formatStateName(s.key),
        value: s.count,
        valueLabel: `${s.count.toLocaleString('en-US')} leases`,
        explorerFilter: { tab: 'leases', filter: s.key },
      }))
    ),
  };

  return {
    ...base,
    updatedDate,
    releaseId,
    dataSource: 'live',
    cardHeadline: `${formatUsdCompact(totalNetObligated)} net in ${txScopePhrase} and ${leases.totalRows.toLocaleString('en-US')} GSA leases`,
    cardSummary: `This USAspending sample covers ${distinctAwards.size.toLocaleString('en-US')} awards from ${agencyLabel} in ${fyLabel}. The nationwide GSA lease inventory is separate.`,
    whyItMatters: `This view separates the catalog's bounded USAspending assistance extract (${txScopePhrase}) from the full nationwide GSA building lease inventory.`,
    takeaways: takeawayList(
      topRecipients[0] &&
        `${topRecipients[0].name} received the most in this sample: ${formatUsdCompact(topRecipients[0].netObligated)} net across ${topRecipients[0].awards.size.toLocaleString('en-US')} ${topRecipients[0].awards.size === 1 ? 'award' : 'awards'}.`,
      negativeAdjustmentCount > 0 &&
        `${partOf(negativeAdjustmentCount, txs.totalRows, 'transactions')} reduced an earlier award. The net totals already subtract them.`,
      leasesByState[0] &&
        `${formatStateName(leasesByState[0].key)} has the most federal building leases: ${partOf(leasesByState[0].count, leases.totalRows, 'leases')}.`
    ),
    stats: [
      {
        label: 'Net obligations (extract)',
        value: formatUsdCompact(totalNetObligated),
        plainNote: `${txScopePhrase}`,
        scopeNote: `Net sum of ${txs.totalRows.toLocaleString('en-US')} transactions (${negativeAdjustmentCount} downward adjustments); not nationwide spending`,
        stafferNote: 'Signed sum of federal_action_obligation in usaspending_transactions',
      },
      {
        label: 'Distinct awards',
        value: distinctAwards.size.toLocaleString('en-US'),
        plainNote: `${distinctUeis.size.toLocaleString('en-US')} recipient UEIs in extract`,
        scopeNote: 'Unique awards in the USAspending extract',
        stafferNote: 'Distinct award_key / recipient_uei in usaspending_transactions',
      },
      {
        label: 'GSA federal leases',
        value: leases.totalRows.toLocaleString('en-US'),
        plainNote: `Inventory dated ${leaseDates}`,
        scopeNote: 'Includes records with past expiration dates.',
        stafferNote: 'Total rows in gsa_iolp_leases',
      },
      {
        label: 'Top lease state',
        value: leasesByState[0] ? formatStateName(leasesByState[0].key) : 'Not listed',
        plainNote: `${(leasesByState[0]?.count ?? 0).toLocaleString('en-US')} GSA leases`,
        scopeNote: leasesByState
          .slice(0, 3)
          .map((s) => `${formatStateName(s.key)} ${s.count.toLocaleString('en-US')}`)
          .join(' · '),
        stafferNote: 'Full-table state counts in gsa_iolp_leases',
      },
    ],
    comparisonChart: recipientRanking.points.length > 0 ? recipientRanking : leaseRanking,
    supportingCharts: recipientRanking.points.length > 0 ? [leaseRanking] : [],
    tables: [
      {
        id: 'contracting-live-recipients',
        title: 'Top recipients by net obligations',
        subtitle: `Grouped by recipient UEI across all ${txs.totalRows.toLocaleString('en-US')} transactions in the ${txScopePhrase}.`,
        scopeNote: `Net obligations (${formatUsdCompact(totalNetObligated)} total, including ${negativeAdjustmentCount} downward adjustments) across ${distinctAwards.size.toLocaleString('en-US')} awards and ${distinctUeis.size.toLocaleString('en-US')} distinct recipient UEIs.`,
        sourceTable: 'usaspending_transactions',
        columns: [
          { key: 'recipient', label: 'Recipient' },
          { key: 'uei', label: 'Recipient UEI', mono: true, officialIdType: 'uei' },
          { key: 'awards', label: 'Awards (transactions)', align: 'right', mono: true },
          { key: 'amount', label: 'Net obligations', align: 'right', mono: true },
          { key: 'scope', label: 'Extract scope' },
        ],
        rows,
      },
    ],
  };
}

export async function buildContractingAtlasInsight(
  ctx: ExtendedInsightContext
): Promise<InsightDashboard> {
  const [txs, leases] = await Promise.all([
    ctx.read(
      'usaspending_transactions',
      [
        'recipient_name',
        'recipient_uei',
        'recipient_state_code',
        'awarding_agency_code',
        'award_family',
        'fiscal_year',
        'federal_action_obligation',
        'action_date',
        'award_key',
      ],
      5_000
    ),
    ctx.read('gsa_iolp_leases', ['snapshot_date', 'state'], 20_000),
  ]);
  return transformContractingAtlas(
    ctx.base,
    ctx.releaseId,
    ctx.updatedDate,
    txs,
    leases
  );
}
