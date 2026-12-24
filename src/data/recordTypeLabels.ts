import type { EntityArchetypeId } from '../types/navigation.ts';
import { fromDefinitions } from './recordDefinitions.ts';

export interface RecordTypeLabel {
  singular: string;
  plural: string;
}

/**
 * Natural singular and plural names for every record type.
 * Used everywhere a record type appears in sentences, not-found messages,
 * counts, and loading labels (e.g., "No bill was found" instead of
 * "No bill and text changes record was found").
 */
export const RECORD_TYPE_LABELS: Record<EntityArchetypeId, RecordTypeLabel> = {
  'member-of-congress': { singular: 'member of Congress', plural: 'members of Congress' },
  'federal-judge': { singular: 'federal judge', plural: 'federal judges' },
  'executive-official': { singular: 'executive official', plural: 'executive officials' },
  'lobbyist-witness': { singular: 'lobbyist or witness', plural: 'lobbyists and witnesses' },
  'corporate-insider': { singular: 'corporate insider', plural: 'corporate insiders' },
  'healthcare-provider': { singular: 'healthcare provider', plural: 'healthcare providers' },
  'corporate-family': { singular: 'company', plural: 'companies' },
  'nonprofit-527': { singular: 'nonprofit or 527 group', plural: 'nonprofits and 527 groups' },
  'pac-committee': { singular: 'PAC or committee', plural: 'PACs and committees' },
  'hospital-research': {
    singular: 'university, hospital, or research center',
    plural: 'universities, hospitals and research centers',
  },
  'federal-agency': { singular: 'federal agency', plural: 'federal agencies' },
  'foreign-principal': { singular: 'foreign client or U.S. agent', plural: 'foreign clients and U.S. agents' },
  'congressional-committee': { singular: 'congressional committee', plural: 'congressional committees' },
  'popular-act': { singular: 'federal law', plural: 'federal laws' },
  'usc-section': { singular: 'U.S. Code section', plural: 'U.S. Code sections' },
  'bill-diff': { singular: 'bill', plural: 'bills' },
  'federal-rule': { singular: 'federal rule', plural: 'federal rules' },
  'executive-order': { singular: 'executive order', plural: 'executive orders' },
  'court-case': { singular: 'court case', plural: 'court cases' },
  court: { singular: 'court', plural: 'courts' },
  'hearing-video': { singular: 'congressional hearing', plural: 'congressional hearings' },
  'atlas-concept': { singular: 'policy topic', plural: 'policy topics' },
  'place-district': { singular: 'district or place', plural: 'districts and places' },
  ...fromDefinitions(({ singular, plural }) => ({ singular, plural })),
};

export function getRecordTypeLabel(
  archetype: EntityArchetypeId | string,
  count = 1
): string {
  const entry = RECORD_TYPE_LABELS[archetype as EntityArchetypeId];
  if (!entry) return count === 1 ? 'public record' : 'public records';
  return count === 1 ? entry.singular : entry.plural;
}

export function getCapitalizedRecordTypeLabel(
  archetype: EntityArchetypeId | string,
  count = 1
): string {
  const raw = getRecordTypeLabel(archetype, count);
  return raw.charAt(0).toUpperCase() + raw.slice(1);
}
