import { TOPIC_LENSES } from '../data/insightsAndTopics.ts';
import type { CivicDestination, EntityArchetypeId } from '../types/civic.ts';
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
  /** Optional column context (only honored for strictly unambiguous typed columns like topic/act) */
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
 * Returns true if the text is a federal bill reference (e.g. "H.R. 8883", "S. 1042, Clean Air Act",
 * "119-hr-4182"). Prevents federal bills whose title contains "Act" from being misrouted as a U.S.C. Popular Act.
 */
export function isFederalBillString(raw: string): boolean {
  const val = raw.trim();
  return (
    /^(\d{2,3})-(hr|s|hjres|sjres|hconres|sconres|hres|sres)-([1-9]\d{0,4})$/i.test(
      val
    ) ||
    /^(?:(\d{2,3})(?:st|nd|rd|th)?\s+Cong\.?\s+)?(H\.?R\.?|S\.?|H\.?J\.?Res\.?|S\.?J\.?Res\.?|H\.?Con\.?Res\.?|S\.?Con\.?Res\.?|H\.?Res\.?|S\.?Res\.?)(?:\s+|\.\s*)([1-9]\d{0,4})(?:\b|$)/i.test(
      val
    )
  );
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

const TOPIC_BY_EXACT_NAME = new Map(
  TOPIC_LENSES.map((t) => [t.name.toLowerCase(), t.id])
);
const TOPIC_BY_ID = new Map(TOPIC_LENSES.map((t) => [t.id.toLowerCase(), t.id]));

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
    const topicHit = TOPIC_BY_ID.get(targetId.toLowerCase());
    if (topicHit) {
      return { kind: 'topic', topicId: topicHit };
    }
    if (targetId.startsWith('urn:ref:federal-register-agency:')) {
      return { kind: 'archetype', archetype: 'federal-agency', key: targetId };
    }
    if (targetId.startsWith('urn:ref:atlas-')) {
      return { kind: 'archetype', archetype: 'atlas-concept', key: targetId };
    }
    if (/^org:[0-9a-f]{8,}$/i.test(targetId)) {
      return { kind: 'archetype', archetype: 'corporate-family', key: targetId };
    }
    if (/^person:[0-9a-f]{8,}$/i.test(targetId)) {
      return { kind: 'archetype', archetype: 'lobbyist-witness', key: targetId };
    }
  }

  const val = rawText.trim();
  if (isNonLinkableValue(val)) {
    return { kind: 'none' };
  }

  // 4. Strictly self-describing canonical URNs and entity IDs
  if (val.startsWith('urn:ref:federal-register-agency:')) {
    return { kind: 'archetype', archetype: 'federal-agency', key: val };
  }
  if (val.startsWith('urn:ref:atlas-')) {
    return { kind: 'archetype', archetype: 'atlas-concept', key: val };
  }
  if (/^org:[0-9a-f]{8,}$/i.test(val)) {
    return { kind: 'archetype', archetype: 'corporate-family', key: val };
  }
  if (/^person:[0-9a-f]{8,}$/i.test(val)) {
    return { kind: 'archetype', archetype: 'lobbyist-witness', key: val };
  }

  // 5. Self-describing Executive Order numbers (e.g. "EO 14443", "Executive Order 12866")
  const eoMatch = val.match(
    /^(?:Executive\s+Order|E\.?O\.?)\s*(?:No\.?\s*)?(\d{4,5})$/i
  );
  if (eoMatch) {
    return {
      kind: 'archetype',
      archetype: 'executive-order',
      key: eoMatch[1],
    };
  }

  // 6. Verified Policy Topic exact match (only in explicit topic columns or exact topic name)
  const exactTopicId = TOPIC_BY_EXACT_NAME.get(val.toLowerCase());
  if (exactTopicId) {
    return { kind: 'topic', topicId: exactTopicId };
  }

  // 7. Self-describing official external record identifiers (GovInfo CHRG/CRPT/PLAW, GAO, CRS,
  //    U.S.C., Statutes at Large, eCFR, Bioguide, FEC committee/candidate, SEC CIK, EIN, FR citation)
  //    Note: composeOfficialSourceLink itself rejects bare 5-digit numbers without ZIP context!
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
    /^[A-Z]\d{6}$/.test(val) ||
    /^C\d{8}$/.test(val) ||
    /^[HSP]\d[A-Z0-9]{7}$/.test(val) ||
    /^CIK\s+0?\d{4,10}$/i.test(val) ||
    /^(?:RIN\s+)?\d{4}-[A-Z]{2}\d{2}$/i.test(val) ||
    /^[A-Z]{2,6}(?:-[A-Z0-9]{2,6}){0,3}-\d{4}-\d{3,6}$/i.test(val) ||
    /^(?:RM|ER|EL|CP|RP|AD|PL|EC)\d{2}-\d{1,5}(?:-\d{3})?$/i.test(val) ||
    /^\d{2,3}-pn-[1-9]\d{0,4}(?:-\d{1,3})?$/i.test(val) ||
    /^\d{2,3}-(?:hr|s|hjres|sjres|hconres|sconres|hres|sres)-[1-9]\d{0,4}$/i.test(val);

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
