import type { ProviderLink } from '../types/providerOwnership.ts';
import { containsLead, creditsOf, safeRecordTree } from './entities/publicRecords.ts';
import { asString, formatIsoDate } from './civicPrimitives.ts';

export const PROVIDER_ROLES: Readonly<Record<string, string>> = {
  cms_direct_owner_of: 'Direct owner of',
  cms_indirect_owner_of: 'Indirect owner of',
  cms_managing_control_of: 'Manages',
  cms_chow_successor_of: 'Took over from',
};

export const isHeuristic = (link: ProviderLink) => link.grade === 'E4' || link.grade === 'E5';

export function providerLink(row: Record<string, unknown>, groups?: unknown): ProviderLink | undefined {
  const role = PROVIDER_ROLES[asString(row.relationship_type)];
  if (!role || !safeRecordTree(row) || row.audience !== 'publishable' || row.conflict !== false ||
      typeof row.assumed_open !== 'boolean' || row.cycle_quarantined || row.quarantined) return undefined;
  const grade = row.evidence_grade;
  const from = asString(row.subject_entity_id);
  const to = asString(row.object_entity_id);
  if (!from || !to || from === to) return undefined;
  const facts = { from, to, role, date: formatIsoDate(row.valid_from), assumedOpen: row.assumed_open,
    credits: creditsOf(row, groups) };
  if (grade === 'E4' || grade === 'E5') return { ...facts, grade };
  if (containsLead(row)) return undefined;
  if (grade === 'E1' || grade === 'E2' || grade === 'E3') return { ...facts, grade };
  // Enrollment filings have two agency identifiers, even in releases without cross-source grades.
  // Keep them in their own list. They are never evidence of an identity match across sources.
  if (grade == null && row.subject_system === 'cms_pac_id' && row.object_system === 'cms_pac_id' &&
      row.subject_identifier && row.object_identifier && asString(row.asserted_by).startsWith('cms:')) {
    return { ...facts, grade: 'as-filed' };
  }
  return undefined;
}

export function providerLane(link: ProviderLink): string | undefined {
  if (typeof link.assumedOpen !== 'boolean') return undefined;
  if (link.grade === 'as-filed') return link.assumedOpen ? 'filings-open' : 'filings';
  if (isHeuristic(link)) return link.assumedOpen ? 'leads-open' : 'leads';
  if (link.grade === 'E1' || link.grade === 'E2' || link.grade === 'E3') return link.assumedOpen ? 'open' : 'strict';
  return undefined;
}
