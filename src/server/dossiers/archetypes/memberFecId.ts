import { asString as s } from '../../../utils/civicPrimitives.ts';
import type { RawDossierRow } from '../dossierHelpers.ts';

const FEC_CANDIDATE_ID_RE = /^([HSP])(\d)([A-Z]{2})(\d{5})$/;

export interface ResolvedFecCandidateIds {
  /** Best matching candidate ID for the member's current chamber and state, when available. */
  currentCandidateId?: string;
  /** Earlier-office or secondary FEC candidate IDs (e.g., Schumer's 1980 House H0NY16010). */
  priorCandidateIds: string[];
  /** Official FEC.gov candidate page for `currentCandidateId`. */
  candidateUrl?: string;
  /** True when the only candidate ID on file is for a different chamber/office than the current term. */
  isPriorOffice: boolean;
}

function officePrefixForChamber(chamberRaw: string): 'S' | 'H' | '' {
  const c = chamberRaw.trim().toLowerCase();
  if (c === 'sen' || c === 'senate') return 'S';
  if (c === 'rep' || c === 'house') return 'H';
  return '';
}

function normalizeCandidateIds(rawIds: readonly string[], fallbackCandidateId?: string): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of [...rawIds, fallbackCandidateId ?? '']) {
    const id = raw.trim().toUpperCase();
    if (!id || seen.has(id) || !FEC_CANDIDATE_ID_RE.test(id)) continue;
    seen.add(id);
    out.push(id);
  }
  return out;
}

function parseCandidateId(id: string): { office: string; yearDigit: number; state: string } | null {
  const match = FEC_CANDIDATE_ID_RE.exec(id);
  if (!match) return null;
  return { office: match[1], yearDigit: Number(match[2]), state: match[3] };
}

/**
 * Resolves the member's current FEC candidate ID from the full `members.fec_ids` list so a
 * sitting senator never displays a stale prior-office House ID (e.g. Charles E. Schumer:
 * `S8NY00082` instead of 1980 House ID `H0NY16010`).
 *
 * Only ever used inside the segregated Campaign & Political Filings section — never in the
 * Official Congressional Record identifiers card.
 */
export function resolveCurrentFecCandidateId(input: {
  fecIds: readonly string[];
  chamber: string;
  state: string;
  candidateHistoryRows?: readonly RawDossierRow[];
  fallbackCandidateId?: string;
}): ResolvedFecCandidateIds {
  const allIds = normalizeCandidateIds(input.fecIds, input.fallbackCandidateId);
  if (allIds.length === 0) {
    return { priorCandidateIds: [], isPriorOffice: false };
  }

  const targetOffice = officePrefixForChamber(input.chamber);
  const targetState = input.state.trim().toUpperCase();
  const hasPrincipalCommittee = new Set(
    (input.candidateHistoryRows ?? [])
      .filter((row) => /^C\d{8}$/i.test(s(row.principal_committee_id)))
      .map((row) => s(row.candidate_id).toUpperCase())
  );

  const scoreId = (id: string): number => {
    const parsed = parseCandidateId(id);
    if (!parsed) return 0;
    const officeMatch = targetOffice && parsed.office === targetOffice ? 40 : 0;
    const stateMatch = targetState && parsed.state === targetState ? 20 : 0;
    const senateTieBreak = !targetOffice && parsed.office === 'S' ? 10 : 0;
    const committeeBonus = hasPrincipalCommittee.has(id) ? 5 : 0;
    return officeMatch + stateMatch + senateTieBreak + committeeBonus;
  };

  const ranked = allIds.slice().sort((a, b) => {
    const diff = scoreId(b) - scoreId(a);
    if (diff !== 0) return diff;
    return b.localeCompare(a);
  });

  const currentCandidateId = ranked[0];
  const priorCandidateIds = ranked.slice(1);
  const parsedCurrent = parseCandidateId(currentCandidateId);
  const isPriorOffice = Boolean(
    targetOffice && parsedCurrent && parsedCurrent.office !== targetOffice
  );

  return {
    currentCandidateId,
    priorCandidateIds,
    candidateUrl: `https://www.fec.gov/data/candidate/${encodeURIComponent(currentCandidateId)}/`,
    isPriorOffice,
  };
}
