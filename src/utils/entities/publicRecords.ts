import type { Attribution, Provenance } from '../../types/recordEvidence.ts';

type Fields = Record<string, unknown>;
export const RECORD_ACCESS_COLUMNS = ['status', 'withdrawn', 'audience', 'audienceScope', 'audience_scope'] as const;
export const VISIBILITY_COLUMNS = [...RECORD_ACCESS_COLUMNS, 'visibility_rank', 'attr_group_id'] as const;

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
    if (/(^|_)(status|resolution_status)$|Status$/.test(key) && /^(withdrawn|withheld)$/i.test(String(field).trim())) return false;
    if (key === 'withheld' && (field === true || field === 1)) return false;
    if ((key === 'withdrawn' || key.endsWith('_withdrawn') || key.endsWith('Withdrawn')) && field !== false && field !== 0 && field !== BigInt(0) && field != null) return false;
    if ((key === 'audience' || key === 'audienceScope' || key === 'audience_scope') &&
        typeof field === 'string' && field !== 'publishable') return false;
    if ((key === 'visibility_rank' || key === 'visibilityRank') && !attributionOf(value)) return false;
  }
  return true;
}

type TablePart = 'tables' | 'rows' | 'cells';

function checkTree(value: unknown, part?: TablePart): boolean {
  if (Array.isArray(value)) return value.every((item) => checkTree(item, part));
  if (!fields(value)) return true;
  // In a dossier's rendered table, "Withdrawn" describes a rule, nomination or protest.
  // Only the formatted status cell gets this exception. Keep checking the row and its references.
  const record = part === 'cells' && typeof value.status === 'string' ? { ...value, status: undefined } : value;
  if (!isPublicRecord(record)) return false;
  return Object.entries(record).every(([key, child]) => {
    if (key === 'tables' && typeof record.archetype === 'string') return checkTree(child, 'tables');
    if (part === 'tables' && key === 'rows') return checkTree(child, 'rows');
    if (part === 'rows' && key === 'cells') return checkTree(child, 'cells');
    return checkTree(child);
  });
}

/** A path or citation is indivisible. Dropping one hidden endpoint would invent a different claim. */
export function safeRecordTree(value: unknown): boolean {
  return checkTree(value);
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
