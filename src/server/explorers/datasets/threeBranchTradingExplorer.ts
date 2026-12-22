import type { DashboardExplorerTab } from '../../../types/entities.ts';
import { asString as s } from '../../../utils/civicPrimitives.ts';
import {
  normalizeDisplayName,
} from '../../../utils/displayNormalization.ts';
import {
  formatStockAction,
} from '../../../utils/civicLabelFormatters.ts';
import type { CivicDestination } from '../../../types/navigation.ts';
import { getMultiCatalogData } from '../../graph/graphStore.ts';
import { warnEmpty } from '../../logger.ts';
import {
  readExplorerSliceRows,
  topFilterOptions,
  type ExplorerDataset,
  type ExplorerLoaderContext,
  type ExplorerRow,
} from '../explorerCore.ts';
import {
  getExplorerEntityLookup,
  type ExplorerEntityLookup,
} from '../explorerEntityLinking.ts';

const TRADING_TABS: DashboardExplorerTab[] = [
  { id: 'senate', label: 'Senate stock trades', sourceTable: 'senate_disclosure_transactions' },
  { id: 'house', label: 'House stock trades', sourceTable: 'house_disclosure_transactions' },
  { id: 'executive', label: 'Executive branch trades', sourceTable: 'executive_disclosure_transactions' },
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
  return 'Executive branch';
}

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

function parseHouseDistrict(raw: string): { state?: string; district?: string } {
  const cleaned = raw.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
  const m = cleaned.match(/^([A-Z]{2})(\d{1,2}|AL)?$/);
  if (!m) return {};
  const district = !m[2] || m[2] === 'AL' ? undefined : String(Number(m[2]));
  return { state: m[1], ...(district !== undefined ? { district } : {}) };
}

function compareTradeDatesIso(rawA: unknown, rawB: unknown): number {
  const maxDate = `${new Date().getUTCFullYear() + 1}-12-31`;
  const a = parseTradeDateToIso(rawA);
  const b = parseTradeDateToIso(rawB);
  const aValid = a && a <= maxDate ? 1 : 0;
  const bValid = b && b <= maxDate ? 1 : 0;
  if (bValid !== aValid) return bValid - aValid;
  return b.localeCompare(a);
}

