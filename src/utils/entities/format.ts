import type { EntitiesTab } from '../../types/spicyEntities.ts';
import { findDirectionalLabel, type RelationshipPerspective } from '../formatters.ts';
import { formatRecordDate, formatRecordDateRange } from '../recordDates.ts';
import { classifyFetchError } from '../userSafeError.ts';

export function isSafeHttpsHref(href: string | undefined): href is string {
  if (typeof href !== 'string' || !href.trim()) return false;
  try {
    const parsed = new URL(href);
    return parsed.protocol === 'https:' && !parsed.username && !parsed.password;
  } catch {
    // Expected: malformed URLs are treated as unsafe and never rendered as links.
    return false;
  }
}

/** Types whose name in the source does not read as "[first name] ... [second name]". */
const RELATION_PHRASES: Readonly<Record<string, string>> = {
  ten_percent_owner_of: 'Owns 10% or more of',
  ultimate_parent: 'Ultimately owned by',
  gleif_ultimate_parent: 'Ultimately owned by',
  gleif_direct_parent: 'Directly owned by',
  pudl_ex21_subsidiary_of: 'Subsidiary of',
  ror_parent_of: 'Part of',
  epa_tri_parent_of: 'Owned by',
  cms_ma_parent_of: 'Owned by',
  cms_direct_owner_of: 'Direct owner of',
  cms_indirect_owner_of: 'Indirect owner of',
  cms_managing_control_of: 'Manages',
  sec_adv_direct_owner_of: 'Direct owner of',
  sec_adv_indirect_owner_of: 'Indirect owner of',
  fara_represents_principal: 'Represents foreign client',
  ofac_related_to: 'Linked on the sanctions list to',
  excluded_by_agency: 'Barred from contracts by',
};

const spellOut = (code: string): string =>
  code
    .replace(/_/g, ' ')
    .replace(/\b(?:fara|sec|cms|gleif|ofac|sam|epa|oira)\b/gi, (acronym) => acronym.toUpperCase())
    .replace(/^./, (c) => c.toUpperCase());

/**
 * A relationship in words. On a page about one of the two names, pass which one it is, and the
 * label says what the other name is to it ("Board director"). Without it, the label reads between
 * the two names ("Director of").
 */
export function formatEntityRelLabel(relType: string, perspective?: RelationshipPerspective): string {
  const directional = perspective && findDirectionalLabel(relType, perspective);
  if (directional) return directional;
  const phrase = RELATION_PHRASES[relType] ?? spellOut(relType);
  return perspective === 'object' ? phrase.replace(/ of$/, '') : phrase;
}

/** "Version 71" for a release ID that holds "v71". */
export function formatReleaseName(releaseId: string): string {
  const version = /\bv(\d+)\b/.exec(releaseId)?.[1];
  return version ? `Version ${version}` : releaseId;
}

const MERGE_REASONS: Readonly<Record<string, string>> = {
  tier2_promotion: 'a stronger source confirmed it',
};

/** Why two records became one, in words. */
export function formatMergeReason(code: string): string {
  return MERGE_REASONS[code] ?? code.replace(/_/g, ' ');
}

const SOURCE_NAMES: Readonly<Record<string, string>> = {
  'sec:forms345': 'SEC insider filings',
};

export function formatEntitySource(code: string): string {
  return SOURCE_NAMES[code] ?? code;
}

export function formatEntityDateSpan(
  from: string | null,
  through: string | null,
  isCurrent: boolean,
  precision?: string | null
): string {
  const known = precision ?? undefined;
  if (from && through) return formatRecordDateRange(from, through, known);
  if (from) return `${isCurrent ? 'Since' : 'From'} ${formatRecordDate(from, known)}`;
  if (through) return `Through ${formatRecordDate(through, known)}`;
  return isCurrent ? 'Current' : 'Past';
}

