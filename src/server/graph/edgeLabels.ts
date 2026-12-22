import type { GraphEdgeRecord } from '../../types/graph.ts';
import { cleanRoleDetail, normalizeDisplayName } from '../../utils/displayNormalization.ts';
import { formatNominationRecordLabel } from '../../utils/federalAgencyProfile.ts';
import { formatRelationshipLabel } from '../../utils/formatters.ts';

const MAX_WITNESS_ROLE_CHARS = 48;

/** True when a label is only a source record id, which tells a reader nothing. */
function isRecordIdLabel(label: string): boolean {
  return /^(?:[0-9a-f]{10,}|\d{3,})$/i.test(label.trim());
}

/** Names one person or organization in one role, for charts and filters that count each role separately. */
export function formatNameInRole(name: string, relationshipType: string): string {
  return `${normalizeDisplayName(name)}: ${formatRelationshipLabel(relationshipType)}`;
}

/** Counts the endpoints with only a record id for a name, so lists can show named ones first. */
export function countUnnamedEndpoints(edge: GraphEdgeRecord): number {
  return Number(isRecordIdLabel(edge.subjectLabel)) + Number(isRecordIdLabel(edge.objectLabel));
}

function describeRecordId(id: string, edge: GraphEdgeRecord): string {
  if (edge.relationshipType === 'former_official_of') {
    return /^\d+$/.test(id) ? `Former official (LDA #${id})` : 'Former agency official';
  }
  if (edge.relationshipType === 'testified_representing') {
    const role = cleanRoleDetail(edge.roleDetail);
    return role && role.length <= MAX_WITNESS_ROLE_CHARS && !isRecordIdLabel(role)
      ? `Witness: ${role}`
      : `Congressional witness (#${id.slice(0, 6)})`;
  }
  return `Connected record (#${id.slice(0, 6)})`;
}

/** Names nominations and tidies the names and role on a relationship. Record ids stay as they are. */
export function formatEdgeNames(edge: GraphEdgeRecord): GraphEdgeRecord {
  const isNomination = (id: string, label: string) =>
    Boolean(formatNominationRecordLabel(id) || formatNominationRecordLabel(label));
  const formatName = (label: string) =>
    formatNominationRecordLabel(label) ?? normalizeDisplayName(label);
  return {
    ...edge,
    subjectKind: isNomination(edge.subjectId, edge.subjectLabel) ? 'nomination' : edge.subjectKind,
    objectKind: isNomination(edge.objectId, edge.objectLabel) ? 'nomination' : edge.objectKind,
    subjectLabel: formatName(edge.subjectLabel),
    objectLabel: formatName(edge.objectLabel),
    roleDetail: cleanRoleDetail(edge.roleDetail),
  };
}

/** As `formatEdgeNames`, and says what a record is when its only name is a record id. */
export function formatEdgeForReader(edge: GraphEdgeRecord): GraphEdgeRecord {
  const named = formatEdgeNames(edge);
  const describe = (label: string, formatted: string) =>
    isRecordIdLabel(label) ? describeRecordId(label.trim(), edge) : formatted;
  return {
    ...named,
    subjectLabel: describe(edge.subjectLabel, named.subjectLabel),
    objectLabel: describe(edge.objectLabel, named.objectLabel),
  };
}
