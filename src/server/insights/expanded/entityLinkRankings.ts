import type { GraphEdgeRecord } from '../../../types/graph.ts';

/** One record and the other records it is linked to, each counted once. */
export interface LinkRanking {
  id: string;
  label: string;
  /** Linked record ID -> its name. */
  linked: Map<string, string>;
  current: number;
  latest: string;
  /** Name on the link with the newest start date. */
  latestLabel: string;
  sourceDisagreements: number;
}

/**
 * Ranks records by how many different records they are linked to. The source can hold
 * several rows for the same pair, so rows are never the measure.
 */
export function rankByLinkedRecords(
  edges: GraphEdgeRecord[],
  relationshipTypes: string[],
  rankedSide: 'subject' | 'object'
): LinkRanking[] {
  const wanted = new Set(relationshipTypes);
  const byId = new Map<string, LinkRanking>();
  for (const edge of edges) {
    if (!wanted.has(edge.relationshipType)) continue;
    const ranked =
      rankedSide === 'subject'
        ? { id: edge.subjectId, label: edge.subjectLabel }
        : { id: edge.objectId, label: edge.objectLabel };
    const other =
      rankedSide === 'subject'
        ? { id: edge.objectId, label: edge.objectLabel }
        : { id: edge.subjectId, label: edge.subjectLabel };
    const entry = byId.get(ranked.id) ?? {
      ...ranked,
      linked: new Map<string, string>(),
      current: 0,
      latest: '',
      latestLabel: '',
      sourceDisagreements: 0,
    };
    entry.linked.set(other.id, other.label);
    if (edge.isCurrent) entry.current += 1;
    if (edge.conflict) entry.sourceDisagreements += 1;
    const start = edge.validFrom ?? '';
    if (!entry.latestLabel || start > entry.latest) {
      entry.latest = start;
      entry.latestLabel = other.label;
    }
    byId.set(ranked.id, entry);
  }
  return [...byId.values()].sort(
    (a, b) =>
      b.linked.size - a.linked.size ||
      b.latest.localeCompare(a.latest) ||
      a.label.localeCompare(b.label)
  );
}

export interface InvestorGroup {
  id: string;
  /** Every filer that reports exactly the same companies. */
  names: string[];
  companies: string[];
  latestCompany: string;
}

/**
 * Puts filers that report exactly the same companies on one line. Affiliated funds file
 * separately for the same holdings and would otherwise fill the ranking with repeats.
 */
export function groupByIdenticalCompanies(ranking: LinkRanking[]): InvestorGroup[] {
  const groups = new Map<string, InvestorGroup>();
  for (const entry of ranking) {
    const key = [...entry.linked.keys()].sort().join('|');
    const group = groups.get(key) ?? {
      id: entry.id,
      names: [],
      companies: [...entry.linked.values()].sort((a, b) => a.localeCompare(b)),
      latestCompany: entry.latestLabel,
    };
    group.names.push(entry.label);
    groups.set(key, group);
  }
  return [...groups.values()].sort(
    (a, b) => b.companies.length - a.companies.length || a.names[0].localeCompare(b.names[0])
  );
}

export interface SharedDirectors {
  /** Pairs of companies that report the same person or firm as a director. */
  companyPairs: number;
  /** Companies in at least one such pair. */
  companies: number;
}

export function findSharedDirectors(directors: LinkRanking[]): SharedDirectors {
  const pairs = new Set<string>();
  const companies = new Set<string>();
  for (const { linked } of directors) {
    const ids = [...linked.keys()].sort();
    if (ids.length < 2) continue;
    ids.forEach((id, i) => {
      companies.add(id);
      for (const other of ids.slice(i + 1)) pairs.add(`${id}|${other}`);
    });
  }
  return { companyPairs: pairs.size, companies: companies.size };
}
