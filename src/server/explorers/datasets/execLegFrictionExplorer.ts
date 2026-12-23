import type { DashboardExplorerTab } from '../../../types/entities.ts';
import {
  asOptionalNumber,
  asString as s,
  formatOrdinal,
  formatUtcShortDate,
} from '../../../utils/civicPrimitives.ts';
import {
  normalizeDisplayName,
} from '../../../utils/displayNormalization.ts';
import {
  formatAdministrationTag,
} from '../../../utils/civicLabelFormatters.ts';
import {
  readExplorerSliceRows,
  reportedSortValues,
  topFilterOptions,
  type ExplorerDataset,
  type ExplorerLoaderContext,
  type ExplorerRow,
} from '../explorerCore.ts';
import { NOT_REPORTED } from '../../reportedText.ts';

export const EXEC_LEG_TABS: DashboardExplorerTab[] = [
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
      const admin = s(r.administration) ? formatAdministrationTag(s(r.administration)) : NOT_REPORTED;
      const url = s(r.archived_pdf_url);
      return {
        id: `sap-${s(r.statement_id) || i}`,
        _filterVal: admin,
        cells: {
          title: s(r.document_title),
          admin,
          congress: s(r.congress) ? formatOrdinal(s(r.congress)) : NOT_REPORTED,
          date: s(r.date_issued).slice(0, 10) || NOT_REPORTED,
        },
        cellHrefs: url.startsWith('http')
          ? { title: { url, label: 'Read the White House statement (PDF)', external: true } }
          : undefined,
        sortValues: reportedSortValues({
          date: s(r.date_issued),
          congress: asOptionalNumber(r.congress),
        }),
      };
    });
}

/** One row per order number. Corrections and reprints are on the order's own page. */
export function transformExecutiveOrderExplorerRows(
  raw: Record<string, unknown>[]
): ExplorerRow[] {
  const documentByOrder = new Map<string, Record<string, unknown>>();
  for (const r of raw) {
    const number = s(r.executive_order_number);
    if (!number) continue;
    const known = documentByOrder.get(number);
    if (!known || !s(known.title) || /^correction/i.test(s(known.title))) documentByOrder.set(number, r);
  }
  return [...documentByOrder.values()]
    .sort((a, b) => s(b.signing_date).localeCompare(s(a.signing_date)))
    .map((r) => {
      const eo = s(r.executive_order_number);
      const pres = s(r.president_name) ? normalizeDisplayName(s(r.president_name)) : NOT_REPORTED;
      return {
        id: `eo-${eo}`,
        _filterVal: pres,
        cells: {
          eo: `EO ${eo}`,
          title: s(r.title, NOT_REPORTED),
          president: pres,
          signed: s(r.signing_date).slice(0, 10) || NOT_REPORTED,
        },
        cellDestinations: {
          eo: { kind: 'archetype', archetype: 'executive-order', key: eo },
          title: { kind: 'archetype', archetype: 'executive-order', key: eo },
        },
        sortValues: reportedSortValues({
          signed: s(r.signing_date),
          // Amended numbers such as "12958-A" keep their place next to the base number.
          eo: Number.parseInt(eo, 10) || null,
        }),
      };
    });
}

/** States the first signing date in the data and how many other documents the list leaves out. */
export function describeExecutiveOrderCoverage(rows: ExplorerRow[], documentCount: number): string {
  const first = formatUtcShortDate(
    rows.map((r) => r.sortValues?.signed).filter((d): d is string => typeof d === 'string').sort()[0]
  );
  const span = first ? `Presidential executive orders signed since ${first}` : 'Presidential executive orders';
  const leftOut = documentCount - rows.length;
  const extra =
    leftOut > 0
      ? ` The list leaves out ${leftOut.toLocaleString('en-US')} ${leftOut === 1 ? 'correction or reprint' : 'corrections and reprints'}.`
      : '';
  return `${span}, each listed once.${extra} Select any order to read its text and legal references.`;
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
    );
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
    ['executive_order_number', 'title', 'president_name', 'signing_date'],
    1600,
    2000
  );
  const rows = transformExecutiveOrderExplorerRows(raw);
  return {
    title: 'Explore executive orders and White House bill statements',
    subtitle: describeExecutiveOrderCoverage(rows, raw.length),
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
