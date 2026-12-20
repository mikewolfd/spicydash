import type { DataTableRow } from '../../../types/visualizations.ts';
import type { InsightDashboard } from '../../../types/entities.ts';
import {
  asNumber as num,
  asString as str,
  formatIsoDate,
} from '../../../utils/civicPrimitives.ts';
import { formatBillVersionCode } from '../../../utils/civicLabelFormatters.ts';
import {
  formatVersionDates,
  makeBars,
  type ExtendedInsightContext,
  type ExtendedTableSlice,
} from './extendedHelpers.ts';

export function transformBillDiffs(
  base: InsightDashboard,
  releaseId: string,
  updatedDate: string,
  diffs: ExtendedTableSlice,
  sapCount: number
): InsightDashboard {
  let latestVersionDate = '';
  let undatedPairs = 0;
  const largestDiffs = diffs.rows
    .map((r) => {
      const fromDate = formatIsoDate(r.from_version_date);
      const toDate = formatIsoDate(r.to_version_date);
      if (fromDate > latestVersionDate) latestVersionDate = fromDate;
      if (toDate > latestVersionDate) latestVersionDate = toDate;
      if (!fromDate || !toDate) undatedPairs++;
      return {
        billId: str(r.bill_id, 'Bill'),
        transition: `${formatBillVersionCode(str(r.from_version_code, 'v1'))} → ${formatBillVersionCode(str(r.to_version_code, 'v2'))}`,
        added: num(r.added_count),
        removed: num(r.removed_count),
        modified: num(r.modified_count),
        totalChurn:
          num(r.added_count) + num(r.removed_count) + num(r.modified_count),
        date: formatVersionDates(fromDate, toDate),
        sortDate: toDate || fromDate,
      };
    })
    .sort((a, b) => b.totalChurn - a.totalChurn)
    .slice(0, 12);

  const rows: DataTableRow[] = largestDiffs.map((d, idx) => ({
    id: `diff-${idx}`,
    cells: {
      bill: d.billId,
      transition: d.transition,
      added: `+${d.added.toLocaleString('en-US')}`,
      modified: d.modified.toLocaleString('en-US'),
      removed: `-${d.removed.toLocaleString('en-US')}`,
      date: d.date,
    },
    sortValues: {
      added: d.added,
      modified: d.modified,
      removed: d.removed,
      date: d.sortDate,
    },
  }));

  const billCount = new Set(
    diffs.rows.map((row) => str(row.bill_id)).filter(Boolean)
  ).size;
  const diffScopeLabel = `across all ${diffs.totalRows.toLocaleString('en-US')} version comparisons in this release`;

  return {
    ...base,
    updatedDate,
    releaseId,
    dataSource: 'live',
    cardHeadline: `${diffs.totalRows.toLocaleString('en-US')} bill version comparisons and ${sapCount.toLocaleString('en-US')} policy statements`,
    cardSummary: `Compare ${diffs.totalRows.toLocaleString('en-US')} pairs of bill versions across ${billCount.toLocaleString('en-US')} bills. Each comparison counts sections added, removed or edited.`,
    whyItMatters: `Section-by-section diffs measure exact additions, edits, and deletions between consecutive congressional bill versions.`,
    takeaways: [
      `${diffs.totalRows.toLocaleString('en-US')} version-to-version legislative section diffs are indexed in section_diffs.`,
      `Most section changes ${diffScopeLabel}: ${largestDiffs[0]?.billId ?? 'Top bill'} (${(largestDiffs[0]?.totalChurn ?? 0).toLocaleString('en-US')} sections in ${largestDiffs[0]?.transition ?? 'transition'}).`,
      `${sapCount.toLocaleString('en-US')} White House Statements of Administration Policy are indexed in administration_policy_statements.`,
    ],
    stats: [
      {
        label: 'Version comparisons',
        value: diffs.totalRows.toLocaleString('en-US'),
        plainNote: `Across ${billCount.toLocaleString('en-US')} distinct bills`,
        stafferNote: 'Total rows in section_diffs',
      },
      {
        label: 'Policy statements',
        value: sapCount.toLocaleString('en-US'),
        plainNote:
          'White House Statements of Administration Policy, counted separately',
        stafferNote: 'Total rows in administration_policy_statements',
      },
      {
        label: 'Most section changes',
        value: largestDiffs[0]?.billId ?? 'Listed',
        plainNote: `${(largestDiffs[0]?.totalChurn ?? 0).toLocaleString('en-US')} sections changed`,
        scopeNote: 'All version pairs in the release',
        stafferNote: 'Highest added+modified+removed in section_diffs',
      },
      {
        label: 'Latest version date',
        value: latestVersionDate || 'Undated',
        plainNote: undatedPairs
          ? `${undatedPairs.toLocaleString('en-US')} comparisons lack a date for one or both versions.`
          : 'Most recent dated bill printing',
        stafferNote: 'Latest from_version_date or to_version_date in section_diffs',
      },
    ],
    comparisonChart: {
      id: 'bill-diffs-churn',
      title: 'Bill version pairs with the most section changes',
      subtitle: `Total sections added, modified, or removed ${diffScopeLabel}.`,
      sourceTable: 'section_diffs',
      primarySeriesName: 'Sections changed',
      unit: 'count',
      points: makeBars(
        largestDiffs.slice(0, 7).map((d) => ({
          label: d.billId,
          value: d.totalChurn,
          valueLabel: `${d.totalChurn.toLocaleString('en-US')} sections`,
          meta: d.transition,
        }))
      ),
    },
    tables: [
      {
        id: 'bill-diffs-table',
        title: 'Largest bill text transitions',
        subtitle: `Ranked by total sections changed ${diffScopeLabel}.`,
        sourceTable: 'section_diffs',
        columns: [
          { key: 'bill', label: 'Bill ID', mono: true, officialIdType: 'bill' },
          { key: 'transition', label: 'Version transition' },
          { key: 'added', label: 'Added', align: 'right', mono: true },
          { key: 'modified', label: 'Modified', align: 'right', mono: true },
          { key: 'removed', label: 'Removed', align: 'right', mono: true },
          { key: 'date', label: 'Version dates', mono: true },
        ],
        rows,
      },
    ],
  };
}

export async function buildBillDiffsInsight(
  ctx: ExtendedInsightContext
): Promise<InsightDashboard> {
  const [diffs, saps] = await Promise.all([
    ctx.read(
      'section_diffs',
      [
        'bill_id',
        'from_version_code',
        'to_version_code',
        'from_version_date',
        'to_version_date',
        'added_count',
        'removed_count',
        'modified_count',
      ],
      100_000
    ),
    ctx.count('administration_policy_statements'),
  ]);
  return transformBillDiffs(
    ctx.base,
    ctx.releaseId,
    ctx.updatedDate,
    diffs,
    saps.totalRows
  );
}
