import type { LifecycleStage } from '../types/visualizations.ts';
import type {
  AtlasConceptHit,
  ConflictTriangleItem,
  GraphEdgeRecord,
  GraphPathResult,
} from '../types/graph.ts';
import {
  formatRelationshipLabel,
  formatTopicRelationLabel,
} from './formatters.ts';

export interface IdentifierDefinitionInput {
  name: string;
  concept: string;
  description: string;
  pattern: string | null;
}

export interface DetectedIdentifierMatch {
  name: string;
  concept: string;
  description: string;
  normalizedValue: string;
}

/**
 * Matches a user search token against all 66 refspec.identifier-definitions
 * regex grammars safely (bounded input length, defensive RegExp compilation).
 */
export function detectRefspecIdentifier(
  rawInput: string,
  definitions: IdentifierDefinitionInput[]
): DetectedIdentifierMatch[] {
  const value = rawInput.trim();
  if (!value || value.length > 96) return [];

  const matches: DetectedIdentifierMatch[] = [];
  for (const def of definitions) {
    if (!def.pattern) continue;
    try {
      // Anchor regex strictly so partial substrings do not false-positive
      const anchored = def.pattern.startsWith('^')
        ? def.pattern
        : `^(?:${def.pattern})$`;
      const re = new RegExp(anchored);
      // Skip overly permissive catch-all prose, word/slug, or bare-integer grammars
      // (e.g., ballotpedia-title, house-event-id, courtlistener-court-id, pacer-pcl-court-id, cspan-id)
      if (
        (re.test('Clean Water Act') && re.test('United States Congress')) ||
        (re.test('Medicare') && re.test('Congress')) ||
        (re.test('medicare') && re.test('congress')) ||
        (re.test('apple') && re.test('water')) ||
        (re.test('12345') && re.test('99999'))
      ) {
        continue;
      }
      if (re.test(value)) {
        matches.push({
          name: def.name,
          concept: def.concept,
          description: def.description,
          normalizedValue: value,
        });
      }
    } catch {
      // Expected: skip non-JS regex dialects gracefully
    }
  }
  return matches;
}

const RAW_ENTITY_ID = /^(?:org|person):[0-9a-f]{8,}$/i;
const UNNAMED_ORGANIZATION = 'Organization name not listed';

/** A current record wins; otherwise the one that was valid most recently. */
function isNewerParentRecord(candidate: GraphEdgeRecord, known: GraphEdgeRecord): boolean {
  const currentDiff = Number(Boolean(candidate.isCurrent)) - Number(Boolean(known.isCurrent));
  if (currentDiff !== 0) return currentDiff > 0;
  const lastDate = (e: GraphEdgeRecord) => e.validThrough || e.validFrom || '';
  return lastDate(candidate) > lastDate(known);
}

interface ParentIndex {
  parentEdgeOf: Map<string, GraphEdgeRecord>;
  childrenOf: Map<string, Set<string>>;
  nameOf: Map<string, string>;
}

const PARENT_INDEXES = new WeakMap<object, ParentIndex>();

/** Parent and subsidiary lookups of a relationship list, built once per list. */
function parentIndexOf(edges: GraphEdgeRecord[]): ParentIndex {
  const built = PARENT_INDEXES.get(edges);
  if (built) return built;
  const parentEdgeOf = new Map<string, GraphEdgeRecord>();
  const childrenOf = new Map<string, Set<string>>();
  const nameOf = new Map<string, string>();
  const recordName = (id: string, label: string) => {
    if (label && !RAW_ENTITY_ID.test(label.trim())) nameOf.set(id, label);
  };

  for (const e of edges) {
    recordName(e.subjectId, e.subjectLabel);
    recordName(e.objectId, e.objectLabel);
    if (e.relationshipType !== 'ultimate_parent') continue;
    const known = parentEdgeOf.get(e.subjectId);
    if (!known || isNewerParentRecord(e, known)) parentEdgeOf.set(e.subjectId, e);
    const children = childrenOf.get(e.objectId) ?? new Set<string>();
    children.add(e.subjectId);
    childrenOf.set(e.objectId, children);
  }
  const index = { parentEdgeOf, childrenOf, nameOf };
  PARENT_INDEXES.set(edges, index);
  return index;
}

