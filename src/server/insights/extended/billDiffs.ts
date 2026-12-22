import type { CivicDestination } from '../../../types/navigation.ts';
import type { DataTableRow } from '../../../types/visualizations.ts';
import type { InsightDashboard } from '../../../types/entities.ts';
import {
  asNumber as num,
  asString as str,
  formatBillIdLabel,
  formatCongressFilter,
  formatIsoDate,
  formatUtcShortDate,
  truncateText,
} from '../../../utils/civicPrimitives.ts';
import { formatBillVersionCode } from '../../../utils/civicLabelFormatters.ts';
import { readRowsByRowGroupKey } from '../../core/parquetSlice.ts';
import { logDegradedRead } from '../../logger.ts';
import { countStat } from '../insightStats.ts';
import {
  formatVersionDates,
  makeBars,
  type ExtendedInsightContext,
  type ExtendedTableSlice,
} from './extendedHelpers.ts';

const FULL_TEXT_ROWS = 12;
const AMENDMENT_ROWS = 6;

interface VersionPair {
  billId: string;
  transition: string;
  added: number;
  removed: number;
  modified: number;
  total: number;
  dates: string;
  sortDate: string;
  /** One side is an amendment document, not the text of the whole bill. */
  comparesAmendment: boolean;
}

/** Amendments as a chamber passed them: engrossed (EAS, EAH) and ordered printed (AS, AH). */
const AMENDMENT_VERSION_RE = /^(?:engrossed-amendment-|(?:ea|a)[hs]\d*$)/;

function isAmendmentDocument(versionCode: string): boolean {
  return AMENDMENT_VERSION_RE.test(versionCode.trim().toLowerCase());
}

/** "116-hr-133" -> "H.R. 133 (116th Congress)". */
export function billLabel(billId: string): string {
  const congress = Number(billId.split('-')[0]);
  const label = formatBillIdLabel(billId);
  return congress > 0 && label !== billId ? `${label} (${formatCongressFilter(congress)})` : billId;
}

function toVersionPair(row: Record<string, unknown>): VersionPair {
  const from = str(row.from_version_code);
  const to = str(row.to_version_code);
  const fromDate = formatIsoDate(row.from_version_date);
  const toDate = formatIsoDate(row.to_version_date);
  const added = num(row.added_count);
  const removed = num(row.removed_count);
  const modified = num(row.modified_count);
  return {
    billId: str(row.bill_id),
    transition: `${formatBillVersionCode(from)} → ${formatBillVersionCode(to)}`,
    added,
    removed,
    modified,
    total: added + removed + modified,
    dates: formatVersionDates(fromDate, toDate),
    sortDate: toDate || fromDate,
    comparesAmendment: isAmendmentDocument(from) || isAmendmentDocument(to),
  };
}

function rankPairs(pairs: VersionPair[]): { fullText: VersionPair[]; amendments: VersionPair[] } {
  const largestFirst = [...pairs].sort(
    (a, b) => b.total - a.total || a.billId.localeCompare(b.billId)
  );
  return {
    fullText: largestFirst.filter((p) => !p.comparesAmendment),
    amendments: largestFirst.filter((p) => p.comparesAmendment),
  };
}

/** The largest change of each bill, so that a bill has one bar however many versions it had. */
function largestPerBill(ranked: VersionPair[]): VersionPair[] {
  const seen = new Set<string>();
  return ranked.filter((pair) => {
    if (seen.has(pair.billId)) return false;
    seen.add(pair.billId);
    return true;
  });
}

function billDestination(billId: string): CivicDestination {
  return { kind: 'archetype', archetype: 'bill-diff', key: billId };
}

function toPairRow(pair: VersionPair, idx: number, titles: ReadonlyMap<string, string>): DataTableRow {
  return {
    id: `diff-${idx}`,
    cells: {
      bill: billLabel(pair.billId),
      title: titles.get(pair.billId) ?? 'Title not available',
      transition: pair.transition,
      compared: pair.comparesAmendment ? 'An amendment and a bill text' : 'Two full bill texts',
      added: pair.added.toLocaleString('en-US'),
      modified: pair.modified.toLocaleString('en-US'),
      removed: pair.removed.toLocaleString('en-US'),
      date: pair.dates,
    },
    cellDestinations: { bill: billDestination(pair.billId) },
    sortValues: {
      added: pair.added,
      modified: pair.modified,
      removed: pair.removed,
      date: pair.sortDate,
    },
  };
}

/** The bills shown on the page, so that titles are looked up for those alone. */
export function billsToName(diffs: ExtendedTableSlice): string[] {
  const { fullText, amendments } = rankPairs(diffs.rows.map(toVersionPair));
  const shown = [...fullText.slice(0, FULL_TEXT_ROWS), ...amendments.slice(0, AMENDMENT_ROWS)];
  return [...new Set(shown.map((p) => p.billId).filter(Boolean))];
}

