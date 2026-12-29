import type { GraphEdgeRecord } from '../../../types/graph.ts';
import {
  asNumber as n,
  asString as s,
} from '../../../utils/civicPrimitives.ts';
import { logDegradedRead } from '../../logger.ts';
import {
  dossierIsoDay,
  requireReadableSource,
  type RawDossierRow,
} from '../dossierHelpers.ts';
import { readFiledRows } from '../keyedReads.ts';
import { courtHashOf, FJC_SERVICE_TERMS } from './judgeTables.ts';

/** A judge's term on one court, keyed by the judge ID and court ID the graph edge carries. */
interface CourtTerm {
  ordinal: number;
  seniorDate: string;
  endDate: string;
  endReason: string;
}

const termKey = (judgeId: string, courtHash: string): string => `${judgeId}|${courtHash}`;

const personCourtKey = (edge: GraphEdgeRecord): string => `${edge.subjectId}|${edge.objectId}`;

/** Latest term per judge and court; a judge can return to the same court. */
export function indexCourtTerms(termRows: RawDossierRow[]): Map<string, CourtTerm> {
  const terms = new Map<string, CourtTerm>();
  for (const row of termRows) {
    const judgeId = s(row.nid);
    const courtHash = courtHashOf(row.court_label_id);
    if (!judgeId || !courtHash) continue;
    const key = termKey(judgeId, courtHash);
    const ordinal = n(row.service_ordinal);
    const known = terms.get(key);
    if (known && known.ordinal > ordinal) continue;
    terms.set(key, {
      ordinal,
      seniorDate: dossierIsoDay(row.senior_status_date),
      endDate: dossierIsoDay(row.termination_date),
      endReason: s(row.termination_reason_raw),
    });
  }
  return terms;
}

function applyTerm(edge: GraphEdgeRecord, term: CourtTerm | undefined): GraphEdgeRecord {
  if (!term || (!term.seniorDate && !term.endDate)) return edge;
  const status = [
    term.seniorDate && `Senior status ${term.endDate ? 'from' : 'since'} ${term.seniorDate}`,
    term.endDate && `Service ended ${term.endDate}${term.endReason ? ` (${term.endReason})` : ''}`,
  ].filter(Boolean);
  return {
    ...edge,
    isCurrent: false,
    // Active service ends at senior status. A justice who retired can live, and keep that status, for years.
    validThrough: term.seniorDate || term.endDate,
    roleDetail: [edge.roleDetail, ...status].filter(Boolean).join(' · '),
  };
}

/** The judge and the court that a bench edge names by their official IDs. */
function judgeOfEdge(edge: GraphEdgeRecord): { judgeId: string; courtHash: string } | null {
  if (edge.relationshipType !== 'judge_of') return null;
  const ids = edge.key.match(/^fjc:([^|]+)\|judge_of\|fjc_court_label:([0-9a-f]+)$/i);
  return ids ? { judgeId: ids[1], courtHash: ids[2] } : null;
}

/**
 * Marks judges who retired or took senior status. A bench edge names its judge and court
 * by Federal Judicial Center ID, so a father and son with one name are never mixed up.
 */
export function reconcileCourtJudgeEdges(
  edges: GraphEdgeRecord[],
  terms: Map<string, CourtTerm>
): GraphEdgeRecord[] {
  const termByPersonCourt = new Map<string, CourtTerm>();
  for (const edge of edges) {
    const ids = judgeOfEdge(edge);
    const term = ids ? terms.get(termKey(ids.judgeId, ids.courtHash)) : undefined;
    if (term) termByPersonCourt.set(personCourtKey(edge), term);
  }
  return edges.map((edge) =>
    edge.relationshipType === 'judge_of' || edge.relationshipType === 'appointed_to'
      ? applyTerm(edge, termByPersonCourt.get(personCourtKey(edge)))
      : edge
  );
}

/** Throws when the terms cannot be read, so a failure is never kept as "all active". */
export async function loadCourtTerms(edges: GraphEdgeRecord[]): Promise<Map<string, CourtTerm>> {
  const benches = edges.flatMap((edge) => judgeOfEdge(edge) ?? []);
  const judges = new Set(benches.map(({ judgeId }) => judgeId));
  const courts = new Set(benches.map(({ courtHash }) => courtHash));
  // A court's page has many judges of one court, and a judge's page has one judge of a few courts.
  const keys = judges.size < courts.size ? [...judges] : [...courts].map((hash) => `court:${hash}`);
  const slice = await readFiledRows(FJC_SERVICE_TERMS, keys);
  requireReadableSource(slice, 'Federal judge service terms');
  return indexCourtTerms(slice.rows);
}

/**
 * The edges of any record, with the end of each judge's active service. Every list of connections
 * goes through this, so that a page and its list never disagree. A failed read leaves the edges as they are.
 */
export async function withJudgeStatus(edges: GraphEdgeRecord[]): Promise<GraphEdgeRecord[]> {
  if (!edges.some(judgeOfEdge)) return edges;
  try {
    return reconcileCourtJudgeEdges(edges, await loadCourtTerms(edges));
  } catch (err) {
    logDegradedRead('multiCatalog', 'withJudgeStatus', err);
    return edges;
  }
}
