import type { GraphEdgeRecord } from '../../../types/graph.ts';
import {
  asNumber as n,
  asString as s,
} from '../../../utils/civicPrimitives.ts';
import {
  dossierIsoDay,
  readWholeDossierTable,
  requireReadableSource,
  type RawDossierRow,
} from '../dossierHelpers.ts';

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
    const courtHash = s(row.court_label_id).split(':').pop() ?? '';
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
  const status = term.endDate
    ? `Service ended ${term.endDate}${term.endReason ? ` (${term.endReason})` : ''}`
    : `Senior status since ${term.seniorDate}`;
  return {
    ...edge,
    isCurrent: false,
    validThrough: term.endDate || term.seniorDate,
    roleDetail: [edge.roleDetail, status].filter(Boolean).join(' · '),
  };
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
    if (edge.relationshipType !== 'judge_of') continue;
    const ids = edge.key.match(/^fjc:([^|]+)\|judge_of\|fjc_court_label:([0-9a-f]+)$/i);
    const term = ids ? terms.get(termKey(ids[1], ids[2])) : undefined;
    if (term) termByPersonCourt.set(personCourtKey(edge), term);
  }
  return edges.map((edge) =>
    edge.relationshipType === 'judge_of' || edge.relationshipType === 'appointed_to'
      ? applyTerm(edge, termByPersonCourt.get(personCourtKey(edge)))
      : edge
  );
}

/** Throws when the term table cannot be read, so a failure is never kept as "all active". */
export async function loadCourtTerms(): Promise<Map<string, CourtTerm>> {
  const slice = await readWholeDossierTable('fjc_service_terms', [
    'nid',
    'service_ordinal',
    'court_label_id',
    'senior_status_date',
    'termination_date',
    'termination_reason_raw',
  ]);
  requireReadableSource(slice, 'Federal judge service terms');
  return indexCourtTerms(slice.rows);
}
