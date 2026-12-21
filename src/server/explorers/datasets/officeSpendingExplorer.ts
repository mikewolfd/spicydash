import type { DashboardExplorerTab } from '../../../types/entities.ts';
import { asNumber as n, asString as s } from '../../../utils/civicPrimitives.ts';
import { normalizeDisplayName } from '../../../utils/displayNormalization.ts';
import { warnEmpty } from '../../logger.ts';
import {
  fmtExplorerUsd,
  readExplorerSliceRows,
  topFilterOptions,
  type ExplorerDataset,
  type ExplorerLoaderContext,
  type ExplorerRow,
} from '../explorerCore.ts';

const OFFICE_SPENDING_TABS: DashboardExplorerTab[] = [
  { id: 'reports', label: 'House committee reports', sourceTable: 'house_activity_reports' },
  { id: 'senate', label: 'Senate office disbursements', sourceTable: 'senate_expenditures' },
  { id: 'allowances', label: 'House allowance pages', sourceTable: 'house_allowance_summary_pages' },
];

function extractSenateMaxAmount(amountsCol: unknown): number {
  let best = 0;
  const walk = (node: unknown) => {
    if (!node) return;
    if (Array.isArray(node)) {
      for (const item of node) walk(item);
    } else if (typeof node === 'object') {
      const rec = node as Record<string, unknown>;
      if (rec.amount !== undefined && rec.amount !== null) {
        const v = Number(rec.amount);
        if (Number.isFinite(v) && Math.abs(v) > Math.abs(best)) best = v;
      }
    }
  };
  walk(amountsCol);
  return best;
}

export function transformSenateExpenditureRows(
  raw: Record<string, unknown>[]
): ExplorerRow[] {
  const cleanCellText = (val: unknown): string =>
    String(val ?? '').replace(/\s+/g, ' ').trim();
  return raw
    .filter((r) => s(r.row_kind).toLowerCase() !== 'header')
    .map((r, i) => {
      const cellArr = Array.isArray(r.cells)
        ? (r.cells as unknown[]).map(cleanCellText).filter(Boolean)
        : [];
      const rawOffice =
        cleanCellText(r.office) ||
        cleanCellText(r.section_heading) ||
        cleanCellText(r.appropriation_title) ||
        cellArr[0] ||
        '';
      const rawAccount =
        cleanCellText(r.account_title) ||
        cleanCellText(r.appropriation_title) ||
        cellArr[0] ||
        '';
      const amt = extractSenateMaxAmount(r.amounts);
      return { r, i, rawOffice, rawAccount, amt };
    })
    .filter((x) => (x.rawOffice || x.rawAccount) && (x.amt !== 0 || x.rawAccount.length >= 4))
    .sort((a, b) => Math.abs(b.amt) - Math.abs(a.amt))
    .map(({ r, i, rawOffice, rawAccount, amt }) => {
      const office = normalizeDisplayName(rawOffice || rawAccount || 'Senate office');
      const account = normalizeDisplayName(rawAccount || rawOffice || 'Office account');
      const yr = s(r.funding_year) || s(r.period_end).slice(0, 4);
      const pkg = s(r.package_id);
      const period =
        [s(r.period_start).slice(0, 10), s(r.period_end).slice(0, 10)].filter(Boolean).join(' to ') ||
        yr ||
        '—';
      return {
        id: `sen-disb-${pkg || i}-${i}`,
        _filterVal: yr || 'Other',
        cells: {
          office,
          account,
          amount: amt !== 0 ? fmtExplorerUsd(Math.abs(amt)) : '—',
          period,
          page: s(r.printed_page) ? `Page ${s(r.printed_page)}` : '—',
        },
        cellHrefs: pkg
          ? {
              office: {
                url: `https://www.govinfo.gov/app/details/${encodeURIComponent(pkg)}`,
                label: `Open ${pkg} on GovInfo.gov`,
                external: true,
              },
            }
          : undefined,
        sortValues: { amount: amt, year: n(yr) },
      };
    });
}

export function transformHouseAllowanceRows(
  raw: Record<string, unknown>[]
): ExplorerRow[] {
  return raw
    .sort(
      (a, b) =>
        (n(b.record_count) > 0 ? 1 : 0) - (n(a.record_count) > 0 ? 1 : 0) ||
        s(b.report_period_end).localeCompare(s(a.report_period_end)) ||
        n(b.record_count) - n(a.record_count)
    )
    .map((r, i) => {
      const yr = s(r.report_year);
      const url = s(r.source_url);
      return {
        id: `house-all-${i}`,
        _filterVal: yr || 'Other',
        cells: {
          period:
            [s(r.report_period_start).slice(0, 10), s(r.report_period_end).slice(0, 10)]
              .filter(Boolean)
              .join(' to ') || yr,
          page: `Page ${s(r.printed_page, String(i + 1))}`,
          records: n(r.record_count).toLocaleString('en-US'),
          year: yr || '—',
        },
        cellHrefs: url.startsWith('http')
          ? { period: { url, label: 'Open House Statement of Disbursements', external: true } }
          : undefined,
        sortValues: { records: n(r.record_count), year: n(r.report_year) },
      };
    });
}

