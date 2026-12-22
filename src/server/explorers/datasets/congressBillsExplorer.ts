import type {
  DashboardExplorerFilterOption,
  DashboardExplorerTab,
} from '../../../types/entities.ts';
import { asString as s } from '../../../utils/civicPrimitives.ts';
import { normalizeDisplayName } from '../../../utils/displayNormalization.ts';
import { composeCongressBillUrl } from '../../../utils/officialUrlComposer.ts';
import { TtlCache } from '../../../utils/ttlCache.ts';
import { readBoundedParquetSlice } from '../../core/parquetSlice.ts';
import { getLiveManifest } from '../../manifestService.ts';
import {
  formatBillIdLabel,
  formatCongressFilter,
  formatCongressSession,
} from '../../topics.ts';
import {
  compareSortKeys,
  reportedSortValues,
  type DashboardExploreParams,
  type ExplorerDataset,
  type ExplorerManifest,
  type ExplorerRow,
} from '../explorerCore.ts';

export const BILL_TABS: DashboardExplorerTab[] = [
  { id: 'diffs', label: 'Bill version comparisons', sourceTable: 'section_diffs' },
  { id: 'sections', label: 'Section-level changes', sourceTable: 'section_diff_items' },
  { id: 'bills', label: 'Bills and resolutions', sourceTable: 'bill_subjects' },
];

/** Titles are read from the start of the bill table; searching all of them waits for the search engine. */
const TITLED_BILL_ROWS = 32_000;
const SUBJECT_ROWS = 250_000;
const MAX_DOWNLOAD_ROWS = 20_000;
const TITLE_MISSING = 'Title not loaded; open the bill to read it';

export interface CongressBill {
  billId: string;
  congress: number;
  subjects: string[];
  policyArea: string;
  title: string;
  sponsor: string;
  latestActionDate: string;
}

export interface CongressBillIndex {
  bills: CongressBill[];
  titledCount: number;
  filterOptions: DashboardExplorerFilterOption[];
}

function congressOf(billId: string): number {
  return Number(billId.split('-')[0]);
}

function readSubjects(raw: unknown): string[] {
  return Array.isArray(raw) ? [...new Set(raw.map((x) => s(x)).filter(Boolean))] : [];
}

/** One entry per bill, joined by bill ID from the subject table and the bill table. */
export function indexCongressBills(
  subjectRows: Record<string, unknown>[],
  billRows: Record<string, unknown>[]
): CongressBillIndex {
  const byId = new Map<string, CongressBill>();
  const entryFor = (row: Record<string, unknown>): CongressBill | null => {
    const billId = s(row.bill_id);
    if (!Number.isInteger(congressOf(billId)) || !billId) return null;
    let bill = byId.get(billId);
    if (!bill) {
      bill = {
        billId,
        congress: congressOf(billId),
        subjects: [],
        policyArea: '',
        title: '',
        sponsor: '',
        latestActionDate: '',
      };
      byId.set(billId, bill);
    }
    bill.policyArea ||= s(row.policy_area);
    return bill;
  };

  for (const row of subjectRows) {
    const bill = entryFor(row);
    if (bill && bill.subjects.length === 0) bill.subjects = readSubjects(row.subjects);
  }
  for (const row of billRows) {
    const bill = entryFor(row);
    if (!bill) continue;
    bill.title ||= s(row.title);
    bill.sponsor ||= s(row.sponsor_full_name) ? normalizeDisplayName(s(row.sponsor_full_name)) : '';
    bill.latestActionDate ||= s(row.latest_action_date).slice(0, 10);
  }

  const bills = [...byId.values()];
  const perCongress = new Map<number, number>();
  for (const { congress } of bills) perCongress.set(congress, (perCongress.get(congress) ?? 0) + 1);
  return {
    bills,
    titledCount: bills.filter((b) => b.title).length,
    filterOptions: [...perCongress]
      .sort(([a], [b]) => b - a)
      .map(([congress, count]) => ({
        value: formatCongressFilter(congress),
        label: formatCongressSession(congress),
        count,
      })),
  };
}

