import type { DashboardExplorerTab } from '../../../types/entities.ts';
import { asNumber as n, asString as s } from '../../../utils/civicPrimitives.ts';
import {
  normalizeDisplayName,
} from '../../../utils/displayNormalization.ts';
import {
  formatAdministrationTag,
} from '../../../utils/civicLabelFormatters.ts';
import { warnEmpty } from '../../logger.ts';
import {
  readExplorerSliceRows,
  topFilterOptions,
  type ExplorerDataset,
  type ExplorerLoaderContext,
  type ExplorerRow,
} from '../explorerCore.ts';

const EXEC_LEG_TABS: DashboardExplorerTab[] = [
  { id: 'orders', label: 'Executive orders', sourceTable: 'executive_order_observations' },
  { id: 'saps', label: 'White House bill statements (SAPs)', sourceTable: 'administration_policy_statements' },
];

export function transformPolicyStatementExplorerRows(
  raw: Record<string, unknown>[]
): ExplorerRow[] {
  return raw
    .filter((r) => s(r.document_title))
    .sort((a, b) => s(b.date_issued).localeCompare(s(a.date_issued)))
    .map((r, i) => {
      const admin = formatAdministrationTag(s(r.administration, 'Administration'));
      const url = s(r.archived_pdf_url);
      return {
        id: `sap-${s(r.statement_id) || i}`,
        _filterVal: admin,
        cells: {
          title: s(r.document_title),
          admin,
          congress: s(r.congress) ? `${s(r.congress)}th` : '—',
          date: s(r.date_issued).slice(0, 10) || '—',
        },
        cellHrefs: url.startsWith('http')
          ? { title: { url, label: 'Read official SAP PDF', external: true } }
          : undefined,
        sortValues: { date: s(r.date_issued) },
      };
    });
}

export function transformExecutiveOrderExplorerRows(
  raw: Record<string, unknown>[]
): ExplorerRow[] {
  return raw
    .filter((r) => s(r.title))
    .sort((a, b) => s(b.signing_date).localeCompare(s(a.signing_date)))
    .map((r, i) => {
      const eo = s(r.executive_order_number);
      const pres = normalizeDisplayName(s(r.president_name, 'President'));
      return {
        id: `eo-${eo || s(r.document_number) || i}`,
        _filterVal: pres,
        cells: {
          eo: eo ? `EO ${eo}` : s(r.document_number) || 'Order',
          title: s(r.title),
          president: pres,
          signed: s(r.signing_date).slice(0, 10) || '—',
        },
        cellDestinations:
          eo || s(r.document_number)
            ? {
                eo: { kind: 'archetype', archetype: 'executive-order', key: eo || s(r.document_number) },
                title: { kind: 'archetype', archetype: 'executive-order', key: eo || s(r.document_number) },
              }
            : undefined,
        sortValues: { signed: s(r.signing_date), eo: n(eo) },
      };
    });
}

export async function loadExecLegFrictionExplorer(
  ctx: ExplorerLoaderContext
): Promise<ExplorerDataset> {
  const activeTab = EXEC_LEG_TABS.some((t) => t.id === ctx.requestedTab)
    ? ctx.requestedTab!
    : 'orders';

  if (activeTab === 'saps') {
    const raw = await readExplorerSliceRows(
      ctx.manifest,
      'administration_policy_statements',
      ['statement_id', 'administration', 'congress', 'document_title', 'date_issued', 'archived_pdf_url'],
      2000,
      3000
    ).catch(warnEmpty('dashboardExplorer', 'slice'));
    const rows = transformPolicyStatementExplorerRows(raw);
    return {
      title: 'Explore executive orders and White House bill statements',
      subtitle: 'Official OMB Statements of Administration Policy announcing White House positions and veto threats on legislation.',
      searchPlaceholder: 'Search bill number, policy topic, or administration…',
      sourceTable: 'administration_policy_statements',
      tabs: EXEC_LEG_TABS,
      activeTab,
      filterLabel: 'Administration',
      filterOptions: topFilterOptions(rows.map((r) => r._filterVal || '')),
      sourceTotalRows: ctx.tableCount('administration_policy_statements'),
      scannedRows: raw.length,
      columns: [
        { key: 'title', label: 'Statement title and bill' },
        { key: 'admin', label: 'Administration' },
        { key: 'congress', label: 'Congress', mono: true },
        { key: 'date', label: 'Issued', mono: true },
      ],
      rows,
    };
  }

  const raw = await readExplorerSliceRows(
    ctx.manifest,
    'executive_order_observations',
    ['executive_order_number', 'document_number', 'title', 'president_name', 'signing_date'],
    1600,
    2000
  ).catch(warnEmpty('dashboardExplorer', 'slice'));
  const rows = transformExecutiveOrderExplorerRows(raw);
  return {
    title: 'Explore executive orders and White House bill statements',
    subtitle: 'Full searchable archive of Presidential Executive Orders — click any order to read full text and legal references.',
    searchPlaceholder: 'Search EO number, title, topic, or President…',
    sourceTable: 'executive_order_observations',
    tabs: EXEC_LEG_TABS,
    activeTab,
    filterLabel: 'President',
    filterOptions: topFilterOptions(rows.map((r) => r._filterVal || '')),
    sourceTotalRows: ctx.tableCount('executive_order_observations'),
    scannedRows: raw.length,
    columns: [
      { key: 'eo', label: 'Order number', mono: true },
      { key: 'title', label: 'Executive order title' },
      { key: 'president', label: 'President' },
      { key: 'signed', label: 'Signed date', mono: true },
    ],
    rows,
  };
}
