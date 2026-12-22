import type { DashboardExplorerTab } from '../../../types/entities.ts';
import type { CivicDestination } from '../../../types/navigation.ts';
import { asString as s } from '../../../utils/civicPrimitives.ts';
import { formatStockAction } from '../../../utils/civicLabelFormatters.ts';
import { normalizeDisplayName } from '../../../utils/displayNormalization.ts';
import { getMultiCatalogData } from '../../graph/graphStore.ts';
import {
  topFilterOptions,
  type ExplorerDataset,
  type ExplorerLoaderContext,
  type ExplorerRow,
} from '../explorerCore.ts';
import { readWholeTable, sortKeyOrEmpty } from './explorerDatasetHelpers.ts';
import { createMemberSeatLookup, resolveHouseFiler, type MemberLookup } from '../../memberSeatLookup.ts';
import { NOT_REPORTED } from '../../reportedText.ts';

const TRADING_TABS: DashboardExplorerTab[] = [
  { id: 'senate', label: 'Senate stock trades', sourceTable: 'senate_disclosure_transactions' },
  { id: 'house', label: 'House stock trades', sourceTable: 'house_disclosure_transactions' },
  { id: 'executive', label: 'Executive branch trades', sourceTable: 'executive_disclosure_transactions' },
];

export function parseTradeDateToIso(raw: unknown): string {
  const txt = s(raw).trim();
  if (!txt) return '';
  const iso = txt.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (iso) {
    return `${iso[1]}-${iso[2].padStart(2, '0')}-${iso[3].padStart(2, '0')}`;
  }
  const us = txt.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (us) {
    return `${us[3]}-${us[1].padStart(2, '0')}-${us[2].padStart(2, '0')}`;
  }
  const usShort = txt.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2})$/);
  if (usShort) {
    const yr = Number(usShort[3]);
    const fullYr = yr >= 70 ? 1900 + yr : 2000 + yr;
    return `${fullYr}-${usShort[1].padStart(2, '0')}-${usShort[2].padStart(2, '0')}`;
  }
  return '';
}

interface TradeDate {
  /** What the reader sees: the date, or the filer's own text when it cannot be a real date. */
  text: string;
  /** Empty when the date is missing or impossible, so such rows sort last. */
  sortKey: string;
}

/**
 * Reads a trade date. Filers mistype dates ("2220", or a day after they signed the form), and a
 * trade cannot be later than the report about it, or than today when the report has no date.
 */
function readTradeDate(raw: unknown, filedOn = ''): TradeDate {
  const iso = parseTradeDateToIso(raw);
  const latest = filedOn || new Date().toISOString().slice(0, 10);
  if (iso && iso <= latest) return { text: iso, sortKey: iso };
  const filed = s(raw);
  return { text: filed ? `${filed} (as filed)` : NOT_REPORTED, sortKey: '' };
}

function newestTradeFirst(a: ExplorerRow, b: ExplorerRow): number {
  return String(b.sortValues?.date ?? '').localeCompare(String(a.sortValues?.date ?? ''));
}

function describeAction(raw: unknown): string {
  return s(raw) ? formatStockAction(s(raw)) : NOT_REPORTED;
}

/** Links a filer by the seat held on the filing date; if that finds no one, on the trade date. */
function linkMember(
  lookup: MemberLookup | undefined,
  name: string,
  seat: { state?: string; district?: string },
  dates: string[]
): CivicDestination | undefined {
  if (!lookup || !name) return undefined;
  for (const date of dates) {
    const destination = date ? lookup.resolveMember(name, { ...seat, date }) : undefined;
    if (destination) return destination;
  }
  return undefined;
}

function sourceLink(cell: string, url: string, label: string): Pick<ExplorerRow, 'cellHrefs'> {
  return url.startsWith('http') ? { cellHrefs: { [cell]: { url, label, external: true } } } : {};
}

