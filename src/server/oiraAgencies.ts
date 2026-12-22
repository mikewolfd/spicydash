import type { CivicDestination } from '../types/navigation.ts';
import { isPlaceholderEntityKey } from '../utils/civicPrimitives.ts';
import {
  findAgencyRecord,
  matchesExternalAgencyName,
  type AgencyLookupCandidate,
} from '../utils/federalAgencyMatching.ts';

/**
 * Finds the agency page for an OIRA agency code and name. Codes repeat across departments
 * ("FSA" is both Farm Service Agency and Federal Student Aid) and so do office names, so a
 * page is linked only when the name leads to it and the code does not point elsewhere.
 */
export function resolveOiraAgency(
  agencies: AgencyLookupCandidate[],
  code: string,
  name: string
): CivicDestination | undefined {
  if (isPlaceholderEntityKey(name)) return undefined;
  const byCode = isPlaceholderEntityKey(code) ? undefined : findAgencyRecord(agencies, code);
  const byName = findAgencyRecord(agencies, name);
  const namesAgree = byCode && matchesExternalAgencyName(name, '', byCode.name);
  const agency = byName && byCode && byName !== byCode ? undefined : byName ?? (namesAgree ? byCode : undefined);
  return agency ? { kind: 'archetype', archetype: 'federal-agency', key: agency.resource_iri } : undefined;
}

/** Agency links repeat on thousands of rows, so each code and name pair is resolved once. */
export function oiraAgencyLinker(agencies: AgencyLookupCandidate[]) {
  const known = new Map<string, CivicDestination | undefined>();
  return (code: string, name: string): CivicDestination | undefined => {
    const key = `${code}|${name}`;
    if (!known.has(key)) known.set(key, resolveOiraAgency(agencies, code, name));
    return known.get(key);
  };
}