export function transformBillDiffs(
  base: InsightDashboard,
  releaseId: string,
  updatedDate: string,
  diffs: ExtendedTableSlice,
  sapCount: number,
  titles: ReadonlyMap<string, string> = new Map()
): InsightDashboard {
  const pairs = diffs.rows.map(toVersionPair);
  const { fullText, amendments } = rankPairs(pairs);
  const top = fullText[0];
  const undated = diffs.rows.filter(
    (r) => !formatIsoDate(r.from_version_date) || !formatIsoDate(r.to_version_date)
  ).length;
  const latestDate = pairs.reduce((latest, p) => (p.sortDate > latest ? p.sortDate : latest), '');
  const billCount = new Set(pairs.map((p) => p.billId).filter(Boolean)).size;
  const comparisons = diffs.totalRows.toLocaleString('en-US');
  const amendmentNote = `${amendments.length.toLocaleString('en-US')} comparisons with an amendment document are ranked separately, because an amendment holds only part of a bill and the counts are not real edits.`;
  const topTitle = top ? titles.get(top.billId) : undefined;
  const topName = top
    ? topTitle
      ? `${truncateText(topTitle, 90)}, ${billLabel(top.billId)},`
      : billLabel(top.billId)
    : '';
  const headline = top
    ? `${topName} changed the most between two versions: ${top.total.toLocaleString('en-US')} sections`
    : `${comparisons} pairs of bill versions compared`;

  return {
    ...base,
    updatedDate,
    releaseId,
    dataSource: 'live',
    cardHeadline: headline,
    cardSummary: `${headline}. The data compares ${comparisons} pairs of versions across ${billCount.toLocaleString('en-US')} bills and counts sections added, removed or edited.`,
    whyItMatters:
      'A bill can be rewritten between two votes. Section counts show where to look, not how important each change is.',
    takeaways: [
      ...(top
        ? [
            `${billLabel(top.billId)} gained ${top.added.toLocaleString('en-US')} sections, lost ${top.removed.toLocaleString('en-US')} and had ${top.modified.toLocaleString('en-US')} edited between these versions: ${top.transition}.`,
          ]
        : []),
      amendmentNote,
      `The data also holds ${sapCount.toLocaleString('en-US')} White House statements on bills.`,
    ],
    stats: [
      countStat({
        key: 'comparisons',
        label: 'Version comparisons',
        value: diffs.totalRows,
        plainNote: `Across ${billCount.toLocaleString('en-US')} bills`,
        stafferNote: 'section_diffs · rows',
      }),
      countStat({
        key: 'policy-statements',
        label: 'Policy statements',
        value: sapCount,
        plainNote: 'White House statements that support or oppose a bill',
        stafferNote: 'administration_policy_statements · rows',
      }),
      {
        label: 'Most section changes',
        value: top ? billLabel(top.billId) : 'Not available',
        plainNote: top
          ? `${top.total.toLocaleString('en-US')} sections added, removed or edited`
          : 'No comparison of two full bill texts',
        scopeNote: 'Among comparisons of two full bill texts',
        stafferNote: 'section_diffs · added, modified and removed',
      },
      {
        label: 'Latest version date',
        value: latestDate ? formatUtcShortDate(latestDate) : 'Undated',
        asOfDate: latestDate || undefined,
        unitKind: 'date',
        plainNote: undated
          ? `${undated.toLocaleString('en-US')} comparisons lack a date for one or both versions.`
          : 'Most recent dated bill printing',
        stafferNote: 'section_diffs · latest version date',
      },
    ],
    comparisonChart: {
      id: 'bill-diffs-churn',
      title: 'Bills that changed the most between two versions',
      subtitle: `Sections added, removed or edited between two full bill texts. Each bill shows its largest change. ${amendmentNote}`,
      sourceTable: 'section_diffs',
      primarySeriesName: 'Sections changed',
      unit: 'count',
      points: makeBars(
        largestPerBill(fullText).map((p) => ({
          label: billLabel(p.billId),
          value: p.total,
          valueLabel: `${p.total.toLocaleString('en-US')} sections`,
          meta: [truncateText(titles.get(p.billId) ?? '', 60), p.transition]
            .filter(Boolean)
            .join(' · '),
          destination: billDestination(p.billId),
        }))
      ),
    },
    tables: [
      {
        id: 'bill-diffs-table',
        title: 'Largest changes between two bill versions',
        subtitle: `The ${Math.min(FULL_TEXT_ROWS, fullText.length)} largest changes between full bill texts, then the ${Math.min(AMENDMENT_ROWS, amendments.length)} largest with an amendment document.`,
        scopeNote: amendmentNote,
        sourceTable: 'section_diffs',
        columns: [
          { key: 'bill', label: 'Bill' },
          { key: 'title', label: 'Title' },
          { key: 'transition', label: 'Versions compared' },
          { key: 'compared', label: 'What was compared' },
          { key: 'added', label: 'Added', align: 'right', mono: true },
          { key: 'modified', label: 'Edited', align: 'right', mono: true },
          { key: 'removed', label: 'Removed', align: 'right', mono: true },
          { key: 'date', label: 'Version dates', mono: true },
        ],
        rows: [...fullText.slice(0, FULL_TEXT_ROWS), ...amendments.slice(0, AMENDMENT_ROWS)].map(
          (pair, idx) => toPairRow(pair, idx, titles)
        ),
      },
    ],
  };
}

async function readBillTitles(
  ctx: ExtendedInsightContext,
  billIds: string[]
): Promise<Map<string, string>> {
  try {
    const { rows } = await readRowsByRowGroupKey(ctx.manifest, 'congress_bills', 'bill_id', billIds, [
      'bill_id',
      'title',
    ]);
    ctx.sources.add('congress_bills', 'Titles of the bills listed on this page');
    return new Map(rows.map((r) => [str(r.bill_id), str(r.title)] as const).filter(([, t]) => t));
  } catch (err) {
    // Titles are an aid. Without them the rows still name each bill by number.
    logDegradedRead('bill-diffs-insight', 'congress_bills titles', err);
    return new Map();
  }
}

export async function buildBillDiffsInsight(
  ctx: ExtendedInsightContext
): Promise<InsightDashboard> {
  const saps = ctx.count('administration_policy_statements');
  const diffs = await ctx.read(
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
  );
  const titles = await readBillTitles(ctx, billsToName(diffs));
  return transformBillDiffs(
    ctx.base,
    ctx.releaseId,
    ctx.updatedDate,
    diffs,
    saps.totalRows,
    titles
  );
}
