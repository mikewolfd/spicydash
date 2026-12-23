import { asString as s } from '../../../utils/civicPrimitives.ts';
import { normalizeDisplayName } from '../../../utils/displayNormalization.ts';
import {
  topFilterOptions,
  type ExplorerDataset,
  type ExplorerLoaderContext,
  type ExplorerRow,
} from '../explorerCore.ts';
import { readWholeTable, sortDescendingBy } from './explorerDatasetHelpers.ts';
import { NOT_REPORTED, unnamedRecord } from '../../reportedText.ts';

/** The FEC's word "Unauthorized" only means that no candidate authorized the committee. */
function describeDesignation(raw: string): string {
  return /^unauthorized$/i.test(raw) ? 'Not authorized by a candidate' : raw;
}

/** One row per committee, most recent filer first. */
export function transformFecCommitteeExplorerRows(
  raw: Record<string, unknown>[]
): ExplorerRow[] {
  return sortDescendingBy(
    raw.filter((r) => s(r.committee_id)),
    (r) => s(r.last_file_date)
  ).map((r) => {
    const cid = s(r.committee_id);
    const desig = describeDesignation(s(r.designation_full) || s(r.committee_type_full)) || NOT_REPORTED;
    const lastFiled = s(r.last_file_date).slice(0, 10);
    return {
      id: `fec-c-${cid}`,
      _filterVal: desig,
      cells: {
        name: normalizeDisplayName(s(r.name)) || unnamedRecord('committee', cid),
        id: cid,
        designation: desig,
        party: normalizeDisplayName(s(r.party_full)) || NOT_REPORTED,
        state: s(r.state).toUpperCase() || NOT_REPORTED,
        lastFiled: lastFiled || NOT_REPORTED,
      },
      cellSubtext: s(r.treasurer_name)
        ? { name: `Treasurer: ${normalizeDisplayName(s(r.treasurer_name))}` }
        : undefined,
      cellDestinations: {
        name: { kind: 'archetype', archetype: 'pac-committee', key: cid },
      },
      sortValues: { lastFiled },
    };
  });
}

export async function loadJfcCoalitionsExplorer(
  ctx: ExplorerLoaderContext
): Promise<ExplorerDataset> {
  const raw = await readWholeTable(ctx, 'fec_committees', [
    'committee_id',
    'name',
    'committee_type_full',
    'designation_full',
    'party_full',
    'state',
    'treasurer_name',
    'last_file_date',
  ]);
  const rows = transformFecCommitteeExplorerRows(raw);
  return {
    title: 'Explore FEC committees, joint fundraisers, and leadership PACs',
    subtitle: 'Every political committee registered with the FEC, including joint fundraising and party committees. The most recent filers come first.',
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
