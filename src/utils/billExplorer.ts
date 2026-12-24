/** The table of bills and resolutions: search, order and rows. The browser runs it on the published list. */
import type { DashboardExplorerFilterOption } from '../types/entities.ts';
import {
  formatBillIdLabel,
  formatCongressFilter,
  formatCongressSession,
} from './civicPrimitives.ts';
import {
  compareSortKeys,
  pageRange,
  type DashboardExploreParams,
  type ExplorerRow,
} from './explorerRows.ts';
import { composeCongressBillUrl } from './officialUrlComposer.ts';

const TITLE_MISSING = 'Title not reported';

export interface CongressBill {
  billId: string;
  congress: number;
  subjects: string[];
  policyArea: string;
  title: string;
  sponsor: string;
  latestActionDate: string;
}

/** The bills that CI publishes for the table. */
export interface PublishedBills {
  bills: CongressBill[];
  filterOptions: DashboardExplorerFilterOption[];
}

export function congressOf(billId: string): number {
  return Number(billId.split('-')[0]);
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

const searchedTextOf = (bill: CongressBill): string =>
  [bill.billId, formatBillIdLabel(bill.billId), bill.title, bill.sponsor, bill.policyArea, ...bill.subjects].join(' ').toLowerCase();

const billNumberOf = (bill: CongressBill): string => bill.billId.replace(/^\d+-|-/g, '');

/**
 * Bills as rows of a table that is cut into blocks. What the search compares exactly (a subject, a
 * number, an ID) and the Congress are filter values, with their kind before them.
 */
export function billRowsForBlocks(index: PublishedBills): ExplorerRow[] {
  return matchCongressBills(index, undefined, undefined).map((bill) => ({
    ...toCongressBillRow(bill),
    _filterVal: `congress:${bill.congress}`,
    _extraFilterVals: [
      `number:${billNumberOf(bill)}`,
      ...new Set([bill.billId, bill.policyArea, ...bill.subjects].filter(Boolean).map((text) => `exact:${text.toLowerCase()}`)),
    ],
    _searchBlob: searchedTextOf(bill),
  }));
}

/** The same rules as `matchCongressBills`, for rows cut into blocks. */
export function billQuestion({ query, filter }: Pick<DashboardExploreParams, 'query' | 'filter'>) {
  const { text, exactSubject, billNumber } = parseBillQuery(query);
  const congress = filter && filter !== 'all' ? filter.match(/\d+/)?.[0] : undefined;
  const exact = exactSubject ? `exact:${exactSubject}` : billNumber ? `number:${billNumber}` : '';
  return {
    filters: [congress ? `congress:${congress}` : '', exact].filter(Boolean),
    words: exact ? '' : text,
    /** Rows with this value come first, and are found even if the words are not. */
    first: exact || !text ? undefined : `exact:${text}`,
  };
}

/** Bills that fit the search text and the Congress filter, best and newest first. */
export function matchCongressBills(
  index: PublishedBills,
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
      if (billNumberOf(bill) === billNumber) matches.push({ bill, exact: 1 });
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
    const searched = searchedTextOf(bill);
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
    sortValues: {
      congress: bill.congress,
      ...(bill.latestActionDate ? { action: bill.latestActionDate } : {}),
    },
  };
}


/** One page of matching bills, and all of them for a download, in the requested order. */
export function selectCongressBills(index: PublishedBills, params: DashboardExploreParams) {
  const matches = sortCongressBills(
    matchCongressBills(index, params.query, params.filter),
    params.sort,
    params.dir
  );
  const { start, end, ...page } = pageRange(matches.length, params);
  return {
    ...page,
    // Written only when read: a page needs 25 rows, a download all of them.
    get matchingRows() {
      return matches.map(toCongressBillRow);
    },
    pageRows: matches.slice(start, end).map(toCongressBillRow),
  };
}