/** Reads `subject:"Medicare"` (that subject exactly) and "H.R. 1" (that number in any Congress). */
function parseBillQuery(raw: string | undefined) {
  const text = (raw ?? '').trim().toLowerCase();
  const number = text.replace(/[^a-z0-9]+/g, '');
  return {
    text,
    exactSubject: text.match(/^subject:\s*"?(.+?)"?$/)?.[1] ?? '',
    billNumber: /^(?:hr|s|hjres|sjres|hconres|sconres|hres|sres)\d+$/.test(number) ? number : '',
  };
}

/** Bills that fit the search text and the Congress filter, best and newest first. */
export function matchCongressBills(
  index: CongressBillIndex,
  queryRaw: string | undefined,
  filterRaw: string | undefined
): CongressBill[] {
  const { text, exactSubject, billNumber } = parseBillQuery(queryRaw);
  const terms = text.split(/\s+/).filter(Boolean);
  const congressText = filterRaw && filterRaw !== 'all' ? filterRaw.match(/\d+/)?.[0] : undefined;
  const hasSubject = (bill: CongressBill, subject: string): boolean =>
    bill.policyArea.toLowerCase() === subject || bill.subjects.some((x) => x.toLowerCase() === subject);

  const matches: { bill: CongressBill; exact: number }[] = [];
  for (const bill of index.bills) {
    if (congressText && bill.congress !== Number(congressText)) continue;
    if (exactSubject) {
      if (hasSubject(bill, exactSubject)) matches.push({ bill, exact: 1 });
      continue;
    }
    if (billNumber) {
      if (bill.billId.replace(/^\d+-|-/g, '') === billNumber) matches.push({ bill, exact: 1 });
      continue;
    }
    if (terms.length === 0) {
      matches.push({ bill, exact: 0 });
      continue;
    }
    if (bill.billId === text || hasSubject(bill, text)) {
      matches.push({ bill, exact: 1 });
      continue;
    }
    const searched = [
      bill.billId,
      formatBillIdLabel(bill.billId),
      bill.title,
      bill.sponsor,
      bill.policyArea,
      ...bill.subjects,
    ]
      .join(' ')
      .toLowerCase();
    if (terms.every((t) => searched.includes(t))) matches.push({ bill, exact: 0 });
  }
  return matches
    .sort(
      (a, b) =>
        b.exact - a.exact ||
        b.bill.congress - a.bill.congress ||
        b.bill.latestActionDate.localeCompare(a.bill.latestActionDate) ||
        b.bill.billId.localeCompare(a.bill.billId)
    )
    .map((m) => m.bill);
}

const BILL_SORT_VALUES: Record<string, (bill: CongressBill) => string | number> = {
  bill: (b) => formatBillIdLabel(b.billId),
  title: (b) => b.title,
  congress: (b) => b.congress,
  subjects: (b) => b.subjects[0] ?? b.policyArea,
  action: (b) => b.latestActionDate,
};

/** Sorts every match, before any page or download limit is applied. */
export function sortCongressBills(
  bills: CongressBill[],
  sort: string | undefined,
  dir: 'asc' | 'desc' | undefined
): CongressBill[] {
  const valueOf = sort ? BILL_SORT_VALUES[sort] : undefined;
  if (!valueOf) return bills;
  return bills
    .map((bill) => ({ bill, key: valueOf(bill) || null }))
    .sort((a, b) => compareSortKeys(a.key, b.key, dir === 'asc' ? 'asc' : 'desc'))
    .map(({ bill }) => bill);
}

export function toCongressBillRow(bill: CongressBill): ExplorerRow {
  const label = formatBillIdLabel(bill.billId);
  const official = composeCongressBillUrl(bill.billId);
  const destination = {
    kind: 'archetype' as const,
    archetype: 'bill-diff' as const,
    key: bill.billId,
    label: `Open bill profile for ${label}`,
  };
  return {
    id: `bill-${bill.billId}`,
    _filterVal: formatCongressFilter(bill.congress),
    cells: {
      bill: label,
      title: bill.title || TITLE_MISSING,
      congress: formatCongressSession(bill.congress),
      subjects: bill.subjects.slice(0, 3).join(' · ') || bill.policyArea || 'Not reported',
      action: bill.latestActionDate || (official ? 'Congress.gov' : 'Not reported'),
    },
    cellSubtext: bill.sponsor ? { title: `Sponsor: ${bill.sponsor}` } : undefined,
    cellDestinations: { bill: destination, title: destination },
    cellHrefs:
      !bill.latestActionDate && official
        ? { action: { url: official.url, label: official.label, external: true } }
        : undefined,
    sortValues: reportedSortValues({ congress: bill.congress, action: bill.latestActionDate }),
  };
}

