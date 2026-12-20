import { asNumber as n, asString as s } from '../../../utils/civicPrimitives.ts';
import {
  normalizeCaseName,
  normalizeDisplayName,
} from '../../../utils/displayNormalization.ts';
import { warnEmpty } from '../../logger.ts';
import {
  readExplorerSliceRows,
  topFilterOptions,
  type ExplorerDataset,
  type ExplorerLoaderContext,
  type ExplorerRow,
} from '../explorerCore.ts';

export function transformScdbCaseExplorerRows(
  raw: Record<string, unknown>[]
): ExplorerRow[] {
  const seen = new Set<string>();
  const rows: ExplorerRow[] = [];
  for (const r of raw) {
    const cid = s(r.case_id);
    const name = normalizeCaseName(s(r.case_name));
    if (!cid || !name || seen.has(cid)) continue;
    seen.add(cid);
    const altered = n(r.precedent_alteration) === 1;
    const chief = normalizeDisplayName(s(r.chief, 'Court'));
    rows.push({
      id: `scdb-${cid}`,
      _filterVal: altered ? 'Precedent-altering' : `${chief} Court`,
      cells: {
        caseName: name,
        term: s(r.term) ? `OT ${s(r.term)}` : '—',
        chief,
        cite: s(r.us_cite) || '—',
        vote: n(r.maj_votes) > 0 ? `${n(r.maj_votes)}–${n(r.min_votes)}` : '—',
        precedent: altered ? 'Altered precedent' : 'Standard ruling',
        date: s(r.date_decision).slice(0, 10) || '—',
      },
      cellDestinations: {
        caseName: { kind: 'archetype', archetype: 'court-case', key: cid },
      },
      sortValues: { term: n(r.term), date: s(r.date_decision) },
    });
  }
  rows.sort((a, b) => Number(b.sortValues?.term ?? 0) - Number(a.sortValues?.term ?? 0));
  return rows;
}

export async function loadJudiciaryPrecedentExplorer(
  ctx: ExplorerLoaderContext
): Promise<ExplorerDataset> {
  const raw = await readExplorerSliceRows(
    ctx.manifest,
    'scdb_cases',
    ['case_id', 'term', 'chief', 'case_name', 'date_decision', 'us_cite', 'maj_votes', 'min_votes', 'precedent_alteration'],
    3000,
    5000
  ).catch(warnEmpty('dashboardExplorer', 'slice'));
  const rows = transformScdbCaseExplorerRows(raw);
  return {
    title: 'Explore Supreme Court decisions and precedent alterations',
    subtitle: 'Searchable U.S. Supreme Court Database rulings with vote splits, Chief Justice era, and precedent-alteration flags.',
    searchPlaceholder: 'Search case name, U.S. Reports citation, term, or Chief Justice…',
    sourceTable: 'scdb_cases',
    activeTab: 'default',
    filterLabel: 'Era or precedent',
    filterOptions: [
      {
        value: 'Precedent-altering',
        label: `Precedent-altering (${rows.filter((r) => r._filterVal === 'Precedent-altering').length})`,
      },
      ...topFilterOptions(
        rows.filter((r) => r._filterVal !== 'Precedent-altering').map((r) => r._filterVal || ''),
        12
      ),
    ],
    sourceTotalRows: ctx.tableCount('scdb_cases'),
    scannedRows: raw.length,
    columns: [
      { key: 'caseName', label: 'Case name' },
      { key: 'term', label: 'Term', mono: true },
      { key: 'chief', label: 'Chief Justice' },
      { key: 'cite', label: 'U.S. citation', mono: true },
      { key: 'vote', label: 'Vote', align: 'right', mono: true },
      { key: 'precedent', label: 'Precedent' },
    ],
    rows,
  };
}
