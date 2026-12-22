import type { DashboardExplorerTab } from '../../../types/entities.ts';
import {
  asNumber as n,
  asOptionalNumber,
  asString as s,
} from '../../../utils/civicPrimitives.ts';
import {
  normalizeCaseName,
  normalizeDisplayName,
} from '../../../utils/displayNormalization.ts';
import {
  topFilterOptions,
  type ExplorerDataset,
  type ExplorerLoaderContext,
  type ExplorerRow,
} from '../explorerCore.ts';
import { NOT_REPORTED, readWholeTable, sortDescendingBy } from './explorerDatasetHelpers.ts';

const SCOTUS_TABS: DashboardExplorerTab[] = [
  { id: 'all', label: 'All decisions', sourceTable: 'scdb_cases' },
  { id: 'altered', label: 'Decisions that altered precedent', sourceTable: 'scdb_cases' },
];

const ALTERED = 'Altered precedent';

function precedentEffectLabel(raw: unknown): string {
  const flag = asOptionalNumber(raw);
  if (flag === null) return 'Unknown';
  return flag === 1 ? ALTERED : 'No change to precedent';
}

function describeVote(r: Record<string, unknown>): string {
  const majority = asOptionalNumber(r.maj_votes);
  const minority = asOptionalNumber(r.min_votes);
  return majority === null || minority === null ? NOT_REPORTED : `${majority}–${minority}`;
}

export function transformScdbCaseExplorerRows(
  raw: Record<string, unknown>[]
): ExplorerRow[] {
  const seen = new Set<string>();
  const rows: ExplorerRow[] = [];
  for (const r of sortDescendingBy(raw, (row) => s(row.date_decision))) {
    const cid = s(r.case_id);
    const name = normalizeCaseName(s(r.case_name));
    if (!cid || !name || seen.has(cid)) continue;
    seen.add(cid);
    const chief = normalizeDisplayName(s(r.chief));
    const term = s(r.term);
    rows.push({
      id: `scdb-${cid}`,
      _filterVal: chief ? `${chief} Court` : NOT_REPORTED,
      cells: {
        caseName: name,
        term: term ? `${term} term` : NOT_REPORTED,
        chief: chief || NOT_REPORTED,
        cite: s(r.us_cite) || s(r.sct_cite) || NOT_REPORTED,
        vote: describeVote(r),
        precedent: precedentEffectLabel(r.precedent_alteration),
        date: s(r.date_decision).slice(0, 10) || NOT_REPORTED,
      },
      cellDestinations: {
        caseName: { kind: 'archetype', archetype: 'court-case', key: cid },
      },
      sortValues: { term: n(r.term), date: s(r.date_decision) },
    });
  }
  return rows;
}

export async function loadJudiciaryPrecedentExplorer(
  ctx: ExplorerLoaderContext
): Promise<ExplorerDataset> {
  const activeTab = ctx.requestedTab === 'altered' ? 'altered' : 'all';
  const raw = await readWholeTable(ctx, 'scdb_cases', [
    'case_id',
    'term',
    'chief',
    'case_name',
    'date_decision',
    'us_cite',
    'sct_cite',
    'maj_votes',
    'min_votes',
    'precedent_alteration',
  ]);
  const allRows = transformScdbCaseExplorerRows(raw);
  const rows = activeTab === 'altered' ? allRows.filter((r) => r.cells.precedent === ALTERED) : allRows;
  return {
    title: 'Explore Supreme Court decisions and precedent alterations',
    subtitle:
      activeTab === 'altered'
        ? 'Rulings that the Supreme Court Database marks as formally altering an earlier precedent.'
        : 'Supreme Court rulings with the vote, the Chief Justice at the time, and whether the ruling altered an earlier precedent.',
    searchPlaceholder: 'Search case name, citation, term, or Chief Justice…',
    sourceTable: 'scdb_cases',
    tabs: SCOTUS_TABS,
    activeTab,
    filterLabel: 'Chief Justice',
    filterOptions: topFilterOptions(rows.map((r) => r._filterVal || ''), 30),
    sourceTotalRows: ctx.tableCount('scdb_cases'),
    scannedRows: raw.length,
    columns: [
      { key: 'caseName', label: 'Case name' },
      { key: 'date', label: 'Decided', mono: true },
      { key: 'term', label: 'Term', mono: true },
      { key: 'chief', label: 'Chief Justice' },
      { key: 'cite', label: 'Citation', mono: true },
      { key: 'vote', label: 'Vote', align: 'right', mono: true },
      { key: 'precedent', label: 'Precedent' },
    ],
    rows,
  };
}