/** The bill rows that carry titles, sponsors and dates: the start of the bill table. */
export async function readTitledBillRows(
  manifest: ExplorerManifest
): Promise<Record<string, unknown>[]> {
  const res = await readBoundedParquetSlice(
    manifest,
    'congress_bills',
    ['bill_id', 'title', 'sponsor_full_name', 'latest_action_date', 'policy_area'],
    TITLED_BILL_ROWS,
    TITLED_BILL_ROWS,
    { fromHead: true }
  );
  return res.rows;
}

const BILL_INDEX_CACHE = new TtlCache<CongressBillIndex>({ ttlMs: 10 * 60 * 1000, maxEntries: 1 });

async function loadCongressBillIndex(manifest: ExplorerManifest & { releaseId: string }) {
  return BILL_INDEX_CACHE.getOrLoad(manifest.releaseId, async () => {
    const [subjects, titled] = await Promise.all([
      readBoundedParquetSlice(
        manifest,
        'bill_subjects',
        ['bill_id', 'policy_area', 'subjects'],
        SUBJECT_ROWS,
        SUBJECT_ROWS,
        { fromHead: true }
      ),
      readTitledBillRows(manifest),
    ]);
    return indexCongressBills(subjects.rows, titled);
  });
}

function describeBillCoverage(index: CongressBillIndex, totalBills: number): string | undefined {
  if (index.titledCount >= totalBills) return undefined;
  const count = (n: number) => n.toLocaleString('en-US');
  return `Bill numbers and subjects are searchable for ${count(index.bills.length)} of ${count(totalBills)} bills. Titles and sponsors are searchable for only ${count(index.titledCount)} of them, so a title search can miss a bill.`;
}

export function buildCongressBillsDataset(
  index: CongressBillIndex,
  bills: CongressBill[],
  totalBills: number
): ExplorerDataset {
  return {
    title: 'Explore congressional bills and resolutions',
    subtitle: 'Browse legislation by policy subject, bill number, or Congress. Select any bill to open its legislative profile.',
    searchPlaceholder: 'Search a policy subject or bill number (e.g. Medicare, H.R. 1, Energy)…',
    sourceTable: 'bill_subjects',
    tabs: BILL_TABS,
    activeTab: 'bills',
    filterLabel: 'Congress',
    filterOptions: index.filterOptions,
    sourceTotalRows: Math.max(totalBills, index.bills.length),
    scannedRows: index.bills.length,
    sliceOrder: 'first',
    scopeNote: describeBillCoverage(index, totalBills),
    columns: [
      { key: 'bill', label: 'Bill', mono: true },
      { key: 'title', label: 'Title and sponsor' },
      { key: 'congress', label: 'Congress' },
      { key: 'subjects', label: 'CRS subjects' },
      { key: 'action', label: 'Latest action', mono: true },
    ],
    rows: bills.map(toCongressBillRow),
  };
}

/** One page of matching bills, or up to the download limit, in the requested order. */
export async function loadCongressBillsPage(params: DashboardExploreParams, scope: 'page' | 'all') {
  const manifest = await getLiveManifest();
  const index = await loadCongressBillIndex(manifest);
  const matches = sortCongressBills(
    matchCongressBills(index, params.query, params.filter),
    params.sort,
    params.dir
  );
  const pageSize = Math.max(5, Math.min(100, params.pageSize ?? 25));
  const totalPages = Math.max(1, Math.ceil(matches.length / pageSize));
  const page = Math.max(1, Math.min(totalPages, params.page ?? 1));
  const selected =
    scope === 'all'
      ? matches.slice(0, MAX_DOWNLOAD_ROWS)
      : matches.slice((page - 1) * pageSize, page * pageSize);
  return {
    dataset: buildCongressBillsDataset(
      index,
      selected,
      manifest.tableRowCounts.congress_bills ?? index.bills.length
    ),
    totalRows: matches.length,
    page,
    pageSize,
    totalPages,
  };
}