/**
 * Walks `ultimate_parent` links up to the top parent. When a company has had
 * several parents, the current or most recent record is followed. A company with no parent is
 * its own top parent. When companies name each other as parent there is no top
 * parent, so the company itself is returned with no subsidiaries and callers make
 * no ownership claim.
 */
export function resolveUltimateParent(
  orgId: string,
  edges: GraphEdgeRecord[]
): { parentId: string; parentName: string; subsidiaryIds: string[] } {
  const { parentEdgeOf, childrenOf, nameOf } = parentIndexOf(edges);
  const describe = (id: string, subsidiaryIds: string[]) => ({
    parentId: id,
    parentName: nameOf.get(id) ?? UNNAMED_ORGANIZATION,
    subsidiaryIds,
  });

  const parentOf = (id: string) => parentEdgeOf.get(id)?.objectId;
  const seen = new Set<string>([orgId]);
  let top = orgId;
  for (let next = parentOf(top); next !== undefined && next !== top; next = parentOf(top)) {
    if (seen.has(next)) return describe(orgId, []);
    seen.add(next);
    top = next;
  }
  return describe(top, Array.from(childrenOf.get(top) ?? []).filter((id) => id !== top));
}

/** `relationship-conflict`: two sources disagree. `revolving-door`: a former-official link. */
function conflictKindOf(edge: GraphEdgeRecord): 'relationship-conflict' | 'revolving-door' | null {
  if (edge.conflict) return 'relationship-conflict';
  return edge.relationshipType === 'former_official_of' ? 'revolving-door' : null;
}

/** Counts every record `extractConflictTriangles` would return without a limit. */
export function countConflictRecords(edges: GraphEdgeRecord[], filter = 'all'): number {
  let count = 0;
  for (const e of edges) {
    const kind = conflictKindOf(e);
    if (kind && (filter === 'all' || filter === kind)) count += 1;
  }
  return count;
}

/**
 * Lists relationship records whose sources disagree, and former-official links.
 * Each item is one record; either side can be a person or an organization.
 */
export function extractConflictTriangles(
  edges: GraphEdgeRecord[],
  limit = 60,
  filter = 'all'
): ConflictTriangleItem[] {
  const items: ConflictTriangleItem[] = [];
  for (const e of edges) {
    if (items.length >= limit) break;
    const kind = conflictKindOf(e);
    if (!kind || (filter !== 'all' && filter !== kind)) continue;
    items.push({
      id: e.key,
      conflictKind: kind,
      officialId: e.subjectId,
      subjectName: e.subjectLabel,
      organizationId: e.objectId,
      objectName: e.objectLabel,
      relationshipType: formatRelationshipLabel(e.relationshipType),
      roleDetail: e.roleDetail ?? '',
      jurisdictionOrBody: e.sourceCatalog,
      sourceCatalog: e.sourceCatalog,
      asOf: e.validFrom ?? '',
    });
  }
  return items;
}

export const UNLISTED_AGENCY = 'An agency not in the current directory';
export const AGENCY_REORGANIZATION_LABEL = 'Recorded in the federal agency registry';

/** A history step. `sourceNote` keeps the registry's research note out of the main text. */
export interface AgencyLineageStage extends LifecycleStage {
  sourceNote?: string;
}

/**
 * Builds an ordered agency historical lineage chain using refspec.agency-registry
 * succession events and current_successors.
 */