export function transformHouseTradeExplorerRows(
  txRows: Record<string, unknown>[],
  repRows: Record<string, unknown>[],
  lookup?: Pick<ExplorerEntityLookup, 'resolveMember'>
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
  return [...txRows]
    .sort((a, b) => compareTradeDatesIso(a.transaction_date_raw, b.transaction_date_raw))
    .map((r, i) => {
      const rep = repMap.get(s(r.report_id));
      const filer = rep?.filer || 'House filer';
      const action = formatStockAction(s(r.action_raw, 'Transaction'));
      const url = s(r.source_uri) || rep?.url || '';
      const dist = rep?.district || '';
      const isoDate = parseTradeDateToIso(r.transaction_date_raw);
      const cellDestinations: Record<string, CivicDestination> = {};
      if (dist) {
        cellDestinations.district = { kind: 'archetype', archetype: 'place-district', key: dist };
      }
      if (lookup && rep?.filer) {
        const ctx = {
          ...parseHouseDistrict(dist),
          ...(isoDate ? { date: isoDate } : {}),
        };
        const memberDest = lookup.resolveMember(rep.filer, ctx);
        if (memberDest) cellDestinations.filer = memberDest;
      }
      return {
        id: `h-tx-${s(r.transaction_id) || i}`,
        _filterVal: action,
        cells: {
          filer,
          district: dist || '—',
          asset: s(r.asset_raw, 'Asset'),
          action,
          amount: s(r.amount_raw, '—'),
          date: isoDate || s(r.transaction_date_raw).slice(0, 10) || '—',
        },
        ...(Object.keys(cellDestinations).length > 0 ? { cellDestinations } : {}),
        cellHrefs: url.startsWith('http')
          ? { asset: { url, label: 'Open House Clerk disclosure PDF', external: true } }
          : undefined,
        sortValues: { date: isoDate || s(r.transaction_date_raw) },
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
  return [...txRows]
    .sort((a, b) =>
      parseTradeDateToIso(b.transaction_date_raw).localeCompare(
        parseTradeDateToIso(a.transaction_date_raw)
      )
    )
    .map((r, i) => {
      const fil = filMap.get(s(r.filing_id));
      const ttype = formatStockAction(s(r.transaction_type_raw, 'Transaction'));
      const url = s(r.source_url) || fil?.url || '';
      const isoDate = parseTradeDateToIso(r.transaction_date_raw);
      return {
        id: `ex-tx-${s(r.transaction_id) || i}`,
        _filterVal: fil?.agency || ttype,
        cells: {
          official: fil?.official || 'Executive official',
          agency: fil?.agency || 'Executive branch',
          asset: s(r.description_raw, 'Asset'),
          type: ttype,
          amount: s(r.amount_raw, '—'),
          date: isoDate || s(r.transaction_date_raw).slice(0, 10) || '—',
        },
        cellSubtext: fil?.position ? { official: fil.position } : undefined,
        cellHrefs: url.startsWith('http')
          ? { official: { url, label: 'Open OGE Form 278-T', external: true } }
          : undefined,
        sortValues: { date: isoDate || s(r.transaction_date_raw) },
      };
    });
}

export function transformSenateTradeExplorerRows(
  txRows: Record<string, unknown>[],
  repRows: Record<string, unknown>[],
  lookup?: Pick<ExplorerEntityLookup, 'resolveMember'>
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
  return [...txRows]
    .sort((a, b) =>
      parseTradeDateToIso(b.transaction_date).localeCompare(
        parseTradeDateToIso(a.transaction_date)
      )
    )
    .map((r, i) => {
      const rep = repMap.get(s(r.report_id));
      const senator = rep?.senator || 'U.S. Senator';
      const txType = normalizeDisplayName(s(r.transaction_type, 'Transaction'));
      const ticker = s(r.ticker);
      const url = s(r.source_url) || rep?.url || '';
      const isoDate = parseTradeDateToIso(r.transaction_date);
      const cellDestinations: Record<string, CivicDestination> = {};
      if (lookup && rep?.senator) {
        const memberDest = lookup.resolveMember(
          rep.senator,
          isoDate ? { date: isoDate } : undefined
        );
        if (memberDest) cellDestinations.senator = memberDest;
      }
      return {
        id: `s-tx-${s(r.report_id)}-${s(r.row_number) || i}`,
        _filterVal: txType,
        cells: {
          senator,
          asset: ticker && ticker !== '--' ? `${s(r.asset_name)} (${ticker})` : s(r.asset_name),
          type: txType,
          owner: s(r.owner, 'Self'),
          amount: s(r.amount_raw, '—'),
          date: isoDate || s(r.transaction_date).slice(0, 10) || '—',
        },
        ...(Object.keys(cellDestinations).length > 0 ? { cellDestinations } : {}),
        cellHrefs: url.startsWith('http')
          ? { asset: { url, label: 'Open Senate eFD filing', external: true } }
          : undefined,
        sortValues: { date: isoDate || s(r.transaction_date) },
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
    const [txRows, repRows, multi] = await Promise.all([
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
      getMultiCatalogData(),
    ]);
    const rows = transformHouseTradeExplorerRows(txRows, repRows, getExplorerEntityLookup(multi));
    return {
      title: 'Explore official stock trades across three branches',
      subtitle: 'House STOCK Act periodic transaction reports joined with member filer names and districts.',
      searchPlaceholder: 'Search representative name, ticker, stock, or state (e.g. NVDA, CA)…',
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
        { key: 'asset', label: 'Asset or security' },
        { key: 'action', label: 'Action' },
        { key: 'amount', label: 'Amount range', align: 'right', mono: true },
        { key: 'date', label: 'Trade date', mono: true },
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
      title: 'Explore official stock trades across three branches',
      subtitle: 'Executive Branch OGE Form 278-T transactions joined with senior official names and agencies.',
      searchPlaceholder: 'Search official name, agency, or asset…',
      sourceTable: 'executive_disclosure_transactions',
      tabs: TRADING_TABS,
      activeTab,
      filterLabel: 'Agency',
      filterOptions: topFilterOptions(rows.map((r) => r._filterVal || '')),
      sourceTotalRows: ctx.tableCount('executive_disclosure_transactions'),
      scannedRows: txRows.length,
      columns: [
        { key: 'official', label: 'Senior official' },
        { key: 'agency', label: 'Agency' },
        { key: 'asset', label: 'Asset description' },
        { key: 'type', label: 'Type' },
        { key: 'amount', label: 'Amount range', align: 'right', mono: true },
        { key: 'date', label: 'Date', mono: true },
      ],
      rows,
    };
  }

  const [txRows, repRows, multi] = await Promise.all([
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
    getMultiCatalogData(),
  ]);
  const rows = transformSenateTradeExplorerRows(txRows, repRows, getExplorerEntityLookup(multi));
  return {
    title: 'Explore official stock trades across three branches',
    subtitle: 'Senate eFD periodic transaction reports joined with Senator names and filing links.',
    searchPlaceholder: 'Search senator name, company, ticker, or amount…',
    sourceTable: 'senate_disclosure_transactions',
    tabs: TRADING_TABS,
    activeTab,
    filterLabel: 'Transaction type',
    filterOptions: topFilterOptions(rows.map((r) => r._filterVal || '')),
    sourceTotalRows: ctx.tableCount('senate_disclosure_transactions'),
    scannedRows: txRows.length,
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
