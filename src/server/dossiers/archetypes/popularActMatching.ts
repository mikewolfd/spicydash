import { mergeCompatiblePopularActRows } from '../../../utils/popularActsMerge.ts';
import type { RefspecPopularActRow } from '../../graph/graphTypes.ts';
import { containsAllNameWords } from '../sameNameChoices.ts';

export interface UscCitationKey {
  title: string;
  /** Empty when the key names a whole title, such as "Title 15". */
  section: string;
}

interface ResolvedBase {
  displayName: string;
  crossRefNames: string[];
  matchingActs: RefspecPopularActRow[];
}

/** What a key means: a place in the Code, one law, a list to choose from, or nothing. */
export type ResolvedPopularActMatches = ResolvedBase &
  (
    | { kind: 'citation'; citation: UscCitationKey }
    | { kind: 'law' }
    | { kind: 'suggestions'; suggestions: RefspecPopularActRow[]; reason: string }
    | { kind: 'none' }
  );

function cleanSection(raw: string): string {
  // Some source rows keep the closing bracket of the printed citation ("3704b)").
  return raw.trim().toLowerCase().replace(/[).,;]+$/, '');
}

/** Reads "15 U.S.C. § 78a", "15 USC 78a", "15 U.S.C." or "Title 15". */
export function parseUscCitationKey(key: string): UscCitationKey | null {
  const clean = key.replace(/\s+/g, ' ').trim();
  const cite = clean.match(/^(\d{1,2})\s*U\.?\s?S\.?\s?C\.?(?:\s*(?:§+|sec(?:tion|\.)?)?\s*(\S.*))?$/i);
  if (cite) return { title: String(Number(cite[1])), section: cleanSection((cite[2] ?? '').split(/[\s,;]/)[0]) };
  const title = clean.match(/^title\s+(\d{1,2})$/i) ?? clean.match(/^(\d{1,2})$/);
  return title ? { title: String(Number(title[1])), section: '' } : null;
}

export function formatUscCitationKey(citation: UscCitationKey): string {
  return citation.section
    ? `${citation.title} U.S.C. § ${citation.section}`
    : `Title ${citation.title} of the U.S. Code`;
}

function isAtCitation(act: RefspecPopularActRow, citation: UscCitationKey): boolean {
  if (act.usc_title !== citation.title) return false;
  return citation.section === '' || cleanSection(act.usc_section) === citation.section;
}

function normalizeLawName(raw: string): string {
  return raw.toLowerCase().replace(/\s+/g, ' ').trim();
}

/** The other named laws that Congress passed inside the same public law, in the order they were printed. */
export function findLawsPassedTogether(
  popularActs: RefspecPopularActRow[],
  resolved: ResolvedPopularActMatches
): RefspecPopularActRow[] {
  const enactment = resolved.matchingActs[0]?.table3_key;
  if (resolved.kind !== 'law' || !enactment) return [];
  const own = new Set(resolved.matchingActs.map((a) => normalizeLawName(a.name)).concat(normalizeLawName(resolved.displayName)));
  const page = (a: RefspecPopularActRow) => Number(a.statutes_at_large_page) || Infinity;
  const others = popularActs.filter((a) => a.table3_key === enactment && !own.has(normalizeLawName(a.name)));
  return uniqueByName(mergeCompatiblePopularActRows(others)).sort((a, b) =>
    page(a) === page(b) ? a.name.localeCompare(b.name) : page(a) - page(b)
  );
}

/** Finds rows by public law number, Statutes at Large citation or chapter key, exactly. */
function findByEnactment(popularActs: RefspecPopularActRow[], key: string): RefspecPopularActRow[] {
  const clean = key.replace(/\s+/g, ' ').trim();
  const stat = clean.match(/^(\d{1,3})\s+Stat\.?\s+(\d{1,5})$/i);
  if (stat) {
    return popularActs.filter(
      (a) => a.statutes_at_large_volume === stat[1] && a.statutes_at_large_page === stat[2]
    );
  }
  const law = clean.replace(/^(?:public law|pub\.?\s*l\.?|p\.?\s*l\.?)\s*(?:no\.?\s*)?/i, '').toLowerCase();
  if (!/^\d+[-:]\d+$/.test(law)) return [];
  return popularActs.filter(
    (a) => a.table3_key.toLowerCase().replace(/^pub\.?\s*l\.?\s*/i, '') === law
  );
}

function rowScore(a: RefspecPopularActRow): number {
  return (
    (a.usc_title ? 2 : 0) +
    (a.usc_section ? 1 : 0) +
    (a.statutes_at_large_volume ? 1 : 0) +
    (a.table3_key ? 1 : 0)
  );
}

