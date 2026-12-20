import type { DashboardExplorerTab } from '../../../types/entities.ts';
import { asString as s } from '../../../utils/civicPrimitives.ts';
import {
  normalizeDisplayName,
} from '../../../utils/displayNormalization.ts';
import {
  formatStockAction,
} from '../../../utils/civicLabelFormatters.ts';
import { warnEmpty } from '../../logger.ts';
import {
  readExplorerSliceRows,
  topFilterOptions,
  type ExplorerDataset,
  type ExplorerLoaderContext,
  type ExplorerRow,
} from '../explorerCore.ts';

const TRADING_TABS: DashboardExplorerTab[] = [
  { id: 'senate', label: 'Senate Stock Trades', sourceTable: 'senate_disclosure_transactions' },
  { id: 'house', label: 'House Stock Trades', sourceTable: 'house_disclosure_transactions' },
  { id: 'executive', label: 'Executive Branch Trades', sourceTable: 'executive_disclosure_transactions' },
];

function inferExecutiveAgencyFromPosition(pos: string, official: string): string {
  const p = pos.toLowerCase();
  if (
    p.includes('president') ||
    official.toLowerCase().includes('biden') ||
    official.toLowerCase().includes('harris') ||
    official.toLowerCase().includes('trump')
  ) {
    return 'Executive Office of the President';
  }
  const secMatch = pos.match(/Secretary of (?:the )?(.+)/i);
  if (secMatch) return `Department of ${secMatch[1].trim()}`;
  if (p.includes('attorney general')) return 'Department of Justice';
  return 'Executive Branch';
}

export function transformHouseTradeExplorerRows(
  txRows: Record<string, unknown>[],
  repRows: Record<string, unknown>[]
): ExplorerRow[] {
  const repMap = new Map<string, { filer: string; district: string; url: string }>();
  for (const r of repRows) {
    const rid = s(r.report_id);
    if (!rid) continue;
    repMap.set(rid, {
      filer: normalizeDisplayName(s(r.filer_name_raw)),
      district: s(r.state_district_raw).toUpperCase(),
      url: s(r.source_uri),
    });
  }
  return txRows
    .sort((a, b) => s(b.transaction_date_raw).localeCompare(s(a.transaction_date_raw)))
    .map((r, i) => {
      const rep = repMap.get(s(r.report_id));
      const action = formatStockAction(s(r.action_raw, 'Transaction'));
      const url = s(r.source_uri) || rep?.url || '';
      const dist = rep?.district || '';
      return {
        id: `h-tx-${s(r.transaction_id) || i}`,
        _filterVal: action,
        cells: {
          filer: rep?.filer || 'House Filer',
          district: dist || '—',
          asset: s(r.asset_raw, 'Asset'),
          action,
          amount: s(r.amount_raw, '—'),
          date: s(r.transaction_date_raw).slice(0, 10) || '—',
        },
        cellDestinations: dist
          ? { district: { kind: 'archetype', archetype: 'place-district', key: dist } }
          : undefined,
        cellHrefs: url.startsWith('http')
          ? { filer: { url, label: 'Open House Clerk disclosure PDF', external: true } }
          : undefined,
        sortValues: { date: s(r.transaction_date_raw) },
      };
    });
}

