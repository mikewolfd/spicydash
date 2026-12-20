import { asString as s } from '../../../utils/civicPrimitives.ts';
import { normalizeDisplayName } from '../../../utils/displayNormalization.ts';
import { warnEmpty } from '../../logger.ts';
import {
  readExplorerSliceRows,
  topFilterOptions,
  type ExplorerDataset,
  type ExplorerLoaderContext,
  type ExplorerRow,
} from '../explorerCore.ts';

export function transformFecCommitteeExplorerRows(
  raw: Record<string, unknown>[]
): ExplorerRow[] {
  return raw
    .filter((r) => s(r.committee_id) && s(r.name))
    .map((r) => {
      const cid = s(r.committee_id);
      const desig = s(r.designation_full || r.committee_type_full, 'Committee');
      return {
        id: `fec-c-${cid}`,
        _filterVal: desig,
        cells: {
          name: normalizeDisplayName(s(r.name)),
          id: cid,
          designation: desig,
          party: normalizeDisplayName(s(r.party_full)) || '—',
          state: s(r.state).toUpperCase() || '—',
          lastFiled: s(r.last_file_date).slice(0, 10) || '—',
        },
        cellSubtext: s(r.treasurer_name)
          ? { name: `Treasurer: ${normalizeDisplayName(s(r.treasurer_name))}` }
          : undefined,
        cellDestinations: {
          name: { kind: 'archetype', archetype: 'pac-committee', key: cid },
        },
      };
    });
}

export async function loadJfcCoalitionsExplorer(
  ctx: ExplorerLoaderContext
): Promise<ExplorerDataset> {
  const raw = await readExplorerSliceRows(
    ctx.manifest,
    'fec_committees',
    ['committee_id', 'name', 'committee_type_full', 'designation_full', 'party_full', 'state', 'treasurer_name', 'last_file_date'],
    2000,
    3000
  ).catch(warnEmpty('dashboardExplorer', 'slice'));
  const rows = transformFecCommitteeExplorerRows(raw);
  return {
    title: 'Explore FEC committees, joint fundraisers, and leadership PACs',
    subtitle: 'Searchable federal political committees, joint fundraising coalitions, and party committees.',
    searchPlaceholder: 'Search committee name, FEC ID, treasurer, or state…',
    sourceTable: 'fec_committees',
    activeTab: 'default',
    filterLabel: 'Designation',
    filterOptions: topFilterOptions(rows.map((r) => r._filterVal || '')),
    sourceTotalRows: ctx.tableCount('fec_committees'),
    scannedRows: raw.length,
    columns: [
      { key: 'name', label: 'Committee name' },
      { key: 'id', label: 'FEC ID', mono: true, officialIdType: 'fec' },
      { key: 'designation', label: 'Designation' },
      { key: 'party', label: 'Party' },
      { key: 'state', label: 'State', mono: true },
      { key: 'lastFiled', label: 'Last filed', mono: true },
    ],
    rows,
  };
}