/** The member behind each House report, found once per report from its seat and dates. */
function resolveHouseFilers(
  txRows: Record<string, unknown>[],
  reports: ReadonlyMap<string, Record<string, unknown>>,
  lookup: MemberLookup | undefined
): Map<string, CivicDestination> {
  const found = new Map<string, CivicDestination>();
  if (!lookup) return found;
  const tradeDates = new Map<string, Set<string>>();
  for (const tx of txRows) {
    const id = s(tx.report_id);
    const filedOn = parseTradeDateToIso(reports.get(id)?.signed_date_raw);
    const { sortKey } = readTradeDate(tx.transaction_date_raw, filedOn);
    tradeDates.set(id, (tradeDates.get(id) ?? new Set()).add(sortKey));
  }
  for (const [id, dates] of tradeDates) {
    const report = reports.get(id);
    const member = resolveHouseFiler(lookup, {
      name: normalizeDisplayName(s(report?.filer_name_raw)),
      stateDistrict: s(report?.state_district_raw),
      filedOn: parseTradeDateToIso(report?.signed_date_raw),
      tradeDates: dates,
    });
    if (member) found.set(id, member);
  }
  return found;
}

export function transformHouseTradeExplorerRows(
  txRows: Record<string, unknown>[],
  repRows: Record<string, unknown>[],
  lookup?: MemberLookup
): ExplorerRow[] {
  const reports = new Map(repRows.map((r) => [s(r.report_id), r]));
  const memberByReport = resolveHouseFilers(txRows, reports, lookup);
  return txRows
    .map((r, i): ExplorerRow => {
      const report = reports.get(s(r.report_id));
      const filer = normalizeDisplayName(s(report?.filer_name_raw));
      const district = s(report?.state_district_raw).toUpperCase();
      const action = describeAction(r.action_raw);
      const filedOn = parseTradeDateToIso(report?.signed_date_raw);
      const date = readTradeDate(r.transaction_date_raw, filedOn);
      const member = memberByReport.get(s(r.report_id));
      return {
        id: `h-tx-${s(r.transaction_id) || i}`,
        _filterVal: action,
        cells: {
          filer: filer || NOT_REPORTED,
          district: district || NOT_REPORTED,
          asset: s(r.asset_raw) || NOT_REPORTED,
          action,
          amount: s(r.amount_raw) || NOT_REPORTED,
          date: date.text,
        },
        cellDestinations: {
          ...(district ? { district: { kind: 'archetype', archetype: 'place-district', key: district } } : {}),
          ...(member ? { filer: member } : {}),
        },
        ...sourceLink('asset', s(r.source_uri) || s(report?.source_uri), 'Open the House disclosure (PDF)'),
        sortValues: { date: date.sortKey, amount: sortKeyOrEmpty(r.amount_lower_usd) },
      };
    })
    .sort(newestTradeFirst);
}

export function transformExecutiveTradeExplorerRows(
  txRows: Record<string, unknown>[],
  filRows: Record<string, unknown>[]
): ExplorerRow[] {
  const filings = new Map(filRows.map((f) => [s(f.filing_id), f]));
  return txRows
    .map((r, i): ExplorerRow => {
      const filing = filings.get(s(r.filing_id));
      const official = normalizeDisplayName(s(filing?.official_name)) || NOT_REPORTED;
      const date = readTradeDate(r.transaction_date_raw);
      const form = s(r.form_type);
      return {
        id: `ex-tx-${s(r.transaction_id) || i}`,
        _filterVal: official,
        cells: {
          official,
          position: s(filing?.position_raw) || NOT_REPORTED,
          agency: normalizeDisplayName(s(filing?.agency_raw)) || NOT_REPORTED,
          asset: s(r.description_raw) || NOT_REPORTED,
          type: describeAction(r.transaction_type_raw),
          amount: s(r.amount_raw) || NOT_REPORTED,
          date: date.text,
        },
        ...sourceLink(
          'official',
          s(r.source_url) || s(filing?.source_url),
          form ? `Open the filed disclosure (OGE Form ${form})` : 'Open the filed disclosure'
        ),
        sortValues: { date: date.sortKey, amount: sortKeyOrEmpty(r.amount_lower) },
      };
    })
    .sort(newestTradeFirst);
}

