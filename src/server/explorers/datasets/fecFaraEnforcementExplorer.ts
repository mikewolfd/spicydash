import { SITE_NAME } from '../../../data/siteName.ts';
import type { DashboardExplorerTab } from '../../../types/entities.ts';
import {
  asOptionalNumber,
  asString as s,
  truncateText,
} from '../../../utils/civicPrimitives.ts';
import {
  normalizeDisplayName,
} from '../../../utils/displayNormalization.ts';
import { formatFecMatterLabel, formatFecStatusLabel } from '../../fecMatters.ts';
import {
  readExplorerSliceRows,
  reportedSortValues,
  topFilterOptions,
  type ExplorerDataset,
  type ExplorerLoaderContext,
  type ExplorerRow,
} from '../explorerCore.ts';
import { NOT_REPORTED, fmtReportedUsd } from '../../reportedText.ts';

const ENFORCEMENT_TABS: DashboardExplorerTab[] = [
  { id: 'fec', label: 'FEC legal matters', sourceTable: 'fec_legal_matters' },
  { id: 'ld203', label: 'Lobbyist convictions', sourceTable: 'lobbying_conviction_disclosures' },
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
          lobbyist: name || NOT_REPORTED,
          date: s(r.date).slice(0, 10) || NOT_REPORTED,
          description: s(r.description, 'No description reported'),
          filing: uuid ? 'View LD-203 filing' : NOT_REPORTED,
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
        sortValues: reportedSortValues({ date: s(r.date) }),
      };
    });
}

interface FecMatter {
  number: string;
  type: string;
  title: string;
  description: string;
  status: string;
  year: string;
  url: string;
  fines: Set<number>;
}

/** The FEC publishes one matter in several lists, so rows are merged by matter ID. */
function mergeFecMatters(raw: Record<string, unknown>[]): FecMatter[] {
  const byId = new Map<string, FecMatter>();
  for (const r of raw) {
    const id = s(r.matter_id) || s(r.native_matter_id);
    if (!id) continue;
    const matter = byId.get(id) ?? {
      number: '', type: '', title: '', description: '', status: '', year: '', url: '', fines: new Set<number>(),
    };
    matter.number ||= s(r.native_matter_id);
    matter.type ||= s(r.matter_type);
    matter.title ||= s(r.title);
    matter.description ||= s(r.description);
    matter.status ||= s(r.civil_penalty_payment_status) || s(r.status);
    matter.year ||= s(r.report_year);
    matter.url ||= s(r.source_url);
    const fine = asOptionalNumber(r.final_determination_amount);
    if (fine !== null) matter.fines.add(fine);
    byId.set(id, matter);
  }
  return [...byId.values()];
}

function fecMatterLink(matter: FecMatter) {
  const url = /^https:\/\/www\.fec\.gov\//.test(matter.url)
    ? matter.url
    : matter.number
      ? `https://www.fec.gov/data/legal/search/?search=${encodeURIComponent(matter.number)}`
      : '';
  return url ? { matter: { url, label: `Open matter ${matter.number} on FEC.gov`, external: true } } : undefined;
}

/** One row per FEC matter, largest fine first. */
export function transformFecLegalMatterRows(raw: Record<string, unknown>[]): ExplorerRow[] {
  return mergeFecMatters(raw)
    .map((matter, i) => {
      const fine = matter.fines.size === 1 ? [...matter.fines][0] : null;
      const type = formatFecMatterLabel(matter.type);
      const row: ExplorerRow = {
        id: `fec-m-${matter.type}-${matter.number || i}`,
        _filterVal: type,
        cells: {
          matter: matter.number || NOT_REPORTED,
          title: matter.title ? normalizeDisplayName(matter.title) : NOT_REPORTED,
          type,
          fine: matter.fines.size > 1 ? 'FEC lists disagree' : fmtReportedUsd(fine),
          year: matter.year || NOT_REPORTED,
          status: formatFecStatusLabel(matter.status) || NOT_REPORTED,
          description: matter.description ? truncateText(matter.description, 160) : NOT_REPORTED,
        },
        cellHrefs: fecMatterLink(matter),
        sortValues: reportedSortValues({ fine, year: asOptionalNumber(matter.year) }),
      };
      return { row, fine };
    })
    .sort((a, b) => (b.fine ?? -1) - (a.fine ?? -1))
    .map((x) => x.row);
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
    );
    const rows = transformLd203ConvictionRows(raw);
    return {
      title: 'Election law cases and lobbyist convictions',
      subtitle: 'Convictions that lobbyists reported to the Senate. One conviction repeats on every report that lists it.',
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
    [
      'matter_id',
      'native_matter_id',
      'matter_type',
      'title',
      'description',
      'status',
      'civil_penalty_payment_status',
      'report_year',
      'final_determination_amount',
      'source_url',
    ],
    300,
    500,
    { requireComplete: true }
  );
  const rows = transformFecLegalMatterRows(raw);
  return {
    title: 'Election law cases and lobbyist convictions',
    subtitle: `Federal Election Commission cases, fines and advisory opinions on ${SITE_NAME}, largest fine first. These are a small part of all FEC cases.`,
    searchPlaceholder: 'Search case title, committee, or MUR number…',
    sourceTable: 'fec_legal_matters',
    tabs: ENFORCEMENT_TABS,
    activeTab,
    filterLabel: 'Matter type',
    filterOptions: topFilterOptions(rows.map((r) => r._filterVal || '')),
    // Counted in matters, like the rows; the whole table was read.
    sourceTotalRows: rows.length,
    scannedRows: rows.length,
    columns: [
      { key: 'title', label: 'Case or respondent' },
      { key: 'type', label: 'Type' },
      { key: 'fine', label: 'Final fine', align: 'right', mono: true },
      { key: 'year', label: 'Report year', mono: true },
      { key: 'status', label: 'Status or payment' },
      { key: 'matter', label: 'Matter number', mono: true },
      { key: 'description', label: 'Summary' },
    ],
    rows,
  };
}
