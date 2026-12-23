import type { DashboardExplorerTab } from '../../../types/entities.ts';
import { congressOf, type CongressBill, type PublishedBills } from '../../../utils/billExplorer.ts';
import {
  asString as s,
  formatCongressFilter,
  formatCongressSession,
} from '../../../utils/civicPrimitives.ts';
import { normalizeDisplayName } from '../../../utils/displayNormalization.ts';
import { readFullTableColumns } from '../../core/parquetSlice.ts';
import type { ExplorerDataset, ExplorerManifest } from '../explorerCore.ts';

export const BILL_TABS: DashboardExplorerTab[] = [
  { id: 'diffs', label: 'Bill version comparisons', sourceTable: 'section_diffs' },
  { id: 'sections', label: 'Section-level changes', sourceTable: 'section_diff_items' },
  { id: 'bills', label: 'Bills and resolutions', sourceTable: 'congress_bills' },
];

/** The list travels to the reader's browser, so it holds the newest bills only. */
const TITLED_BILL_ROWS = 32_000;

function readSubjects(raw: unknown): string[] {
  return Array.isArray(raw) ? [...new Set(raw.map((x) => s(x)).filter(Boolean))] : [];
}

/** One entry per bill of the bill table, with the subjects of the subject table. */
export function indexCongressBills(
  subjectRows: Record<string, unknown>[],
  billRows: Record<string, unknown>[]
): PublishedBills {
  const byId = new Map<string, CongressBill>();
  for (const row of billRows) {
    const billId = s(row.bill_id);
    if (!billId || !Number.isInteger(congressOf(billId)) || byId.has(billId)) continue;
    byId.set(billId, {
      billId,
      congress: congressOf(billId),
      subjects: [],
      policyArea: s(row.policy_area),
      title: s(row.title),
      sponsor: s(row.sponsor_full_name) ? normalizeDisplayName(s(row.sponsor_full_name)) : '',
      latestActionDate: s(row.latest_action_date).slice(0, 10),
    });
  }
  for (const row of subjectRows) {
    const bill = byId.get(s(row.bill_id));
    if (!bill) continue;
    bill.policyArea ||= s(row.policy_area);
    if (bill.subjects.length === 0) bill.subjects = readSubjects(row.subjects);
  }

  const bills = [...byId.values()];
  const perCongress = new Map<number, number>();
  for (const { congress } of bills) perCongress.set(congress, (perCongress.get(congress) ?? 0) + 1);
  return {
    bills,
    filterOptions: [...perCongress]
      .sort(([a], [b]) => b - a)
      .map(([congress, count]) => ({
        value: formatCongressFilter(congress),
        label: formatCongressSession(congress),
        count,
      })),
  };
}

/** The rows with the latest action. The table is not in date order, so either end of it holds old bills. */
export function keepNewestBills(rows: readonly Record<string, unknown>[], limit = TITLED_BILL_ROWS) {
  const day = (row: Record<string, unknown>) => s(row.latest_action_date).slice(0, 10);
  return [...rows].sort((a, b) => day(b).localeCompare(day(a))).slice(0, limit);
}

/** The bills whose titles, sponsors and dates are loaded. */
export async function readTitledBillRows(manifest: ExplorerManifest) {
  const { rows, totalRows } = await readFullTableColumns(manifest, 'congress_bills', [
    'bill_id', 'title', 'sponsor_full_name', 'latest_action_date', 'policy_area',
  ]);
  const newest = keepNewestBills(rows);
  return { rows: newest, totalRows, sampled: newest.length < totalRows };
}

/** The newest bills with their subjects, for the browser to search. */
export async function loadPublishedBills(
  manifest: ExplorerManifest
): Promise<{ bills: PublishedBills; totalBills: number }> {
  const [subjects, titled] = await Promise.all([
    readFullTableColumns(manifest, 'bill_subjects', ['bill_id', 'policy_area', 'subjects']),
    readTitledBillRows(manifest),
  ]);
  const bills = indexCongressBills(subjects.rows, titled.rows);
  return { bills, totalBills: titled.sampled ? titled.totalRows : bills.bills.length };
}

export function buildCongressBillsDataset(bills: PublishedBills, totalBills: number): ExplorerDataset {
  const count = (n: number) => n.toLocaleString('en-US');
  return {
    title: 'Explore congressional bills and resolutions',
    subtitle: 'Browse legislation by title, sponsor, policy subject, bill number, or Congress. Select any bill to open its legislative profile.',
    searchPlaceholder: 'Search a title, sponsor, subject or bill number (e.g. Medicare, H.R. 1)…',
    sourceTable: 'congress_bills',
    tabs: BILL_TABS,
    activeTab: 'bills',
    filterLabel: 'Congress',
    filterOptions: bills.filterOptions,
    sourceTotalRows: totalBills,
    scannedRows: bills.bills.length,
    sliceOrder: 'most_recent',
    scopeNote:
      bills.bills.length < totalBills
        ? `This table holds the ${count(bills.bills.length)} bills with the latest action, of ${count(totalBills)} in all`
        : undefined,
    columns: [
      { key: 'bill', label: 'Bill', mono: true },
      { key: 'title', label: 'Title and sponsor' },
      { key: 'congress', label: 'Congress' },
      { key: 'subjects', label: 'CRS subjects' },
      { key: 'action', label: 'Latest action', mono: true },
    ],
    rows: [],
  };
}