export function transformSenateTradeExplorerRows(
  txRows: Record<string, unknown>[],
  repRows: Record<string, unknown>[],
  lookup?: MemberLookup
): ExplorerRow[] {
  const reports = new Map(repRows.map((r) => [s(r.report_id), r]));
  return txRows
    .map((r, i): ExplorerRow => {
      const report = reports.get(s(r.report_id));
      const filedName = `${s(report?.first_name)} ${s(report?.last_name)}`.trim() || s(report?.filer_label);
      const senator = normalizeDisplayName(filedName);
      const type = normalizeDisplayName(s(r.transaction_type)) || NOT_REPORTED;
      const ticker = s(r.ticker);
      const hasTicker = Boolean(ticker) && ticker !== '--';
      const asset = s(r.asset_name) || NOT_REPORTED;
      const filedOn = parseTradeDateToIso(report?.report_date);
      const date = readTradeDate(r.transaction_date, filedOn);
      const member = linkMember(lookup, filedName, {}, [filedOn, date.sortKey]);
      return {
        id: `s-tx-${s(r.report_id)}-${s(r.row_number) || i}`,
        _filterVal: type,
        ...(hasTicker ? { _extraFilterVals: [ticker] } : {}),
        cells: {
          senator: senator || NOT_REPORTED,
          asset: hasTicker ? `${asset} (${ticker})` : asset,
          type,
          owner: s(r.owner) || NOT_REPORTED,
          amount: s(r.amount_raw) || NOT_REPORTED,
          date: date.text,
        },
        ...(member ? { cellDestinations: { senator: member } } : {}),
        ...sourceLink('asset', s(r.source_url) || s(report?.source_url), 'Open the Senate disclosure'),
        sortValues: { date: date.sortKey, amount: sortKeyOrEmpty(r.amount_lower_usd) },
      };
    })
    .sort(newestTradeFirst);
}

const EXPLORER_TITLE = 'Explore official stock trades across three branches';

/** Tells the reader how many filed reports have no trades in the table because the source could not read them. */
function unreadReportsNote(reports: Record<string, unknown>[], isUnread: (r: Record<string, unknown>) => boolean) {
  const unread = reports.filter(isUnread).length;
  return unread > 0
    ? {
        scopeNote: `${unread.toLocaleString('en-US')} of ${reports.length.toLocaleString('en-US')} reports could not be read by computer. Their trades are missing here.`,
      }
    : {};
}

async function loadHouseTradesTab(ctx: ExplorerLoaderContext): Promise<ExplorerDataset> {
  const [txRows, repRows, multi] = await Promise.all([
    readWholeTable(ctx, 'house_disclosure_transactions', [
      'transaction_id',
      'report_id',
      'asset_raw',
      'action_raw',
      'transaction_date_raw',
      'amount_raw',
      'amount_lower_usd',
      'source_uri',
    ]),
    readWholeTable(ctx, 'house_disclosure_reports', [
      'report_id',
      'filer_name_raw',
      'state_district_raw',
      'signed_date_raw',
      'source_uri',
      'extraction_status',
    ]),
    getMultiCatalogData(),
  ]);
  const rows = transformHouseTradeExplorerRows(txRows, repRows, createMemberSeatLookup(multi, 'House'));
  return {
    title: EXPLORER_TITLE,
    subtitle: 'Trades that House members reported under the STOCK Act, newest first. Amounts are the ranges on the form.',
    searchPlaceholder: 'Search representative name, ticker, stock, or state (e.g. NVDA, CA)…',
    sourceTable: 'house_disclosure_transactions',
    tabs: TRADING_TABS,
    activeTab: 'house',
    filterLabel: 'Action',
    filterOptions: topFilterOptions(rows.map((r) => r._filterVal || '')),
    sourceTotalRows: ctx.tableCount('house_disclosure_transactions'),
    scannedRows: txRows.length,
    ...unreadReportsNote(repRows, (r) => s(r.extraction_status) === 'refused'),
    columns: [
      { key: 'filer', label: 'Representative' },
      { key: 'district', label: 'District', mono: true },
      { key: 'asset', label: 'Asset or security' },
      { key: 'action', label: 'Action' },
      { key: 'amount', label: 'Amount range', align: 'right', mono: true },
      { key: 'date', label: 'Trade date', mono: true },
    ],
    rows,
  };
}

