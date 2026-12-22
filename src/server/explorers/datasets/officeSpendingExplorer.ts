import type { DashboardExplorerTab } from '../../../types/entities.ts';
import {
  asNumber as n,
  asOptionalNumber,
  asString as s,
  formatCongressFilter,
  sanitizeExternalUrl,
} from '../../../utils/civicPrimitives.ts';
import { normalizeDisplayName } from '../../../utils/displayNormalization.ts';
import { readRowsByRowGroupKey } from '../../core/parquetSlice.ts';
import {
  topFilterOptions,
  type ExplorerDataset,
  type ExplorerLoaderContext,
  type ExplorerRow,
} from '../explorerCore.ts';
import {
  newestFirstFilterOptions,
  readWholeTable,
  sortDescendingBy,
  sortKeyOrEmpty,
} from './explorerDatasetHelpers.ts';
import { describeHouseSeat, parseHouseSeat } from '../../houseSeats.ts';
import { NOT_REPORTED, fmtReportedCount, fmtReportedUsd } from '../../reportedText.ts';

export const OFFICE_SPENDING_TABS: DashboardExplorerTab[] = [
  { id: 'spending', label: 'House office spending', sourceTable: 'house_disbursements_summary' },
  { id: 'allowances', label: 'House member office budgets', sourceTable: 'house_allowance_summary_values' },
  { id: 'senate', label: 'Senate spending by account', sourceTable: 'senate_financial_summary_values' },
  { id: 'reports', label: 'Committee activity reports', sourceTable: 'house_activity_reports' },
];

const EXPLORER_TITLE = 'Explore congressional office spending and committee reports';

type RawRow = Record<string, unknown>;

// --- House office spending -------------------------------------------------

type OfficeKind = 'Member office' | 'Member caucus' | 'Leadership, committee, or House-wide account';
const QUARTERS_IN_YEAR = 4;

interface OfficeTotals {
  office: string;
  kind: OfficeKind;
  total: number;
  staffPay: number;
  travel: number;
  rent: number;
  byCategory: Map<string, number>;
}

/** Says what most of the money went to, because names such as "Government Contributions" do not. */
function describeLargestCost({ byCategory }: OfficeTotals): string {
  let largest = '';
  let largestAmount = 0;
  for (const [category, amount] of byCategory) {
    if (category && amount > largestAmount) [largest, largestAmount] = [category, amount];
  }
  return largest ? `Largest cost: ${largest.toLowerCase()}` : '';
}

/** "2025 HON. NANCY PELOSI" and "FISCAL YEAR 2026 CLERK OF THE HOUSE" without the year in front. */
function officeName(rawOrganization: unknown): string {
  return s(rawOrganization)
    .replace(/^(?:fiscal year\s+)?\d{4}\s+/i, '')
    .replace(/^hon\.\s*/i, '');
}

/** Member offices and caucuses both spend from the members' expense program; only members are "HON.". */
function officeKind(r: RawRow): OfficeKind {
  const organization = s(r.organization);
  if (s(r.program).toUpperCase() !== 'OFFICIAL EXPENSES OF MEMBERS' && !/\bHON\./i.test(organization)) {
    return 'Leadership, committee, or House-wide account';
  }
  return /\bHON\./i.test(organization) && !/\bCAUCUS\b/i.test(organization) ? 'Member office' : 'Member caucus';
}

/** The latest year for which all four quarterly reports are in the source. */
export function latestCompleteYear(quarters: RawRow[]): number | null {
  const byYear = new Map<number, Set<number>>();
  for (const r of quarters) {
    const year = asOptionalNumber(r.report_year);
    const quarter = asOptionalNumber(r.report_quarter);
    if (year === null || quarter === null) continue;
    byYear.set(year, (byYear.get(year) ?? new Set()).add(quarter));
  }
  const complete = Array.from(byYear).filter(([, seen]) => seen.size === QUARTERS_IN_YEAR);
  return complete.length > 0 ? Math.max(...complete.map(([year]) => year)) : null;
}

