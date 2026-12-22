import type {
  CivicDestination,
  EntityArchetypeId,
} from '../types/navigation.ts';
import { buildDestinationHref } from './destinationModel.ts';
import { composeOfficialSourceLink } from './officialUrlComposer.ts';

export interface ResolveLinkOptions {
  /** Explicit verified destination attached by the server or caller (highest priority) */
  destination?: CivicDestination;
  /** Explicit verified archetype + stable key */
  explicitArchetype?: EntityArchetypeId;
  explicitKey?: string;
  /** Legacy targetRecordId — only honored when it is an explicit dashboard/topic/canonical URN ID */
  targetRecordId?: string;
  /** Column key and label, passed to the official-source link composer as context for bare numbers */
  colKey?: string;
  colLabel?: string;
}

const NON_LINKABLE_PATTERNS: RegExp[] = [
  /^\s*$/,
  /^[-—–]+$/,
  /^(?:n\/a|none|null|unknown|other|various|multiple|recorded|pending|active|closed|open|current|former|unknown|total|subtotal|average|median|all|yes|no|true|false)$/i,
  /^(?:conflict flagged|data conflict flag|no conflict|not flagged|verified|unverified|sampled|partial|complete|incomplete)$/i,
  // Currency, percentages, counts, durations, pure numbers
  /^[+\-$€£¥]?\d[\d,.\s]*(?:[%kmbKtTpP]|bn|mn|days?|hrs?|hours?|months?|years?|yrs?|votes?|rows?|records?|filings?|rules?|bills?|cases?|pts?|points?)?$/i,
  // Dates, quarters, fiscal years
  /^\d{4}-\d{2}-\d{2}$/,
  /^(?:FY|CY|Q[1-4])\s*\d{2,4}$/i,
  /^(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec)[a-z]*\.?\s+\d{1,2},?\s+\d{4}$/i,
  /^\d{4}(?:[-–]\d{2,4})?$/,
  // Partisan / generic category / cohort labels
  /^(?:democrat|republican|independent|house|senate|both|all\s+\w+|board\s+directors?|cms\s+cohorts?)$/i,
];

export function isNonLinkableValue(raw: string): boolean {
  const val = raw.trim();
  if (!val || val.length < 2) return true;
  return NON_LINKABLE_PATTERNS.some((re) => re.test(val));
}

/**
 * Returns true when a query string looks like a formal federal identifier or code
 * rather than a human/organization name.
 */
export function isIdentifierLikeQuery(raw: string): boolean {
  const val = raw.trim();
  if (!val) return false;
  return (
    /^urn:ref:/i.test(val) ||
    /^(?:org|person):[0-9a-f]{8,}$/i.test(val) ||
    /^\d{2,3}-pn-\d+(?:-\d+)?$/i.test(val) ||
    /^\d{2,3}-(?:hr|s|hjres|sjres|hconres|sconres|hres|sres)-\d+$/i.test(val) ||
    /^\d{4}-[A-Z]{2}\d{2}$/i.test(val) ||
    /^(?:GAO|CRS)-\d{2,}/i.test(val) ||
    /^(?:CHRG|CRPT|PLAW|BILLS)-\d{2,3}[a-z0-9-]+$/i.test(val) ||
    /^[A-Z]{2,6}(?:-[A-Z0-9]{2,6}){0,3}-\d{4}-\d{3,6}$/i.test(val) ||
    /^\d{2}-\d{1,5}$/.test(val) ||
    /^[A-Z]\d{6}$/.test(val) ||
    /^C\d{8}$/.test(val) ||
    /^[HSP]\d[A-Z0-9]{7}$/.test(val) ||
    /^0\d{9}$/.test(val) ||
    /^\d{2}-\d{7}$/.test(val) ||
    /^\d{5,}$/.test(val) ||
    /^[0-9a-f]{12,}$/i.test(val)
  );
}


const PERSON_ARCHETYPES: ReadonlySet<EntityArchetypeId> = new Set<EntityArchetypeId>([
  'member-of-congress',
  'federal-judge',
  'executive-official',
  'lobbyist-witness',
  'corporate-insider',
]);

/**
 * Finds the profile for an ID that names exactly one record on this site.
 * A `person:` ID says nothing about the person's role, so it uses the role the
 * caller knows. Without one it opens the general person route, where the server
 * looks the ID up and shows the person's recorded role.
 */
