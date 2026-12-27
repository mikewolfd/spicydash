/** Every release on the SEC's lists of court cases, its own proceedings and trading suspensions. */
import { formatUtcShortDate } from '../../../utils/civicPrimitives.ts';
import {
  describeSecAction,
  readSecActions,
  SEC_ACTION_TABLE_COLUMNS,
  SEC_ENFORCEMENT_COLUMNS,
  SEC_ENFORCEMENT_TABLE,
  SEC_NAMING_NOTE,
  type SecAction,
} from '../../secEnforcement.ts';
import {
  readExplorerSliceRows,
  reportedSortValues,
  topFilterOptions,
  type ExplorerDataset,
  type ExplorerLoaderContext,
  type ExplorerRow,
} from '../explorerCore.ts';

export function transformSecEnforcementRows(actions: readonly SecAction[]): ExplorerRow[] {
  return actions.map((action, i): ExplorerRow => {
    const { cells, cellHrefs } = describeSecAction(action);
    const numbers = [
      action.otherReleases.length > 0 ? `Also ${action.otherReleases.join(', ')}` : '',
      action.fileNumber ? `File ${action.fileNumber}` : '',
    ].filter(Boolean);
    return {
      id: `sec-action-${i}`,
      _filterVal: cells.kind,
      _extraFilterVals: [action.date.slice(0, 4)],
      cells,
      ...(numbers.length > 0 ? { cellSubtext: { release: numbers.join(' · ') } } : {}),
      cellHrefs,
      sortValues: reportedSortValues({ date: action.date }),
    };
  });
}

export async function loadSecEnforcementExplorer(ctx: ExplorerLoaderContext): Promise<ExplorerDataset> {
  const actions = readSecActions(
    await readExplorerSliceRows(ctx.manifest, SEC_ENFORCEMENT_TABLE, SEC_ENFORCEMENT_COLUMNS, undefined, undefined, {
      requireComplete: true,
    })
  );
  const rows = transformSecEnforcementRows(actions);
  const years = topFilterOptions(rows.flatMap((row) => row._extraFilterVals ?? []), Infinity);
  return {
    title: 'SEC cases and trading suspensions',
    subtitle: `Every release on the SEC’s three enforcement lists, ${formatUtcShortDate(actions.at(-1)?.date)} to ${formatUtcShortDate(actions[0]?.date)}.`,
    searchPlaceholder: 'Search a company, person or release number…',
    sourceTable: SEC_ENFORCEMENT_TABLE,
    activeTab: 'default',
    filterLabel: 'Kind or year',
    filterOptions: [
      ...topFilterOptions(rows.map((row) => row._filterVal || '')),
      ...years.sort((a, b) => b.value.localeCompare(a.value)),
    ],
    sourceTotalRows: ctx.tableCount(SEC_ENFORCEMENT_TABLE),
    scannedRows: rows.length,
    scopeNote: `${SEC_NAMING_NOTE} One case can have several releases. “Et al.” means the SEC left out more names, which are in the release.`,
    columns: SEC_ACTION_TABLE_COLUMNS,
    rows,
  };
}