export function buildAgencyLineageStages(
  agencyIri: string,
  agencyNameByIri: Map<string, string>,
  successors: { original: string; successor: string }[],
  events: {
    event_id: string;
    effective_date: string;
    date_basis?: string;
    originals: string[];
    result: string;
  }[]
): AgencyLineageStage[] {
  const nameOf = (iri: string) => agencyNameByIri.get(iri) ?? UNLISTED_AGENCY;
  const stages: AgencyLineageStage[] = [];
  const matchingEvents = events
    .filter(
      (ev) =>
        ev.result === agencyIri ||
        (Array.isArray(ev.originals) && ev.originals.includes(agencyIri))
    )
    .sort((a, b) => (a.effective_date || '').localeCompare(b.effective_date || ''));

  for (const ev of matchingEvents) {
    const origNames = (ev.originals || []).map(nameOf).join(', ') || UNLISTED_AGENCY;
    stages.push({
      label: `${origNames} → ${nameOf(ev.result)}`,
      date: ev.effective_date || undefined,
      detail: AGENCY_REORGANIZATION_LABEL,
      ...(ev.date_basis ? { sourceNote: ev.date_basis } : {}),
      status: ev.result === agencyIri ? 'current' : 'complete',
    });
  }

  const succ = successors.find((s) => s.original === agencyIri);
  if (succ && stages.length === 0) {
    stages.push({
      label: `Succeeded by ${agencyNameByIri.get(succ.successor) ?? 'an agency not in the current directory'}`,
      detail: 'Current successor agency',
      status: 'current',
    });
  }

  return stages;
}

/**
 * Translates a search query across refspec's 30-scheme Vocabulary Atlas
 * using pref_label search + SKOS atlas-relations links.
 */
type AtlasConcept = {
  resource: string; pref_label: string; scheme: string;
  definition?: string | null; notations_json?: string;
};
type Relation = { subject: string; predicate: string; object: string };

function readCodes(raw?: string): string[] {
  if (!raw) return [];
  try {
    const codes = JSON.parse(raw);
    return Array.isArray(codes) ? codes.map(String) : [];
  } catch {
    // Expected: ignore malformed optional notations_json and treat as empty
    return [];
  }
}

export const topicKey = (text: string) => text.trim().toLowerCase().replace(/\s+/g, ' ');

const MIXED_CASE_NAMES: Record<string, string> = {
  Elibrary: 'eLibrary', Ecfr: 'eCFR', Courtlistener: 'CourtListener', Usaspending: 'USAspending',
};

export function schemeLabel(scheme: string) {
  return scheme.replace(/^urn:ref:atlas-resource-scheme:/, '').replace(/[:-]/g, ' ')
    .replace(/\b\w/g, letter => letter.toUpperCase())
    .replace(/\b(Crs|Api|Omb|Cfr|Lda|Usc|Fec|Naics|Gao|A11|Ferc|Sam|Cra)\b/g, word => word.toUpperCase())
    .replace(/\b(Elibrary|Ecfr|Courtlistener|Usaspending)\b/g, word => MIXED_CASE_NAMES[word]);
}

// The index lives with one release. Same-label records share a page while
// keeping their source identifiers, definitions and relationship directions.
export function createAtlas(concepts: AtlasConcept[], relations: Relation[], names = new Map<string, string>()) {
  const byId = new Map<string, AtlasConceptHit>();
  const byLabel = new Map<string, AtlasConceptHit[]>();
  for (const c of concepts) {
    if (!c.pref_label || !c.resource || byId.has(c.resource)) continue;
    const label = c.pref_label.trim();
    const hit: AtlasConceptHit = {
      resource: c.resource, label, scheme: c.scheme, schemeShortName: names.get(c.scheme) || schemeLabel(c.scheme),
      definition: c.definition || undefined, codes: readCodes(c.notations_json), related: [],
    };
    byId.set(c.resource, hit);
    const key = topicKey(label);
    const group = byLabel.get(key) ?? [];
    group.push(hit);
    byLabel.set(key, group);
  }
  for (const r of relations) {
    const from = byId.get(r.subject);
    const to = byId.get(r.object);
    if (!from || !to) continue;
    from.related.push({
      predicate: formatTopicRelationLabel(r.predicate),
      targetLabel: to.label, targetScheme: to.schemeShortName, targetResource: to.resource,
      crossVocabulary: from.scheme !== to.scheme,
    });
  }
  function exact(key: string) {
    return byLabel.get(topicKey(byId.get(key)?.label ?? key)) ?? [];
  }
  function search(input: string, scheme: string, limit: number, group = false) {
    const q = topicKey(input);
    const isIdentifier = !/\s/.test(q) && /\d/.test(q);
    const token = isIdentifier ? new RegExp('(?:^|[^a-z0-9])' + q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '(?:$|[^a-z0-9])') : null;
    const ranked: AtlasConceptHit[][] = [[], [], [], []];
    for (const [label, entries] of byLabel) {
      const rank = !q || label === q ? 0 : token ? (token.test(label) ? 2 : -1)
        : label.startsWith(q) ? 2 : label.includes(' ' + q) ? 3 : -1;
      for (const item of entries) {
        if (scheme && scheme !== 'all' && item.scheme !== scheme) continue;
        const code = item.codes.some(c => c.toLowerCase() === q) || item.resource.toLowerCase() === q
          || (isIdentifier && item.resource.toLowerCase().endsWith(':' + q));
        if (code || rank >= 0) ranked[code && rank !== 0 ? 1 : rank].push(item);
      }
    }
    const seen = new Set<string>();
    const results: AtlasConceptHit[] = [];
    for (const items of ranked) {
      for (const hit of items) {
        const key = topicKey(hit.label);
        if (group && seen.has(key)) continue;
        seen.add(key);
        results.push(hit);
        if (results.length >= limit) return results;
      }
    }
    return results;
  }
  return { exact, search };
}

