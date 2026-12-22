import type { DataTableRow } from '../../../types/visualizations.ts';
import type { InsightDashboard } from '../../../types/entities.ts';
import {
  asNumber as num,
  asString as str,
} from '../../../utils/civicPrimitives.ts';
import { normalizeDisplayName } from '../../../utils/displayNormalization.ts';
import { formatRowCount } from '../../../utils/formatters.ts';
import {
  makeBars,
  spanOf,
  topCounts,
  type ExtendedInsightContext,
  type ExtendedTableSlice,
} from './extendedHelpers.ts';
import { partOf, takeawayList } from '../findings.ts';

export function transformJudicialRecusal(
  base: InsightDashboard,
  releaseId: string,
  updatedDate: string,
  disclosures: ExtendedTableSlice,
  reimbursements: ExtendedTableSlice,
  giftsTotal: number,
  panelsTotal: number
): InsightDashboard {
  const reportYears = new Map(
    disclosures.rows.map((r) => [str(r.financial_disclosure_id), str(r.year)])
  );
  const linked = reimbursements.rows.map((r) => ({
    row: r,
    year: reportYears.get(str(r.financial_disclosure_id)) || '',
  }));
  const period = spanOf(linked.map((item) => item.year));
  const named = linked.filter(
    ({ row }) => row.redacted !== true && str(row.source)
  );
  const excluded = linked.length - named.length;
  const topSponsors = topCounts(
    named.map((item) => item.row),
    'source',
    undefined,
    normalizeDisplayName
  ).slice(0, 7);
  const rows: DataTableRow[] = named
    .sort(
      (a, b) =>
        b.year.localeCompare(a.year) ||
        num(b.row.reimbursement_id) - num(a.row.reimbursement_id)
    )
    .slice(0, 12)
    .map(({ row: r, year }) => ({
      id: `judge-reimb-${str(r.reimbursement_id)}`,
      cells: {
        sponsor: normalizeDisplayName(str(r.source)),
        year: year || 'Unknown',
        location: str(r.location, 'Not listed'),
        purpose: str(r.purpose, 'Not listed'),
        date: str(r.date_raw, 'Not listed'),
      },
    }));

  return {
    ...base,
    updatedDate,
    releaseId,
    dataSource: 'live',
    cardHeadline: `${formatRowCount(disclosures.totalRows)} judicial disclosures and ${formatRowCount(reimbursements.totalRows)} reimbursement entries`,
    cardSummary: `Judges reported ${reimbursements.totalRows.toLocaleString('en-US')} reimbursements in disclosure years ${period}. A filing can include multiple entries for a single trip.`,
    takeaways: takeawayList(
      topSponsors[0] &&
        `Judges name ${topSponsors[0].key} most often as a source of reimbursement: ${partOf(topSponsors[0].count, named.length, 'named entries')}.`,
      excluded > 0 &&
        `${partOf(excluded, linked.length, 'reimbursement entries')} have a blank or redacted source.`
    ),
    stats: [
      {
        label: 'Judge disclosures',
        value: disclosures.totalRows.toLocaleString('en-US'),
        numericValue: disclosures.totalRows,
        unitKind: 'count' as const,
        plainNote: 'Annual judicial filings',
        stafferNote: 'Total rows in court_financial_disclosures',
      },
      {
        label: 'Reimbursement entries',
        value: reimbursements.totalRows.toLocaleString('en-US'),
        numericValue: reimbursements.totalRows,
        unitKind: 'count' as const,
        plainNote: `Disclosure years ${period}`,
        stafferNote: 'Total rows in court_financial_disclosure_reimbursements',
      },
      {
        label: 'Reported gifts',
        value: giftsTotal.toLocaleString('en-US'),
        numericValue: giftsTotal,
        unitKind: 'count' as const,
        plainNote: 'Disclosed judicial gifts',
        stafferNote: 'Total rows in court_financial_disclosure_gifts',
      },
      {
        label: 'Panel assignments',
        value: panelsTotal.toLocaleString('en-US'),
        numericValue: panelsTotal,
        unitKind: 'count' as const,
        plainNote: 'Opinion panel records',
        stafferNote: 'Total rows in court_opinion_cluster_panels',
      },
    ],
    comparisonChart: {
      id: 'judicial-travel-sponsors',
      sourceTable: 'court_financial_disclosure_reimbursements',
      title: 'Most frequently named reimbursement sources',
      subtitle: `Grouped by source name, ignoring capitalization. Excludes ${excluded.toLocaleString('en-US')} blank or redacted entries. Different spellings of a name can appear separately.`,
      primarySeriesName: 'Reimbursements',
      unit: 'count',
      points: makeBars(
        topSponsors.map((s) => ({
          label: s.key,
          value: s.count,
          valueLabel: `${s.count} entries`,
          explorerFilter: { tab: 'reimbursements', filter: s.key },
        }))
      ),
    },
    tables: [
      {
        id: 'judicial-reimbursements-table',
        title: 'Reimbursements by disclosure year',
        subtitle:
          'Latest available reports first. The date field preserves the wording and any errors in the source.',
        sourceTable: 'court_financial_disclosure_reimbursements',
        columns: [
          { key: 'sponsor', label: 'Funding source' },
          { key: 'year', label: 'Report year', mono: true },
          { key: 'location', label: 'Location' },
          { key: 'purpose', label: 'Stated purpose' },
          { key: 'date', label: 'Date or period', mono: true },
        ],
        rows,
      },
    ],
  };
}

export async function buildJudicialRecusalInsight(
  ctx: ExtendedInsightContext
): Promise<InsightDashboard> {
  const [disclosures, reimbursements, gifts, panels] = await Promise.all([
    ctx.read(
      'court_financial_disclosures',
      ['financial_disclosure_id', 'year'],
      60_000
    ),
    ctx.read(
      'court_financial_disclosure_reimbursements',
      [
        'reimbursement_id',
        'financial_disclosure_id',
        'source',
        'location',
        'purpose',
        'date_raw',
        'redacted',
      ],
      60_000
    ),
    ctx.count('court_financial_disclosure_gifts'),
    ctx.count('court_opinion_cluster_panels'),
  ]);
  return transformJudicialRecusal(
    ctx.base,
    ctx.releaseId,
    ctx.updatedDate,
    disclosures,
    reimbursements,
    gifts.totalRows,
    panels.totalRows
  );
}
