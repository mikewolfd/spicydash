import type {
  AtlasConceptHit,
  ConflictTriangleItem,
  GraphEdgeRecord,
  GraphPathResult,
  LifecycleStage,
} from '../types/civic.ts';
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
      // Skip non-JS regex dialects gracefully
    }
  }
  return matches;
}

/**
 * Bidirectional / bounded BFS shortest-path finder over standing graph edges.
 * Enforces hard maxHops (<= 4) and maxVisitedNodes bounds for fast, safe traversal.
 */
export function findShortestGraphPath(
  edges: GraphEdgeRecord[],
  startId: string,
  targetId: string,
  maxHops = 4,
  maxVisitedNodes = 8000
): GraphPathResult {
  const safeMaxHops = Math.max(1, Math.min(4, maxHops));
  const adjacency = new Map<string, { neighbor: string; edge: GraphEdgeRecord }[]>();
  const labels = new Map<string, string>();

  for (const e of edges) {
    if (!e.subjectId || !e.objectId) continue;
    labels.set(e.subjectId, e.subjectLabel || e.subjectId);
    labels.set(e.objectId, e.objectLabel || e.objectId);
    if (!adjacency.has(e.subjectId)) adjacency.set(e.subjectId, []);
    if (!adjacency.has(e.objectId)) adjacency.set(e.objectId, []);
    adjacency.get(e.subjectId)!.push({ neighbor: e.objectId, edge: e });
    adjacency.get(e.objectId)!.push({ neighbor: e.subjectId, edge: e });
  }

  const fromLabel = labels.get(startId) ?? startId;
  const toLabel = labels.get(targetId) ?? targetId;

  if (startId === targetId) {
    return {
      fromId: startId,
      fromLabel,
      toId: targetId,
      toLabel,
      found: true,
      hopCount: 0,
      edges: [],
      note: 'Both names point to the same public record.',
    };
  }

  const visited = new Set<string>([startId]);
  const parentEdge = new Map<string, { prev: string; edge: GraphEdgeRecord }>();
  let frontier: string[] = [startId];

  for (let depth = 1; depth <= safeMaxHops && frontier.length > 0; depth++) {
    const nextFrontier: string[] = [];
    for (const node of frontier) {
      const neighbors = adjacency.get(node) ?? [];
      for (const { neighbor, edge } of neighbors) {
        if (visited.has(neighbor)) continue;
        visited.add(neighbor);
        parentEdge.set(neighbor, { prev: node, edge });

        if (neighbor === targetId) {
          const pathEdges: GraphEdgeRecord[] = [];
          let curr = targetId;
          while (curr !== startId) {
            const step = parentEdge.get(curr);
            if (!step) break;
            pathEdges.unshift(step.edge);
            curr = step.prev;
          }
          return {
            fromId: startId,
            fromLabel,
            toId: targetId,
            toLabel,
            found: true,
            hopCount: pathEdges.length,
            edges: pathEdges,
            note: `Found a verified ${pathEdges.length}-step connection across ${visited.size.toLocaleString('en-US')} public records.`,
          };
        }

        if (visited.size < maxVisitedNodes) {
          nextFrontier.push(neighbor);
        }
      }
    }
    frontier = nextFrontier;
  }

  return {
    fromId: startId,
    fromLabel,
    toId: targetId,
    toLabel,
    found: false,
    hopCount: 0,
    edges: [],
    note: `No connection found within ${safeMaxHops} steps across ${visited.size.toLocaleString('en-US')} public records.`,
  };
}

/**
 * Resolves any organization entity up to its canonical Ultimate Parent using
 * spicyentities.projected_relationships (`ultimate_parent` / `connected_organization`).
 */