export interface OrderedPathNode {
  id: string;
  label: string;
  kind: string;
}

export interface OrderedPathHop {
  edge: GraphEdgeRecord;
  /** 'forward' when edge.subjectId === previous node; 'reverse' when edge.objectId === previous node */
  direction: 'forward' | 'reverse';
  nextNode: OrderedPathNode;
}

export interface OrderedPathChain {
  startNode: OrderedPathNode;
  hops: OrderedPathHop[];
}

/**
 * Orients a shortest-path edge list sequentially from `result.fromId` to `result.toId`
 * so each entity in the chain (including shared bridge people/organizations) appears once.
 */
export function buildOrderedPathChain(
  result: GraphPathResult
): OrderedPathChain | null {
  if (!result.found || result.edges.length === 0) return null;

  const first = result.edges[0];
  const fromKey = result.fromId.trim().toLowerCase();

  let startNode: OrderedPathNode;
  if (first.subjectId.toLowerCase() === fromKey) {
    startNode = {
      id: first.subjectId,
      label: first.subjectLabel || result.fromLabel,
      kind: first.subjectKind,
    };
  } else if (first.objectId.toLowerCase() === fromKey) {
    startNode = {
      id: first.objectId,
      label: first.objectLabel || result.fromLabel,
      kind: first.objectKind,
    };
  } else if (result.edges.length > 1) {
    const second = result.edges[1];
    const secondIds = new Set([
      second.subjectId.toLowerCase(),
      second.objectId.toLowerCase(),
    ]);
    if (secondIds.has(first.subjectId.toLowerCase())) {
      startNode = {
        id: first.objectId,
        label: first.objectLabel || result.fromLabel,
        kind: first.objectKind,
      };
    } else {
      startNode = {
        id: first.subjectId,
        label: first.subjectLabel || result.fromLabel,
        kind: first.subjectKind,
      };
    }
  } else {
    startNode = {
      id: first.subjectId,
      label: first.subjectLabel || result.fromLabel,
      kind: first.subjectKind,
    };
  }

  const hops: OrderedPathHop[] = [];
  let currentId = startNode.id.toLowerCase();

  for (const edge of result.edges) {
    if (edge.subjectId.toLowerCase() === currentId) {
      const nextNode: OrderedPathNode = {
        id: edge.objectId,
        label: edge.objectLabel,
        kind: edge.objectKind,
      };
      hops.push({ edge, direction: 'forward', nextNode });
      currentId = nextNode.id.toLowerCase();
    } else {
      const nextNode: OrderedPathNode = {
        id: edge.subjectId,
        label: edge.subjectLabel,
        kind: edge.subjectKind,
      };
      hops.push({ edge, direction: 'reverse', nextNode });
      currentId = nextNode.id.toLowerCase();
    }
  }

  return { startNode, hops };
}