export function transformHouseActivityReportRows(
  raw: Record<string, unknown>[]
): ExplorerRow[] {
  return raw
    .sort((a, b) => s(b.date_issued).localeCompare(s(a.date_issued)))
    .map((r, i) => {
      const committee = s(r.committee_name || r.title);
      const code = s(r.committee_system_code);
      const cong = s(r.congress);
      return {
        id: `house-act-${s(r.package_id) || i}`,
        _filterVal: cong ? `${cong}th Congress` : 'Other',
        cells: {
          committee: committee || 'House committee',
          title: s(r.title),
          congress: cong ? `${cong}th` : '—',
          bills: n(r.associated_bill_count).toLocaleString('en-US'),
          laws: n(r.associated_law_count).toLocaleString('en-US'),
          date: s(r.date_issued).slice(0, 10) || '—',
        },
        cellDestinations: code
          ? { committee: { kind: 'archetype', archetype: 'congressional-committee', key: code } }
          : undefined,
        sortValues: { bills: n(r.associated_bill_count), laws: n(r.associated_law_count) },
      };
    });
}

export async function loadOfficeSpendingExplorer(
  ctx: ExplorerLoaderContext
): Promise<ExplorerDataset> {
  const activeTab = OFFICE_SPENDING_TABS.some((t) => t.id === ctx.requestedTab)
    ? ctx.requestedTab!
    : 'reports';

  if (activeTab === 'senate') {
    const raw = await readExplorerSliceRows(
      ctx.manifest,
      'senate_expenditures',
      ['package_id', 'office', 'appropriation_title', 'account_title', 'section_heading', 'row_kind', 'period_start', 'period_end', 'funding_year', 'amounts', 'cells', 'printed_page'],
      2000,
      3500
    ).catch(warnEmpty('dashboardExplorer', 'slice'));
    const rows = transformSenateExpenditureRows(raw);
    return {
      title: 'Explore congressional office spending and committee reports',
      subtitle: 'Published Report of the Secretary of the Senate expenditure accounts and appropriation totals.',
      searchPlaceholder: 'Search senator office, committee, appropriation, or account…',
      sourceTable: 'senate_expenditures',
      tabs: OFFICE_SPENDING_TABS,
      activeTab,
      filterLabel: 'Funding year',
      filterOptions: topFilterOptions(rows.map((r) => r._filterVal || '')),
      sourceTotalRows: ctx.tableCount('senate_expenditures'),
      scannedRows: raw.length,
      columns: [
        { key: 'office', label: 'Senate office or committee' },
        { key: 'account', label: 'Account or appropriation' },
        { key: 'amount', label: 'Amount', align: 'right', mono: true },
        { key: 'period', label: 'Reporting period', mono: true },
        { key: 'page', label: 'Page', mono: true },
      ],
      rows,
    };
  }

  if (activeTab === 'allowances') {
    const raw = await readExplorerSliceRows(
      ctx.manifest,
      'house_allowance_summary_pages',
      ['package_id', 'report_year', 'report_period_start', 'report_period_end', 'printed_page', 'record_count', 'source_url'],
      1100,
      1200
    ).catch(warnEmpty('dashboardExplorer', 'slice'));
    const rows = transformHouseAllowanceRows(raw);
    return {
      title: 'Explore congressional office spending and committee reports',
      subtitle: 'Indexed pages from the U.S. House Statement of Disbursements allowance summaries.',
      searchPlaceholder: 'Search year or reporting period…',
      sourceTable: 'house_allowance_summary_pages',
      tabs: OFFICE_SPENDING_TABS,
      activeTab,
      filterLabel: 'Report year',
      filterOptions: topFilterOptions(rows.map((r) => r._filterVal || '')),
      sourceTotalRows: ctx.tableCount('house_allowance_summary_pages'),
      scannedRows: raw.length,
      columns: [
        { key: 'period', label: 'Reporting period' },
        { key: 'page', label: 'Printed page', mono: true },
        { key: 'records', label: 'Extracted lines', align: 'right', mono: true },
        { key: 'year', label: 'Year', align: 'right', mono: true },
      ],
      rows,
    };
  }

  const raw = await readExplorerSliceRows(
    ctx.manifest,
    'house_activity_reports',
    ['package_id', 'congress', 'title', 'committee_name', 'committee_system_code', 'date_issued', 'associated_bill_count', 'associated_law_count'],
    200,
    300
  ).catch(warnEmpty('dashboardExplorer', 'slice'));
  const rows = transformHouseActivityReportRows(raw);
  return {
    title: 'Explore congressional office spending and committee reports',
    subtitle: 'Biennial House committee oversight and legislative activity reports.',
    searchPlaceholder: 'Search committee name or report title…',
    sourceTable: 'house_activity_reports',
    tabs: OFFICE_SPENDING_TABS,
    activeTab,
    filterLabel: 'Congress',
    filterOptions: topFilterOptions(rows.map((r) => r._filterVal || '')),
    sourceTotalRows: ctx.tableCount('house_activity_reports'),
    scannedRows: raw.length,
    columns: [
      { key: 'committee', label: 'Committee' },
      { key: 'title', label: 'Report title' },
      { key: 'congress', label: 'Congress', mono: true },
      { key: 'bills', label: 'Bills', align: 'right', mono: true },
      { key: 'laws', label: 'Laws', align: 'right', mono: true },
      { key: 'date', label: 'Issued', mono: true },
    ],
    rows,
  };
}