/** Follows a "see ..." or "renamed ..." entry to the law it names. */
function followCrossReferences(
  popularActs: RefspecPopularActRow[],
  named: RefspecPopularActRow[]
): { rows: RefspecPopularActRow[]; names: string[] } {
  const pointers = named.filter((a) => !a.usc_title && a.see_also_key);
  const targets = new Set(pointers.map((a) => normalizeLawName(a.see_also_key ?? '')));
  if (targets.size === 0) return { rows: named, names: [] };
  const targetRows = popularActs.filter((a) => targets.has(normalizeLawName(a.name_key)));
  const names = Array.from(new Set(pointers.map((a) => a.see_also ?? '').filter(Boolean)));
  if (targetRows.length === 0) return { rows: named, names };
  const ownPlacements = named.filter((a) =>
    Boolean(a.usc_title || a.statutes_at_large_volume || a.table3_key)
  );
  return { rows: [...targetRows, ...ownPlacements], names };
}

function uniqueByName(acts: RefspecPopularActRow[]): RefspecPopularActRow[] {
  const byName = new Map<string, RefspecPopularActRow>();
  for (const act of acts) {
    const key = normalizeLawName(act.name);
    const current = byName.get(key);
    if (!current || rowScore(act) > rowScore(current)) byName.set(key, act);
  }
  return Array.from(byName.values());
}

function resolveNamedLaw(
  popularActs: RefspecPopularActRow[],
  named: RefspecPopularActRow[]
): ResolvedPopularActMatches {
  const { rows, names } = followCrossReferences(popularActs, named);
  return {
    kind: 'law',
    displayName: named[0].name,
    crossRefNames: names,
    matchingActs: mergeCompatiblePopularActRows(rows).sort((a, b) => rowScore(b) - rowScore(a)),
  };
}

/**
 * Resolves a key to one place in the Code or one named law. Part of a name never
 * resolves to a law; it only returns suggestions for the reader to choose from.
 */
export function resolvePopularActMatches(
  popularActs: RefspecPopularActRow[],
  key: string
): ResolvedPopularActMatches {
  const citation = parseUscCitationKey(key);
  if (citation) {
    const placed = mergeCompatiblePopularActRows(popularActs.filter((a) => isAtCitation(a, citation)));
    const base = { displayName: formatUscCitationKey(citation), crossRefNames: [] };
    if (placed.length === 0) return { ...base, kind: 'none', matchingActs: [] };
    return {
      ...base,
      kind: 'citation',
      citation,
      matchingActs: placed.sort((a, b) => a.name.localeCompare(b.name)),
    };
  }

  const wanted = normalizeLawName(key);
  const named = popularActs.filter(
    (a) => normalizeLawName(a.name) === wanted || normalizeLawName(a.name_key) === wanted
  );
  if (named.length > 0) return resolveNamedLaw(popularActs, named);

  const unresolved = { displayName: key, crossRefNames: [], matchingActs: [] };
  const enacted = uniqueByName(findByEnactment(popularActs, key));
  if (enacted.length === 1) {
    const name = normalizeLawName(enacted[0].name);
    return resolveNamedLaw(popularActs, popularActs.filter((a) => normalizeLawName(a.name) === name));
  }
  if (enacted.length > 1) {
    // One public law can carry several named acts; that is a choice, not one law.
    const reason = `${enacted.length.toLocaleString('en-US')} named laws were enacted as ${key.trim()}. Choose one to open its record.`;
    return { ...unresolved, kind: 'suggestions', suggestions: enacted, reason };
  }

  const partial = uniqueByName(popularActs.filter((a) => containsAllNameWords(a.name, key)));
  if (partial.length === 0) return { ...unresolved, kind: 'none' };
  const count = partial.length.toLocaleString('en-US');
  return {
    ...unresolved,
    kind: 'suggestions',
    suggestions: partial.sort((a, b) => a.name.length - b.name.length || a.name.localeCompare(b.name)),
    reason: `No law is named exactly “${key.trim()}”. ${count} ${partial.length === 1 ? 'law has' : 'laws have'} those words in the name. Choose one to open its record.`,
  };
}

/** "95-217" -> "Public Law 95-217"; "1934:466" -> "Act of 1934, chapter 466". */
export function describeEnactment(table3Key: string): string {
  const key = table3Key.replace(/^pub\.?\s*l\.?\s*/i, '').trim();
  if (!key) return 'Not reported';
  if (/^\d{2,3}-\d+$/.test(key)) return `Public Law ${key}`;
  const chapter = key.match(/^(\d{4}):(\w+)$/);
  return chapter ? `Act of ${chapter[1]}, chapter ${chapter[2]}` : key;
}