function resolveProfileById(
  id: string,
  knownArchetype?: EntityArchetypeId
): CivicDestination | null {
  const profile = (archetype: EntityArchetypeId, key = id): CivicDestination => ({
    kind: 'archetype',
    archetype,
    key,
  });
  if (id.startsWith('urn:ref:federal-register-agency:')) return profile('federal-agency');
  if (id.startsWith('urn:ref:atlas-')) return profile('atlas-concept');
  if (/^org:[0-9a-f]{8,}$/i.test(id)) return profile('corporate-family');
  if (/^person:[0-9a-f]{8,}$/i.test(id)) {
    return profile(
      knownArchetype && PERSON_ARCHETYPES.has(knownArchetype) ? knownArchetype : 'lobbyist-witness'
    );
  }
  if (/^[A-Z]\d{6}$/.test(id)) return profile('member-of-congress');
  if (/^C\d{8}$/.test(id)) return profile('pac-committee');
  if (/^\d{2,3}-(?:hr|s|hjres|sjres|hconres|sconres|hres|sres)-[1-9]\d{0,4}$/i.test(id)) {
    return profile('bill-diff', id.toLowerCase());
  }
  const order = id.match(/^(?:Executive\s+Order|E\.?O\.?)\s*(?:No\.?\s*)?(\d{4,5})$/i);
  return order ? profile('executive-order', order[1]) : null;
}

/**
 * Resolves a verified `CivicDestination` strictly from explicit destination metadata
 * or self-describing, unambiguous canonical identifiers.
 *
 * NEVER guesses targets from loose text, generic column hints (`drug`, `entity`, `org`,
 * `recipient`, `agency`, `committee`, `state`), bare 5-digit numbers, or 2-letter codes like `VA`.
 * NEVER silently downgrades ambiguous text into a pseudo-link or disguised search.
 */
export function resolveVerifiedDestination(
  rawText: string,
  options: ResolveLinkOptions = {}
): CivicDestination {
  // 1. Explicit verified destination attached by builder/caller
  if (options.destination) {
    return options.destination;
  }

  // 2. Explicit archetype + stable key
  if (options.explicitArchetype && options.explicitKey?.trim()) {
    return {
      kind: 'archetype',
      archetype: options.explicitArchetype,
      key: options.explicitKey.trim(),
    };
  }

  // 3. Legacy targetRecordId — ONLY when it is a typed dashboard, topic, or canonical URN/entity ID
  const targetId = options.targetRecordId?.trim();
  if (targetId) {
    if (targetId.startsWith('insight-')) {
      return { kind: 'dashboard', insightId: targetId };
    }
    if (targetId.startsWith('topic:')) {
      const slug = targetId.slice('topic:'.length).trim();
      if (slug) return { kind: 'topic', topicId: slug };
    }
    const profile = resolveProfileById(targetId, options.explicitArchetype);
    if (profile) return profile;
  }

  const val = rawText.trim();
  if (isNonLinkableValue(val)) {
    return { kind: 'none' };
  }

  // 4. IDs of records that have a profile on this site
  const profile = resolveProfileById(val, options.explicitArchetype);
  if (profile) return profile;

  // 5. Other official identifiers open on the publisher's site. composeOfficialSourceLink
  //    rejects bare 5-digit numbers without ZIP context.
  const colContext = `${options.colKey ?? ''} ${options.colLabel ?? ''}`.trim();
  const isStrictlySelfDescribingOfficialId =
    /^(?:CHRG|CRPT|PLAW)-\d{2,3}[a-z0-9-]+$/i.test(val) ||
    /^GAO-\d{2}-\d{2,7}[A-Z0-9-]*$/i.test(val) ||
    /^CRS-[A-Z]{1,3}\d{4,6}$/i.test(val) ||
    /^(?:Public Law|Pub\.?\s*L\.?|P\.?L\.?)\s*\d{2,3}-\d{1,4}$/i.test(val) ||
    /^\d{1,2}\s+U\.?S\.?C\.?\s*(?:§+\s*)?[0-9a-zA-Z-]+/i.test(val) ||
    /^\d{1,3}\s+Stat\.?\s+\d{1,5}/i.test(val) ||
    /^\d{1,2}\s+C\.?F\.?R\.?\s+(?:Part\s+\d+|(?:§+\s*)?\d+\.\d+)/i.test(val) ||
    /^\d{2,3}\s+FR\s+\d{1,6}$/i.test(val) ||
    /^[HSP]\d[A-Z0-9]{7}$/.test(val) ||
    /^CIK\s+0?\d{4,10}$/i.test(val) ||
    /^(?:RIN\s+)?\d{4}-[A-Z]{2}\d{2}$/i.test(val) ||
    /^[A-Z]{2,6}(?:-[A-Z0-9]{2,6}){0,3}-\d{4}-\d{3,6}$/i.test(val) ||
    /^(?:RM|ER|EL|CP|RP|AD|PL|EC)\d{2}-\d{1,5}(?:-\d{3})?$/i.test(val) ||
    /^\d{2,3}-pn-[1-9]\d{0,4}(?:-\d{1,3})?$/i.test(val);

  if (isStrictlySelfDescribingOfficialId) {
    const official = composeOfficialSourceLink(val, colContext);
    if (official) {
      return {
        kind: 'external',
        url: official.url,
        publisher: official.sourceName,
        label: official.label,
      };
    }
  }

  // Otherwise: plain text! Never guess entities or invent fake links from loose text.
  return { kind: 'none' };
}

export { buildDestinationHref };
