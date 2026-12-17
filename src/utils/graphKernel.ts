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
  limit = 60
): ConflictTriangleItem[] {
  const items: ConflictTriangleItem[] = [];

  for (const e of edges) {
    if (!e.conflict && e.relationshipType !== 'former_official_of') continue;
    const kind: ConflictTriangleItem['conflictKind'] = e.conflict
      ? 'relationship-conflict'
      : e.relationshipType === 'former_official_of'
        ? 'revolving-door'
        : 'ownership-interlock';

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
export function queryAtlasVocabularyBridge(
  query: string,
  schemeFilter: string,
  concepts: { resource: string; pref_label: string; definition?: string | null; scheme: string }[],
  relations: { subject: string; predicate: string; object: string }[],
  limit = 24
): AtlasConceptHit[] {
  const q = query.trim().toLowerCase();
  const conceptByIri = new Map(concepts.map((c) => [c.resource, c]));
  const relsBySubject = new Map<string, { predicate: string; object: string }[]>();

  for (const r of relations) {
    if (!relsBySubject.has(r.subject)) relsBySubject.set(r.subject, []);
    relsBySubject.get(r.subject)!.push({ predicate: r.predicate, object: r.object });
  }

  const formatScheme = (s: string) =>
    s
      .replace(/^urn:ref:atlas-resource-scheme:/, '')
      .replace(/[:-]/g, ' ')
      .replace(/\b\w/g, (ch) => ch.toUpperCase());

  const isIdLike =
    Boolean(q) &&
    (/^\d[\d\-:./]{1,20}$/.test(q) ||
      /^\d{2,3}-pn-\d+$/i.test(q) ||
      (!/\s/.test(q) && /\d/.test(q) && q.length <= 20 && /^[a-z0-9\-:._/]+$/i.test(q)));
  const escapedQ = q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const exactTokenRe = q ? new RegExp(`(?:^|[^a-z0-9])${escapedQ}(?:$|[^a-z0-9])`, 'i') : null;

  const hits: AtlasConceptHit[] = [];
  for (const c of concepts) {
    if (schemeFilter && schemeFilter !== 'all' && c.scheme !== schemeFilter) continue;
    const label = c.pref_label || '';
    if (q) {
      if (isIdLike) {
        // For identifier-like queries (e.g. "24-30"), require an exact resource suffix or whole-token match in pref_label,
        // NEVER arbitrary substring hits inside unrelated court URNs or numeric strings.
        const resourceTail = (c.resource.split(':').pop() || '').toLowerCase();
        const labelMatch = Boolean(exactTokenRe && exactTokenRe.test(label));
        if (resourceTail !== q && !labelMatch) {
          continue;
        }
      } else if (
        !label.toLowerCase().includes(q) &&
        !c.resource.toLowerCase().includes(q)
      ) {
        continue;
      }
    }

    const outgoing = relsBySubject.get(c.resource) ?? [];
    const related = outgoing.slice(0, 6).map((rel) => {
      const target = conceptByIri.get(rel.object);
      const predLabel = formatTopicRelationLabel(rel.predicate);
      return {
        predicate: predLabel,
        targetLabel: target?.pref_label ?? rel.object.split(':').pop() ?? rel.object,
        targetScheme: target ? formatScheme(target.scheme) : 'Other Federal Directory',
        targetResource: rel.object,
      };
    });

    hits.push({
      resource: c.resource,
      label,
      scheme: c.scheme,
      schemeShortName: formatScheme(c.scheme),
      definition: c.definition || undefined,
      related,
    });
    if (hits.length >= limit) break;
  }

  return hits;
}
