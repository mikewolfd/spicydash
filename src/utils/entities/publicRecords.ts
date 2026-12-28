import type { Attribution, Provenance } from '../../types/recordEvidence.ts';

type Fields = Record<string, unknown>;
export const VISIBILITY_COLUMNS = ['status', 'withdrawn', 'visibility_rank', 'attr_group_id'] as const;

const fields = (value: unknown): value is Fields => typeof value === 'object' && value !== null && !Array.isArray(value);

export const PROVENANCE_LABEL: Record<Provenance, string> = {
  ASSERTED: 'Official Record',
  DERIVED: 'Computed Connection',
  HYPOTHESIS_SIGNAL: 'Unverified Lead — Check Before Citing',
};

export function provenanceOf(value: unknown): Provenance | undefined {
  if (!fields(value)) return undefined;
  const labels = [value.provenance, value.provenance_tier, value.assertion_basis, value.tier];
  if (labels.includes('HYPOTHESIS_SIGNAL')) return 'HYPOTHESIS_SIGNAL';
  const tier = labels.find((label) => label != null);
  return tier === 'ASSERTED' || tier === 'DERIVED' || tier === 'HYPOTHESIS_SIGNAL' ? tier : undefined;
}

/** Missing metadata on older public releases is not a declaration of public-domain status. */
export function attributionOf(value: unknown, groups?: unknown): Attribution | undefined {
  if (!fields(value)) return undefined;
  const rank = Object.hasOwn(value, 'visibility_rank') ? value.visibility_rank : value.visibilityRank;
  if (rank === 0 || rank === BigInt(0)) return { license: 'CC0-1.0' };
  if (rank !== 1 && rank !== BigInt(1)) return undefined;
  const id = value.attr_group_id ?? value.attrGroupId;
  if (!(typeof id === 'string' || typeof id === 'bigint' || Number.isSafeInteger(id))) return undefined;
  const group = String(id).trim();
  if (!group || group.startsWith('-')) return undefined;
  const sources = fields(groups) ? groups[group] : undefined;
  return {
    license: 'CC-BY-NC-4.0', group,
    ...(Array.isArray(sources) && sources.every((s) => typeof s === 'string') ? { sources } : {}),
  };
}

/** Apply before discarding wire fields, including flags on endpoints or nested references. */
export function isPublicRecord(value: unknown): boolean {
  if (!fields(value)) return false;
  for (const [key, field] of Object.entries(value)) {
    if (/(^|_)(status|resolution_status)$|Status$/.test(key) && String(field).trim().toLowerCase() === 'withdrawn') return false;
    if ((key === 'withdrawn' || key.endsWith('_withdrawn') || key.endsWith('Withdrawn')) && field !== false && field != null) return false;
    if (field === 'enclave_private' || (key === 'audience' && field === 'internal')) return false;
    if ((key === 'visibility_rank' || key === 'visibilityRank') && !attributionOf(value)) return false;
  }
  return true;
}

/** A path or citation is indivisible. Dropping one hidden endpoint would invent a different claim. */
export function safeRecordTree(value: unknown): boolean {
  if (Array.isArray(value)) return value.every(safeRecordTree);
  return !fields(value) || (isPublicRecord(value) && Object.values(value).every(safeRecordTree));
}

export function creditsOf(value: unknown, groups?: unknown): Attribution[] {
  const found = new Map<string, Attribution>();
  function visit(item: unknown): void {
    if (Array.isArray(item)) item.forEach(visit);
    if (!fields(item)) return;
    const credit = attributionOf(item, groups);
    if (credit) found.set(credit.group ?? credit.license, credit);
    Object.values(item).forEach(visit);
  }
  visit(value);
  return [...found.values()];
}

export function creditLine(credit: Attribution): string {
  if (credit.license === 'CC0-1.0') return 'CC0-1.0 · Public domain';
  return `CC-BY-NC-4.0 · ${credit.sources?.length ? credit.sources.join(', ') + ' · ' : ''}Attribution group ${credit.group}`;
}

/** A lower-level lead can never be promoted by an asserted label on its container. */
export function containsLead(value: unknown): boolean {
  if (Array.isArray(value)) return value.some(containsLead);
  return fields(value) && (provenanceOf(value) === 'HYPOTHESIS_SIGNAL' || Object.values(value).some(containsLead));
}