export function resolveUltimateParent(
  orgId: string,
  edges: GraphEdgeRecord[]
): { parentId: string; parentName: string; subsidiaryIds: string[] } {
  const parentMap = new Map<string, { id: string; name: string }>();
  const childrenMap = new Map<string, Set<string>>();

  for (const e of edges) {
    if (e.relationshipType === 'ultimate_parent') {
      parentMap.set(e.subjectId, { id: e.objectId, name: e.objectLabel });
      if (!childrenMap.has(e.objectId)) childrenMap.set(e.objectId, new Set());
      childrenMap.get(e.objectId)!.add(e.subjectId);
    }
  }

  let current = orgId;
  let currentName = orgId;
  const seen = new Set<string>([orgId]);
  while (parentMap.has(current)) {
    const next = parentMap.get(current)!;
    if (seen.has(next.id)) break;
    seen.add(next.id);
    current = next.id;
    currentName = next.name;
  }

  const subsidiaries = Array.from(childrenMap.get(current) ?? []);
  return {
    parentId: current,
    parentName: currentName,
    subsidiaryIds: subsidiaries,
  };
}

/**
 * Extracts verified conflict triangles and pre-flagged `conflict: true` edges
 * from spicyentities standing relationships.
 */
export function extractConflictTriangles(
  edges: GraphEdgeRecord[],
  limit = 60,
  filter = 'all'
): ConflictTriangleItem[] {
  const items: ConflictTriangleItem[] = [];

  for (const e of edges) {
    if (!e.conflict && e.relationshipType !== 'former_official_of') continue;
    const kind: ConflictTriangleItem['conflictKind'] = e.conflict
      ? 'relationship-conflict'
      : e.relationshipType === 'former_official_of'
        ? 'revolving-door'
        : 'ownership-interlock';

    if (filter !== 'all' && filter !== kind) continue;
    items.push({
      id: e.key,
      conflictKind: kind,
      officialId: e.subjectId,
      officialName: e.subjectLabel,
      organizationId: e.objectId,
      organizationName: e.objectLabel,
      relationshipType: formatRelationshipLabel(e.relationshipType),
      roleDetail: e.roleDetail || 'Public filing record',
      jurisdictionOrBody: e.sourceCatalog,
      sourceCatalog: e.sourceCatalog,
      asOf: e.validFrom || 'Current release',
    });

    if (items.length >= limit) break;
  }

  return items;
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
): LifecycleStage[] {
  const stages: LifecycleStage[] = [];
  const matchingEvents = events
    .filter(
      (ev) =>
        ev.result === agencyIri ||
        (Array.isArray(ev.originals) && ev.originals.includes(agencyIri))
    )
    .sort((a, b) => (a.effective_date || '').localeCompare(b.effective_date || ''));

  for (const ev of matchingEvents) {
    const origNames = (ev.originals || [])
      .map((o) => agencyNameByIri.get(o) ?? o.split(':').pop() ?? o)
      .join(', ');
    const resName = agencyNameByIri.get(ev.result) ?? ev.result.split(':').pop() ?? ev.result;
    stages.push({
      label: `${origNames} → ${resName}`,
      date: ev.effective_date || undefined,
      detail: ev.date_basis || 'Recorded federal agency reorganization',
      status: ev.result === agencyIri ? 'current' : 'complete',
    });
  }

  const succ = successors.find((s) => s.original === agencyIri);
  if (succ && stages.length === 0) {
    stages.push({
      label: `Succeeded by ${agencyNameByIri.get(succ.successor) ?? succ.successor}`,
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
  } catch { return []; }
}

export const topicKey = (text: string) => text.trim().toLowerCase().replace(/\s+/g, ' ');

export function schemeLabel(scheme: string) {
  return scheme.replace(/^urn:ref:atlas-resource-scheme:/, '').replace(/[:-]/g, ' ')
    .replace(/\b\w/g, letter => letter.toUpperCase())
    .replace(/\b(Crs|Api|Omb|Cfr|Lda|Usc|Fec|Naics|Gao|A11)\b/g, word => word.toUpperCase());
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

export function queryAtlasVocabularyBridge(
  query: string, schemeFilter: string, concepts: AtlasConcept[], relations: Relation[], limit = 24,
) {
  return createAtlas(concepts, relations).search(query, schemeFilter, limit);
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