/**
 * One row per House office for a calendar year: the sum of the amounts spent in each quarter.
 * Subtotal and total lines in the source repeat the same money, so only detail lines count.
 */
export function transformHouseOfficeSpendingRows(raw: RawRow[]): ExplorerRow[] {
  const byOffice = new Map<string, OfficeTotals>();
  for (const r of raw) {
    const office = officeName(r.organization);
    const amount = asOptionalNumber(r.qtd_amount);
    if (s(r.row_kind) !== 'summary' || !office || amount === null) continue;
    const cur = byOffice.get(office) ?? {
      office,
      kind: officeKind(r),
      total: 0,
      staffPay: 0,
      travel: 0,
      rent: 0,
      byCategory: new Map(),
    };
    cur.total += amount;
    const category = s(r.description).toUpperCase();
    cur.byCategory.set(category, (cur.byCategory.get(category) ?? 0) + amount);
    if (category === 'PERSONNEL COMPENSATION') cur.staffPay += amount;
    else if (category === 'TRAVEL') cur.travel += amount;
    else if (category.startsWith('RENT')) cur.rent += amount;
    byOffice.set(office, cur);
  }
  return Array.from(byOffice.values())
    .sort((a, b) => b.total - a.total)
    .map((o): ExplorerRow => ({
      id: `house-office-${o.office.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`,
      _filterVal: o.kind,
      cells: {
        office: normalizeDisplayName(o.office),
        kind: o.kind,
        total: fmtReportedUsd(o.total),
        staffPay: fmtReportedUsd(o.staffPay),
        travel: fmtReportedUsd(o.travel),
        rent: fmtReportedUsd(o.rent),
      },
      cellSubtext: { office: describeLargestCost(o) },
      sortValues: { total: o.total, staffPay: o.staffPay, travel: o.travel, rent: o.rent },
    }));
}

async function loadHouseOfficeSpendingTab(ctx: ExplorerLoaderContext): Promise<ExplorerDataset> {
  const quarters = await readWholeTable(ctx, 'house_disbursements_summary', ['report_year', 'report_quarter']);
  const year = latestCompleteYear(quarters);
  if (year === null) throw new Error('No complete year of House disbursements in the source table');
  // The quarterly files are split by period, so only the four files for this year are read in full.
  const { rows: raw } = await readRowsByRowGroupKey<RawRow>(
    ctx.manifest,
    'house_disbursements_summary',
    'report_year',
    [String(year)],
    ['report_year', 'row_kind', 'organization', 'program', 'description', 'qtd_amount']
  );
  const rows = transformHouseOfficeSpendingRows(raw);
  return {
    title: EXPLORER_TITLE,
    subtitle: `What each U.S. House office, and each account shared by the whole House, spent in ${year}, added up from the four quarterly Statements of Disbursements.`,
    searchPlaceholder: 'Search member, committee, or House office…',
    sourceTable: 'house_disbursements_summary',
    tabs: OFFICE_SPENDING_TABS,
    activeTab: 'spending',
    filterLabel: 'Type',
    filterOptions: topFilterOptions(rows.map((r) => r._filterVal || '')),
    sourceTotalRows: rows.length,
    scannedRows: rows.length,
    scopeNote: `Calendar year ${year} only. Refunds are subtracted.`,
    columns: [
      { key: 'office', label: 'Office or account' },
      { key: 'kind', label: 'Type' },
      { key: 'total', label: `Spent in ${year}`, align: 'right', mono: true },
      { key: 'staffPay', label: 'Staff pay', align: 'right', mono: true },
      { key: 'travel', label: 'Travel', align: 'right', mono: true },
      { key: 'rent', label: 'Rent, phones, and utilities', align: 'right', mono: true },
    ],
    rows,
  };
}

// --- House member office budgets --------------------------------------------

/**
 * One row per House seat and year. Every quarterly report prints the year's budgets again,
 * so the latest report for the seat is the one that counts.
 */