export function transformExecutiveTradeExplorerRows(
  txRows: Record<string, unknown>[],
  filRows: Record<string, unknown>[]
): ExplorerRow[] {
  const filMap = new Map<string, { official: string; position: string; agency: string; url: string }>();
  for (const f of filRows) {
    const fid = s(f.filing_id);
    if (!fid) continue;
    const official = normalizeDisplayName(s(f.official_name));
    const position = s(f.position_raw);
    const agency =
      normalizeDisplayName(s(f.agency_raw)) || inferExecutiveAgencyFromPosition(position, official);
    filMap.set(fid, { official, position, agency, url: s(f.source_url) });
  }
  return txRows
    .sort((a, b) => s(b.transaction_date_raw).localeCompare(s(a.transaction_date_raw)))
    .map((r, i) => {
      const fil = filMap.get(s(r.filing_id));
      const ttype = formatStockAction(s(r.transaction_type_raw, 'Transaction'));
      const url = s(r.source_url) || fil?.url || '';
      return {
        id: `ex-tx-${s(r.transaction_id) || i}`,
        _filterVal: fil?.agency || ttype,
        cells: {
          official: fil?.official || 'Executive Official',
          agency: fil?.agency || 'Executive Branch',
          asset: s(r.description_raw, 'Asset'),
          type: ttype,
          amount: s(r.amount_raw, '—'),
          date: s(r.transaction_date_raw).slice(0, 10) || '—',
        },
        cellSubtext: fil?.position ? { official: fil.position } : undefined,
        cellHrefs: url.startsWith('http')
          ? { official: { url, label: 'Open OGE Form 278-T', external: true } }
          : undefined,
        sortValues: { date: s(r.transaction_date_raw) },
      };
    });
}

export function transformSenateTradeExplorerRows(
  txRows: Record<string, unknown>[],
  repRows: Record<string, unknown>[]
): ExplorerRow[] {
  const repMap = new Map<string, { senator: string; url: string }>();
  for (const r of repRows) {
    const rid = s(r.report_id);
    if (!rid) continue;
    const senator = normalizeDisplayName(
      `${s(r.first_name)} ${s(r.last_name)}`.trim() || s(r.filer_label)
    );
    repMap.set(rid, { senator, url: s(r.source_url) });
  }
  return txRows
    .sort((a, b) => s(b.transaction_date).localeCompare(s(a.transaction_date)))
    .map((r, i) => {
      const rep = repMap.get(s(r.report_id));
      const txType = normalizeDisplayName(s(r.transaction_type, 'Transaction'));
      const ticker = s(r.ticker);
      const url = s(r.source_url) || rep?.url || '';
      return {
        id: `s-tx-${s(r.report_id)}-${s(r.row_number) || i}`,
        _filterVal: txType,
        cells: {
          senator: rep?.senator || 'U.S. Senator',
          asset: ticker && ticker !== '--' ? `${s(r.asset_name)} (${ticker})` : s(r.asset_name),
          type: txType,
          owner: s(r.owner, 'Self'),
          amount: s(r.amount_raw, '—'),
          date: s(r.transaction_date).slice(0, 10) || '—',
        },
        cellHrefs: url.startsWith('http')
          ? { senator: { url, label: 'Open Senate eFD filing', external: true } }
          : undefined,
        sortValues: { date: s(r.transaction_date) },
      };
    });
}

