import type { LiveArchetypeDossier } from '../types/entities.ts';
import type { GraphEdgeRecord } from '../types/graph.ts';
import type { DataTableSection, KeyStat } from '../types/visualizations.ts';
import { resolveSelfSide, type SelfSide } from './relationshipGrouping.ts';

/**
 * Facts read from a profile payload for reader-facing sentences.
 *
 * The page often holds only part of a table or relationship list. Everything here
 * answers one question first: is this number the whole count? If it cannot tell,
 * it returns null so callers leave the number out.
 */

/** Profiles without a stated relationship total carry at most this many links. */
const UNSTATED_RELATIONSHIP_LIMIT = 40;

/** Tables on "which one did you mean?" pages, which list records instead of describing one. */
const CHOOSER_TABLE_IDS = new Set(['same-name-choices', 'possible-matches']);

export function isRecordChooser(dossier: LiveArchetypeDossier): boolean {
  return dossier.tables.some((t) => CHOOSER_TABLE_IDS.has(t.id));
}

const EMPTY_STAT_VALUE =
  /^(?:n\/a|none found|not covered|not reported|couldn’t load|unknown|indexed|-|—|0(?:\.0+)?%?)$/i;

export function isReportedValue(raw: string | undefined | null): boolean {
  const val = (raw ?? '').trim();
  return Boolean(val) && !EMPTY_STAT_VALUE.test(val);
}

export function joinPhrases(parts: Array<string | null | undefined>): string {
  const clean = parts.filter((p): p is string => Boolean(p && p.trim()));
  if (clean.length <= 1) return clean[0] ?? '';
  if (clean.length === 2) return `${clean[0]} and ${clean[1]}`;
  return `${clean.slice(0, -1).join(', ')}, and ${clean[clean.length - 1]}`;
}

/** "1 filing", "1,143 filings". Null when there is no reported, non-zero count. */
export function countNoun(
  count: string | number | undefined | null,
  singular: string,
  plural = `${singular}s`
): string | null {
  if (count === undefined || count === null) return null;
  const text = typeof count === 'number' ? count.toLocaleString('en-US') : count.trim();
  if (!isReportedValue(text)) return null;
  return `${text} ${text === '1' ? singular : plural}`;
}

function completeStatValue(stat: KeyStat | undefined): string | null {
  if (!stat || !isReportedValue(stat.value)) return null;
  if (stat.coverage && stat.coverage.state !== 'complete') return null;
  return stat.value.trim();
}

/** Display value of a stat, or null when it is missing or covers only part of the source. */
export function completeStat(stats: KeyStat[], label: RegExp): string | null {
  return completeStatValue(stats.find((s) => label.test(s.label)));
}

/** Server count of one relationship role across every link, not only the ones on the page. */
export function roleTotal(dossier: LiveArchetypeDossier, role: string): string | null {
  return completeStatValue(dossier.stats.find((s) => s.filterRole === role));
}

/**
 * Matching rows across the whole source, or null when the server did not state a total
 * or read only part of the source. `coverage.count` is not used: for several tables it
 * counts the rows that were read, not the rows that match this profile.
 */
export function tableTotal(tbl: DataTableSection): number | null {
  if (tbl.totalMatches === undefined) return null;
  if (tbl.coverage && tbl.coverage.state !== 'complete') return null;
  if (tbl.isSampled && tbl.sampleSize !== undefined) {
    const readWholeSource =
      tbl.sourceTotalRows !== undefined && tbl.sampleSize >= tbl.sourceTotalRows;
    if (!readWholeSource) return null;
  }
  return tbl.totalMatches;
}

export function relationshipsAreComplete(dossier: LiveArchetypeDossier): boolean {
  const stated = dossier.stats.find(
    (s) => s.filterRole === 'all' || /^main connections$/i.test(s.label)
  );
  if (stated) {
    return stated.value.trim() === dossier.relationships.length.toLocaleString('en-US');
  }
  return dossier.relationships.length < UNSTATED_RELATIONSHIP_LIMIT;
}

/** The relationships on a bill page belong to its sponsor, not to the bill. */
export function hasOwnRelationships(dossier: LiveArchetypeDossier): boolean {
  return dossier.archetype !== 'bill-diff' && dossier.relationships.length > 0;
}

export function edgesForRole(
  dossier: LiveArchetypeDossier,
  type: string,
  side: SelfSide
): GraphEdgeRecord[] {
  const self = {
    dossierKey: dossier.key,
    graphNodeId: dossier.graphNodeId,
    selfTitle: dossier.title,
  };
  return dossier.relationships.filter(
    (e) => e.relationshipType === type && resolveSelfSide(e, self) === side
  );
}

function distinctPeople(edges: GraphEdgeRecord[]): Set<string> {
  return new Set(edges.map((e) => e.subjectId || e.subjectLabel));
}

/**
 * People linked to a court. Most nominees were seated and count as judges, so
 * `otherNominees` holds only those with no recorded service there.
 */
export function courtPeople(dossier: LiveArchetypeDossier): {
  service: GraphEdgeRecord[];
  judges: number;
  otherNominees: number;
} {
  const service = edgesForRole(dossier, 'judge_of', 'object');
  const judges = distinctPeople(service);
  const nominees = distinctPeople(edgesForRole(dossier, 'appointed_to', 'object'));
  return {
    service,
    judges: judges.size,
    otherNominees: [...nominees].filter((id) => !judges.has(id)).length,
  };
}

const OPAQUE_ID = /^(?:[a-z_]+:\S+|[0-9a-f]{10,}|\d{3,})$/i;

/** Distinct names at the far end of the links. The same company under two registrations is one name. */
export function counterpartNames(edges: GraphEdgeRecord[], side: SelfSide): string[] {
  const names = new Map<string, string>();
  for (const e of edges) {
    const label = (side === 'object' ? e.subjectLabel : e.objectLabel).trim();
    if (!label || OPAQUE_ID.test(label)) continue;
    const key = label.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
    if (!names.has(key)) names.set(key, label);
  }
  return Array.from(names.values());
}

const TAKES_THE =
  /(?:\b(?:agency|commission|administration|department|office|bureau|board|service|committee|subcommittee|council|authority|association|institute|foundation|center)$|\b(?:army corps of engineers|(?:district|circuit) court|court of appeals)$|^(?:u\.s\. |united states )?(?:district|bankruptcy) court for\b|^(?:(?:u\.s\. )?(?:department|office|bureau|court|house|supreme court|library|institute|federal bureau|national institutes) of\b|^centers for\b))/i;

/** "the Securities and Exchange Commission", but "Georgetown University". */
export function withThe(name: string): string {
  return TAKES_THE.test(name) && !/^the\b/i.test(name) ? `the ${name}` : name;
}

/** "A and B", "12 companies, including A and B", or "companies including A and B" for a partial list. */
export function describeNames(names: string[], plural: string, complete: boolean): string {
  const lead = names.slice(0, 2).join(' and ');
  if (!complete) return `${plural} including ${lead}`;
  if (names.length <= 2) return lead;
  return `${names.length.toLocaleString('en-US')} ${plural}, including ${lead}`;
}