export function transformHouseAllowanceRows(raw: RawRow[]): ExplorerRow[] {
  const seen = new Set<string>();
  const rows: ExplorerRow[] = [];
  const latestFirst = sortDescendingBy(
    raw.filter((r) => s(r.value_name) === 'allowance_amount' && s(r.label)),
    (r) => `${s(r.allowance_year)}|${s(r.report_period_end)}`
  );
  for (const r of latestFirst) {
    const year = s(r.allowance_year);
    // A few budgets belong to a caucus and not to a seat, so they are kept by name.
    const place = parseHouseSeat(r.state_literal, r.district_literal);
    const seat = `${year}|${place?.key ?? s(r.label)}`;
    if (seen.has(seat)) continue;
    seen.add(seat);
    const amount = asOptionalNumber(r.value_decimal);
    const url = sanitizeExternalUrl(s(r.source_url));
    rows.push({
      id: `house-mra-${seat.replace(/[^a-z0-9]+/gi, '-')}`,
      _filterVal: year || NOT_REPORTED,
      cells: {
        member: normalizeDisplayName(s(r.label)),
        district: place ? describeHouseSeat(place.state, place.district) : 'Not a House seat',
        budget: fmtReportedUsd(amount),
        year: year || NOT_REPORTED,
      },
      ...(place
        ? { cellDestinations: { district: { kind: 'archetype' as const, archetype: 'place-district' as const, key: place.key } } }
        : {}),
      ...(url ? { cellHrefs: { year: { url, label: 'Open the House Statement of Disbursements (PDF)', external: true } } } : {}),
      sortValues: { budget: sortKeyOrEmpty(amount), year: n(year) },
    });
  }
  return rows;
}

async function loadHouseBudgetsTab(ctx: ExplorerLoaderContext): Promise<ExplorerDataset> {
  const raw = await readWholeTable(ctx, 'house_allowance_summary_values', [
    'label',
    'state_literal',
    'district_literal',
    'allowance_year',
    'report_period_end',
    'value_name',
    'value_decimal',
    'source_url',
  ]);
  const rows = transformHouseAllowanceRows(raw);
  return {
    title: EXPLORER_TITLE,
    subtitle:
      'The yearly budget each House member got to run an office: staff, travel, mail, and rent. This is the limit, not what was spent.',
    searchPlaceholder: 'Search member name, state, or district (e.g. TX-07)…',
    sourceTable: 'house_allowance_summary_values',
    tabs: OFFICE_SPENDING_TABS,
    activeTab: 'allowances',
    filterLabel: 'Year',
    filterOptions: newestFirstFilterOptions(rows.map((r) => r._filterVal || '')),
    sourceTotalRows: ctx.tableCount('house_allowance_summary_values'),
    scannedRows: raw.length,
    columns: [
      { key: 'member', label: 'House member' },
      { key: 'district', label: 'District', mono: true },
      { key: 'budget', label: 'Office budget', align: 'right', mono: true },
      { key: 'year', label: 'Year', align: 'right', mono: true },
    ],
    rows,
  };
}

// --- Senate spending by account ---------------------------------------------

interface SenateAccountPeriod {
  account: string;
  fundingYear: string;
  period: string;
  periodEnd: string;
  sourceUrl: string;
  values: Map<string, number | null>;
}

/** "X" marks money with no year limit in the Senate's report. */
function describeFundingYear(raw: string): string {
  if (/^X\b/i.test(raw)) return 'No year limit';
  return raw ? raw.replace('-', '–') : NOT_REPORTED;
}

/**
 * One row per Senate account, funding year and six-month report. The report prints money paid
 * out as a negative change to the balance, so spending is that number with its sign turned.
 */