async function loadExecutiveTradesTab(ctx: ExplorerLoaderContext): Promise<ExplorerDataset> {
  const [txRows, filRows] = await Promise.all([
    readWholeTable(ctx, 'executive_disclosure_transactions', [
      'transaction_id',
      'filing_id',
      'form_type',
      'description_raw',
      'transaction_type_raw',
      'transaction_date_raw',
      'amount_raw',
      'amount_lower',
      'source_url',
    ]),
    readWholeTable(ctx, 'executive_disclosure_filings', [
      'filing_id',
      'official_name',
      'position_raw',
      'agency_raw',
      'source_url',
    ]),
  ]);
  const rows = transformExecutiveTradeExplorerRows(txRows, filRows);
  const officials = new Set(rows.map((r) => r.cells.official)).size;
  return {
    title: EXPLORER_TITLE,
    subtitle: 'Trades listed on the public financial disclosures of a few senior executive branch officials.',
    searchPlaceholder: 'Search official name, agency, or asset…',
    sourceTable: 'executive_disclosure_transactions',
    tabs: TRADING_TABS,
    activeTab: 'executive',
    filterLabel: 'Official',
    filterOptions: topFilterOptions(rows.map((r) => r._filterVal || '')),
    sourceTotalRows: ctx.tableCount('executive_disclosure_transactions'),
    scannedRows: txRows.length,
    scopeNote: `Selected filings only: trades of ${officials.toLocaleString('en-US')} ${officials === 1 ? 'official' : 'officials'}. This is not a full list for the executive branch.`,
    columns: [
      { key: 'official', label: 'Senior official' },
      { key: 'position', label: 'Position' },
      { key: 'agency', label: 'Agency' },
      { key: 'asset', label: 'Asset description' },
      { key: 'type', label: 'Type' },
      { key: 'amount', label: 'Amount range', align: 'right', mono: true },
      { key: 'date', label: 'Date', mono: true },
    ],
    rows,
  };
}

async function loadSenateTradesTab(ctx: ExplorerLoaderContext): Promise<ExplorerDataset> {
  const [txRows, repRows, multi] = await Promise.all([
    readWholeTable(ctx, 'senate_disclosure_transactions', [
      'filing_year',
      'report_id',
      'row_number',
      'transaction_date',
      'asset_name',
      'ticker',
      'transaction_type',
      'amount_raw',
      'amount_lower_usd',
      'owner',
      'source_url',
    ]),
    readWholeTable(ctx, 'senate_disclosure_reports', [
      'report_id',
      'first_name',
      'last_name',
      'filer_label',
      'report_date',
      'source_url',
      'parse_status',
    ]),
    getMultiCatalogData(),
  ]);
  const rows = transformSenateTradeExplorerRows(txRows, repRows, createMemberSeatLookup(multi, 'Senate'));
  const filingYears = Array.from(new Set(txRows.map((r) => s(r.filing_year)).filter(Boolean))).sort();
  return {
    title: EXPLORER_TITLE,
    subtitle: `Trades that senators reported under the STOCK Act in ${filingYears.join(', ')}, newest first. Amounts are the ranges on the form.`,
    searchPlaceholder: 'Search senator name, company, ticker, or amount…',
    sourceTable: 'senate_disclosure_transactions',
    tabs: TRADING_TABS,
    activeTab: 'senate',
    filterLabel: 'Transaction type',
    filterOptions: topFilterOptions(rows.map((r) => r._filterVal || '')),
    sourceTotalRows: ctx.tableCount('senate_disclosure_transactions'),
    scannedRows: txRows.length,
    ...unreadReportsNote(repRows, (r) => s(r.parse_status) !== 'parsed'),
    columns: [
      { key: 'senator', label: 'Senator' },
      { key: 'asset', label: 'Asset and ticker' },
      { key: 'type', label: 'Type' },
      { key: 'owner', label: 'Owner' },
      { key: 'amount', label: 'Amount range', align: 'right', mono: true },
      { key: 'date', label: 'Trade date', mono: true },
    ],
    rows,
  };
}

export async function loadThreeBranchTradingExplorer(
  ctx: ExplorerLoaderContext
): Promise<ExplorerDataset> {
  if (ctx.requestedTab === 'house') return loadHouseTradesTab(ctx);
  if (ctx.requestedTab === 'executive') return loadExecutiveTradesTab(ctx);
  return loadSenateTradesTab(ctx);
}