export async function loadThreeBranchTradingExplorer(
  ctx: ExplorerLoaderContext
): Promise<ExplorerDataset> {
  const activeTab = TRADING_TABS.some((t) => t.id === ctx.requestedTab)
    ? ctx.requestedTab!
    : 'senate';

  if (activeTab === 'house') {
    const [txRows, repRows] = await Promise.all([
      readExplorerSliceRows(
        ctx.manifest,
        'house_disclosure_transactions',
        ['transaction_id', 'report_id', 'asset_raw', 'action_raw', 'transaction_date_raw', 'amount_raw', 'owner_raw', 'source_uri'],
        2000,
        3000
      ).catch(warnEmpty('dashboardExplorer', 'slice')),
      readExplorerSliceRows(
        ctx.manifest,
        'house_disclosure_reports',
        ['report_id', 'filer_name_raw', 'state_district_raw', 'signed_date_raw', 'source_uri'],
        8500,
        9000
      ).catch(warnEmpty('dashboardExplorer', 'slice')),
    ]);
    const rows = transformHouseTradeExplorerRows(txRows, repRows);
    return {
      title: 'Explore Official Stock Trades Across Three Branches',
      subtitle: 'House STOCK Act periodic transaction reports joined with member filer names and districts.',
      searchPlaceholder: 'Search Representative name, ticker, stock, or state (e.g. NVDA, CA)...',
      sourceTable: 'house_disclosure_transactions',
      tabs: TRADING_TABS,
      activeTab,
      filterLabel: 'Action',
      filterOptions: topFilterOptions(rows.map((r) => r._filterVal || '')),
      sourceTotalRows: ctx.tableCount('house_disclosure_transactions'),
      scannedRows: txRows.length,
      columns: [
        { key: 'filer', label: 'Representative' },
        { key: 'district', label: 'District', mono: true },
        { key: 'asset', label: 'Asset / Security' },
        { key: 'action', label: 'Action' },
        { key: 'amount', label: 'Amount Range', align: 'right', mono: true },
        { key: 'date', label: 'Trade Date', mono: true },
      ],
      rows,
    };
  }

  if (activeTab === 'executive') {
    const [txRows, filRows] = await Promise.all([
      readExplorerSliceRows(
        ctx.manifest,
        'executive_disclosure_transactions',
        ['transaction_id', 'filing_id', 'description_raw', 'transaction_type_raw', 'transaction_date_raw', 'amount_raw', 'source_url'],
        500,
        1000
      ).catch(warnEmpty('dashboardExplorer', 'slice')),
      readExplorerSliceRows(
        ctx.manifest,
        'executive_disclosure_filings',
        ['filing_id', 'official_name', 'position_raw', 'agency_raw', 'source_url'],
        100,
        200
      ).catch(warnEmpty('dashboardExplorer', 'slice')),
    ]);
    const rows = transformExecutiveTradeExplorerRows(txRows, filRows);
    return {
      title: 'Explore Official Stock Trades Across Three Branches',
      subtitle: 'Executive Branch OGE Form 278-T transactions joined with senior official names and agencies.',
      searchPlaceholder: 'Search official name, agency, or asset...',
      sourceTable: 'executive_disclosure_transactions',
      tabs: TRADING_TABS,
      activeTab,
      filterLabel: 'Agency',
      filterOptions: topFilterOptions(rows.map((r) => r._filterVal || '')),
      sourceTotalRows: ctx.tableCount('executive_disclosure_transactions'),
      scannedRows: txRows.length,
      columns: [
        { key: 'official', label: 'Senior Official' },
        { key: 'agency', label: 'Agency' },
        { key: 'asset', label: 'Asset Description' },
        { key: 'type', label: 'Type' },
        { key: 'amount', label: 'Amount Range', align: 'right', mono: true },
        { key: 'date', label: 'Date', mono: true },
      ],
      rows,
    };
  }

  const [txRows, repRows] = await Promise.all([
    readExplorerSliceRows(
      ctx.manifest,
      'senate_disclosure_transactions',
      ['report_id', 'row_number', 'transaction_date', 'asset_name', 'ticker', 'transaction_type', 'amount_raw', 'owner', 'source_url'],
      1200,
      2000
    ).catch(warnEmpty('dashboardExplorer', 'slice')),
    readExplorerSliceRows(
      ctx.manifest,
      'senate_disclosure_reports',
      ['report_id', 'first_name', 'last_name', 'filer_label', 'source_url'],
      300,
      500
    ).catch(warnEmpty('dashboardExplorer', 'slice')),
  ]);
  const rows = transformSenateTradeExplorerRows(txRows, repRows);
  return {
    title: 'Explore Official Stock Trades Across Three Branches',
    subtitle: 'Senate eFD periodic transaction reports joined with Senator names and filing links.',
    searchPlaceholder: 'Search Senator name, company, ticker, or amount...',
    sourceTable: 'senate_disclosure_transactions',
    tabs: TRADING_TABS,
    activeTab,
    filterLabel: 'Transaction Type',
    filterOptions: topFilterOptions(rows.map((r) => r._filterVal || '')),
    sourceTotalRows: ctx.tableCount('senate_disclosure_transactions'),
    scannedRows: txRows.length,
    columns: [
      { key: 'senator', label: 'Senator' },
      { key: 'asset', label: 'Asset & Ticker' },
      { key: 'type', label: 'Type' },
      { key: 'owner', label: 'Owner' },
      { key: 'amount', label: 'Amount Range', align: 'right', mono: true },
      { key: 'date', label: 'Trade Date', mono: true },
    ],
    rows,
  };
}
