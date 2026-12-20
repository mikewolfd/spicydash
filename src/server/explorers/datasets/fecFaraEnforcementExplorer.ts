import type { DashboardExplorerTab } from '../../../types/entities.ts';
import { asString as s } from '../../../utils/civicPrimitives.ts';
import {
  normalizeDisplayName,
} from '../../../utils/displayNormalization.ts';
import {
  formatFecMatterType,
} from '../../../utils/civicLabelFormatters.ts';
import { warnEmpty } from '../../logger.ts';
import {
  readExplorerSliceRows,
  topFilterOptions,
  type ExplorerDataset,
  type ExplorerLoaderContext,
  type ExplorerRow,
} from '../explorerCore.ts';

const ENFORCEMENT_TABS: DashboardExplorerTab[] = [
  { id: 'fec', label: 'FEC legal matters', sourceTable: 'fec_legal_matters' },
  { id: 'ld203', label: 'LD-203 conviction disclosures', sourceTable: 'lobbying_conviction_disclosures' },
];

export function transformLd203ConvictionRows(
  raw: Record<string, unknown>[]
): ExplorerRow[] {
  return raw
    .sort((a, b) => s(b.date).localeCompare(s(a.date)))
    .map((r, i) => {
      const name = normalizeDisplayName(
        [s(r.first_name), s(r.middle_name), s(r.last_name), s(r.suffix)].filter(Boolean).join(' ')
      );
      const yr = s(r.date).slice(0, 4);
      const uuid = s(r.filing_uuid);
      return {
        id: `ld203-${uuid}-${i}`,
        _filterVal: yr || 'Undated',
        cells: {
          lobbyist: name || 'Lobbyist',
          date: s(r.date).slice(0, 10) || '—',
          description: s(r.description, 'Conviction disclosure filed under 2 U.S.C. § 1604(d)'),
          filing: uuid ? 'View LD-203 filing' : '—',
        },
        cellDestinations: name
          ? { lobbyist: { kind: 'search', query: name } }
          : undefined,
        cellHrefs: uuid
          ? {
              filing: {
                url: `https://lda.senate.gov/filings/public/contribution/${encodeURIComponent(uuid)}/print/`,
                label: 'Open official Senate LD-203 disclosure',
                external: true,
              },
            }
          : undefined,
        sortValues: { date: s(r.date) },
      };
    });
}

export function transformFecLegalMatterRows(
  raw: Record<string, unknown>[]
): ExplorerRow[] {
  return raw
    .filter((r) => s(r.title) || s(r.native_matter_id))
    .map((r, i) => {
      const mt = formatFecMatterType(s(r.matter_type, 'Matter'));
      const nid = s(r.native_matter_id || r.matter_id);
      return {
        id: `fec-m-${nid || i}`,
        _filterVal: mt,
        cells: {
          matter: nid || '—',
          type: mt,
          title: normalizeDisplayName(s(r.title || nid)),
          description: s(r.description).slice(0, 160) || '—',
        },
        cellHrefs: nid
          ? {
              matter: {
                url: `https://www.fec.gov/data/legal/search/?search=${encodeURIComponent(nid)}`,
                label: `Inspect ${nid} on FEC.gov`,
                external: true,
              },
            }
          : undefined,
      };
    });
}

export async function loadFecFaraEnforcementExplorer(
  ctx: ExplorerLoaderContext
): Promise<ExplorerDataset> {
  const activeTab = ENFORCEMENT_TABS.some((t) => t.id === ctx.requestedTab)
    ? ctx.requestedTab!
    : 'fec';

  if (activeTab === 'ld203') {
    const raw = await readExplorerSliceRows(
      ctx.manifest,
      'lobbying_conviction_disclosures',
      ['filing_uuid', 'first_name', 'middle_name', 'last_name', 'suffix', 'date', 'description'],
      1700,
      2000
    ).catch(warnEmpty('dashboardExplorer', 'slice'));
    const rows = transformLd203ConvictionRows(raw);
    return {
      title: 'Explore FEC enforcement and LD-203 conviction disclosures',
      subtitle: 'Federal lobbyist conviction disclosures filed under the Honest Leadership and Open Government Act (LD-203).',
      searchPlaceholder: 'Search lobbyist name, offense, or year…',
      sourceTable: 'lobbying_conviction_disclosures',
      tabs: ENFORCEMENT_TABS,
      activeTab,
      filterLabel: 'Year',
      filterOptions: topFilterOptions(rows.map((r) => r._filterVal || '')),
      sourceTotalRows: ctx.tableCount('lobbying_conviction_disclosures'),
      scannedRows: raw.length,
      columns: [
        { key: 'lobbyist', label: 'Disclosed lobbyist' },
        { key: 'date', label: 'Conviction date', mono: true },
        { key: 'description', label: 'Reported description' },
        { key: 'filing', label: 'Senate filing' },
      ],
      rows,
    };
  }

  const raw = await readExplorerSliceRows(
    ctx.manifest,
    'fec_legal_matters',
    ['matter_id', 'native_matter_id', 'matter_type', 'title', 'description'],
    300,
    500
  ).catch(warnEmpty('dashboardExplorer', 'slice'));
  const rows = transformFecLegalMatterRows(raw);
  return {
    title: 'Explore FEC enforcement and LD-203 conviction disclosures',
    subtitle: 'Published FEC enforcement matters (MURs, ADRs, Advisory Opinions, and Administrative Fines) with direct FEC.gov lookup links.',
    searchPlaceholder: 'Search case title, committee, or MUR number…',
    sourceTable: 'fec_legal_matters',
    tabs: ENFORCEMENT_TABS,
    activeTab,
    filterLabel: 'Matter type',
    filterOptions: topFilterOptions(rows.map((r) => r._filterVal || '')),
    sourceTotalRows: ctx.tableCount('fec_legal_matters'),
    scannedRows: raw.length,
    columns: [
      { key: 'matter', label: 'Matter ID', mono: true },
      { key: 'type', label: 'Type' },
      { key: 'title', label: 'Case or respondent' },
      { key: 'description', label: 'Summary' },
    ],
    rows,
  };
}