const DATE_BASIS_WORDS: Readonly<Record<string, string>> = {
  observed_span: 'Dates are of the first and last filing we have',
  stated: 'Dates are as the filing states them',
  filing_effective_date: 'Dates are when the filing took effect',
};

/** How sure the dates of a connection are. A date known to the day needs no remark. */
export function formatEntityEpisodeMeta(item: {
  episodeCount?: number | null;
  datePrecision?: string | null;
  dateBasis?: string | null;
  endKind?: string | null;
  observedAt?: string | null;
}): string[] {
  const parts: string[] = [];
  if (item.episodeCount != null && item.episodeCount > 1) parts.push(`${item.episodeCount} separate periods`);
  if (item.datePrecision && item.datePrecision !== 'exact_day') {
    parts.push(`Date precision: ${item.datePrecision.replace(/_/g, ' ')}`);
  }
  if (item.dateBasis) parts.push(DATE_BASIS_WORDS[item.dateBasis] ?? `Date basis: ${item.dateBasis.replace(/_/g, ' ')}`);
  if (item.endKind) {
    const end = item.endKind.replace(/_/g, ' ');
    parts.push(/assumed/.test(end) ? 'No end reported, may have ended' : /^open\b/.test(end) ? 'No end reported' : `End: ${end}`);
  }
  if (item.observedAt) parts.push(`Last seen ${formatRecordDate(item.observedAt, 'exact_day')}`);
  return parts;
}

export function formatEntityLabelKind(kind: string | null): string {
  if (!kind) return 'Also known as';
  const low = kind.toLowerCase();
  if (low === 'dba') return 'Trade name';
  if (low === 'former') return 'Former name';
  if (low === 'short') return 'Short name';
  if (low === 'canonical') return 'Main name';
  return low.charAt(0).toUpperCase() + low.slice(1).replace(/_/g, ' ');
}

export function formatEntitySharePct(share: number): string {
  const pct = share * 100;
  return pct >= 99.95 ? '100%' : `${pct.toFixed(1)}%`;
}

export function entitiesRouteHref(options: {
  tab?: EntitiesTab;
  entityId?: string;
  src?: string;
  dst?: string;
}): string {
  const tab = options.tab ?? 'dossier';
  if (tab === 'six-degrees') {
    const params = new URLSearchParams();
    if (options.src?.trim()) params.set('src', options.src.trim());
    if (options.dst?.trim()) params.set('dst', options.dst.trim());
    const qs = params.toString();
    return qs ? `#/entities/six-degrees?${qs}` : '#/entities/six-degrees';
  }
  if (tab === 'power-diff') return '#/entities/power-diff';
  const id = options.entityId?.trim();
  return id ? `#/entities/${encodeURIComponent(id)}` : '#/entities';
}

/**
 * Translates SpicyEntities client/graph failures into plain, citizen-safe sentences
 * so raw exception text or HTTP status dumps never reach rendered UI components.
 */
export function formatEntitiesErrorForReader(err: unknown, subject: string): string {
  const raw = err instanceof Error ? err.message : '';
  if (/exceeds browser limit/i.test(raw)) {
    return 'All kinds of connection together are too large to load in a browser. Choose one kind and search again.';
  }
  if (/does not include CSR graph/i.test(raw)) {
    return 'This version of the data does not include what this search needs.';
  }
  if (/Invalid SpicyEntities ID/i.test(raw)) {
    return 'We do not recognize that ID. Type a name and choose a suggestion.';
  }
  if (/privacy/i.test(raw)) {
    return 'This version of the data did not pass our privacy check, so we do not show it.';
  }
  if (/SHA-256 mismatch|row count mismatch|byte length mismatch/i.test(raw)) {
    return `The download for ${subject} was damaged on the way. Please try again.`;
  }
  if (/Graph shard .* is not loaded/i.test(raw)) {
    return 'The connections are no longer in memory. Search again to reload them.';
  }
  return classifyFetchError(err, subject).userMessage;
}