export function transformSenateAccountRows(raw: RawRow[]): ExplorerRow[] {
  const byLine = new Map<string, SenateAccountPeriod>();
  for (const r of raw) {
    if (s(r.summary_kind) !== 'appropriation_summary' || s(r.row_kind) !== 'appropriation_funding_period') continue;
    const periodStart = s(r.summary_period_start);
    const periodEnd = s(r.summary_period_end);
    const account = s(r.appropriation_title);
    const fundingYear = s(r.funding_period_literal);
    // A report can be split into files that repeat the summary page; the same line counts once.
    const key = [periodEnd, account, fundingYear].join('|');
    const line = byLine.get(key) ?? {
      account,
      fundingYear: describeFundingYear(fundingYear),
      period: `${periodStart} to ${periodEnd}`,
      periodEnd,
      sourceUrl: s(r.source_url),
      values: new Map<string, number | null>(),
    };
    const name = s(r.value_name);
    if (!line.values.has(name)) line.values.set(name, asOptionalNumber(r.value_decimal));
    byLine.set(key, line);
  }
  return Array.from(byLine.values())
    .map((line) => {
      const netChange = line.values.get('net_expenditures') ?? null;
      return { line, spent: netChange === null ? null : 0 - netChange };
    })
    .sort(
      (a, b) =>
        b.line.periodEnd.localeCompare(a.line.periodEnd) ||
        (b.spent ?? -Infinity) - (a.spent ?? -Infinity)
    )
    .map(({ line, spent }, i): ExplorerRow => {
      const available = line.values.get('funds_available') ?? null;
      const balance = line.values.get('unexpended_balance') ?? null;
      const url = sanitizeExternalUrl(line.sourceUrl);
      return {
        id: `senate-account-${i}`,
        _filterVal: line.period,
        cells: {
          account: normalizeDisplayName(line.account) || NOT_REPORTED,
          spent: fmtReportedUsd(spent),
          available: fmtReportedUsd(available),
          balance: fmtReportedUsd(balance),
          fundingYear: line.fundingYear,
          period: line.period,
        },
        ...(url
          ? { cellHrefs: { period: { url, label: 'Open the Report of the Secretary of the Senate (PDF)', external: true } } }
          : {}),
        sortValues: {
          spent: sortKeyOrEmpty(spent),
          available: sortKeyOrEmpty(available),
          balance: sortKeyOrEmpty(balance),
          period: line.periodEnd,
        },
      };
    });
}

async function loadSenateAccountsTab(ctx: ExplorerLoaderContext): Promise<ExplorerDataset> {
  const raw = await readWholeTable(ctx, 'senate_financial_summary_values', [
    'summary_kind',
    'row_kind',
    'appropriation_title',
    'funding_period_literal',
    'summary_period_start',
    'summary_period_end',
    'value_name',
    'value_decimal',
    'source_url',
  ]);
  const rows = transformSenateAccountRows(raw);
  return {
    title: EXPLORER_TITLE,
    subtitle:
      'What the Senate spent from each of its accounts in each six-month Report of the Secretary of the Senate, beside the money available and the balance left.',
    searchPlaceholder: 'Search account (e.g. Senators’ office expenses, Sergeant at Arms)…',
    sourceTable: 'senate_financial_summary_values',
    tabs: OFFICE_SPENDING_TABS,
    activeTab: 'senate',
    filterLabel: 'Reporting period',
    filterOptions: newestFirstFilterOptions(rows.map((r) => r._filterVal || '')),
    sourceTotalRows: ctx.tableCount('senate_financial_summary_values'),
    scannedRows: raw.length,
    scopeNote: 'Totals by account only. Payments by single senators’ offices are not shown here.',
    columns: [
      { key: 'account', label: 'Senate account' },
      { key: 'spent', label: 'Spent in the period', align: 'right', mono: true },
      { key: 'available', label: 'Available at the start', align: 'right', mono: true },
      { key: 'balance', label: 'Left at the end', align: 'right', mono: true },
      { key: 'fundingYear', label: 'Funding year', mono: true },
      { key: 'period', label: 'Reporting period', mono: true },
    ],
    rows,
  };
}

// --- Committee activity reports ---------------------------------------------

function reportChamberLabel(systemCode: string): string {
  if (/^h/i.test(systemCode)) return 'House';
  if (/^s/i.test(systemCode)) return 'Senate';
  return /^j/i.test(systemCode) ? 'Joint' : NOT_REPORTED;
}

/** One row per published report: the source keeps every re-reading of the same report. */
export function transformCommitteeActivityReportRows(raw: RawRow[]): ExplorerRow[] {
  const latestByPackage = new Map<string, RawRow>();
  for (const r of sortDescendingBy(raw, (row) => s(row.last_modified))) {
    const packageId = s(r.package_id);
    if (packageId && !latestByPackage.has(packageId)) latestByPackage.set(packageId, r);
  }
  return sortDescendingBy(Array.from(latestByPackage.values()), (r) => s(r.date_issued)).map((r) => {
    const packageId = s(r.package_id);
    const code = s(r.committee_system_code);
    // A report is often printed in the next Congress, so the Congress it covers is the useful one.
    const congress = asOptionalNumber(r.covered_congress);
    const issued = s(r.date_issued).slice(0, 10);
    return {
      id: `committee-report-${packageId}`,
      _filterVal: congress === null ? NOT_REPORTED : formatCongressFilter(congress),
      cells: {
        committee: s(r.committee_name) || NOT_REPORTED,
        chamber: reportChamberLabel(code),
        title: normalizeDisplayName(s(r.title)) || NOT_REPORTED,
        congress: congress === null ? NOT_REPORTED : formatCongressFilter(congress),
        bills: fmtReportedCount(r.associated_bill_count),
        laws: fmtReportedCount(r.associated_law_count),
        date: issued || NOT_REPORTED,
      },
      ...(code
        ? { cellDestinations: { committee: { kind: 'archetype' as const, archetype: 'congressional-committee' as const, key: code } } }
        : {}),
      cellHrefs: {
        title: {
          url: `https://www.govinfo.gov/app/details/${encodeURIComponent(packageId)}`,
          label: 'Open the report on GovInfo.gov',
          external: true,
        },
      },
      sortValues: {
        bills: sortKeyOrEmpty(r.associated_bill_count),
        laws: sortKeyOrEmpty(r.associated_law_count),
        congress: sortKeyOrEmpty(congress),
        date: issued,
      },
    };
  });
}

async function loadCommitteeReportsTab(ctx: ExplorerLoaderContext): Promise<ExplorerDataset> {
  const raw = await readWholeTable(ctx, 'house_activity_reports', [
    'package_id',
    'covered_congress',
    'title',
    'committee_name',
    'committee_system_code',
    'date_issued',
    'last_modified',
    'associated_bill_count',
    'associated_law_count',
  ]);
  const rows = transformCommitteeActivityReportRows(raw);
  return {
    title: EXPLORER_TITLE,
    subtitle: 'Reports in which House and Senate committees sum up their own work for a Congress.',
    searchPlaceholder: 'Search committee name, chamber, or report title…',
    sourceTable: 'house_activity_reports',
    tabs: OFFICE_SPENDING_TABS,
    activeTab: 'reports',
    filterLabel: 'Congress covered',
    filterOptions: newestFirstFilterOptions(rows.map((r) => r._filterVal || '')),
    // The source repeats each report, so its row count is not a count of reports.
    sourceTotalRows: rows.length,
    scannedRows: rows.length,
    columns: [
      { key: 'committee', label: 'Committee' },
      { key: 'chamber', label: 'Chamber' },
      { key: 'title', label: 'Report title' },
      { key: 'congress', label: 'Congress covered' },
      { key: 'bills', label: 'Bills cited', align: 'right', mono: true },
      { key: 'laws', label: 'Laws cited', align: 'right', mono: true },
      { key: 'date', label: 'Issued', mono: true },
    ],
    rows,
  };
}

export async function loadOfficeSpendingExplorer(
  ctx: ExplorerLoaderContext
): Promise<ExplorerDataset> {
  if (ctx.requestedTab === 'allowances') return loadHouseBudgetsTab(ctx);
  if (ctx.requestedTab === 'senate') return loadSenateAccountsTab(ctx);
  if (ctx.requestedTab === 'reports') return loadCommitteeReportsTab(ctx);
  return loadHouseOfficeSpendingTab(ctx);
}
