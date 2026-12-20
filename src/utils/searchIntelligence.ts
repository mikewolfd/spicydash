/**
 * Pure search intelligence module implementing CL-UX-1 rules UX-02 to UX-12
 * and Amendments 1–5 (zero server/DOM imports so it runs fast in `check:search`).
 */
import type { EntityArchetypeId } from '../types/navigation.ts';
import type { LiveSearchMatch } from '../types/entities.ts';
import {
  INTENT_MODIFIERS,
  SEARCH_ALIASES,
  TYPO_VOCABULARY,
  VERIFIED_SEARCH_EXAMPLES,
  type SearchAliasEntry,
  type SearchAliasTarget,
} from '../data/searchAliases.ts';
import { isPlaceholderEntityKey } from './civicPrimitives.ts';
import { normalizeDisplayName } from './displayNormalization.ts';

export { SEARCH_ALIASES, TYPO_VOCABULARY, VERIFIED_SEARCH_EXAMPLES };
export type { SearchAliasEntry, SearchAliasTarget };

export interface IntentModifierMatch {
  modifier: string;
  strippedQuery: string;
  insightId: string;
  actionLabel: string;
}

export interface ParsedStructuredQuery {
  raw: string;
  normalized: string;
  kind:
    | 'empty'
    | 'placeholder'
    | 'zip'
    | 'phone'
    | 'sql_noise'
    | 'bill_key'
    | 'bill_number'
    | 'executive_order'
    | 'rin'
    | 'cfr'
    | 'usc'
    | 'fec_committee'
    | 'fec_candidate'
    | 'bioguide'
    | 'ein'
    | 'npi'
    | 'cik'
    | 'uei'
    | 'docket'
    | 'general';
  canonical: string;
  billChamber?: 'hr' | 's' | 'hjres' | 'sjres' | 'hres' | 'sres';
  billNumber?: string;
  congress?: string;
  eoNumber?: string;
}

const ALIAS_LOOKUP = new Map<string, SearchAliasEntry>(
  SEARCH_ALIASES.map((e) => [e.alias, e])
);

function cleanSpaces(raw: string): string {
  return raw.toLowerCase().replace(/[^a-z0-9\s.-]+/g, ' ').replace(/\s+/g, ' ').trim();
}

export function normalizeAliasKey(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/\b([a-z])\.([a-z])\.([a-z])\./g, '$1$2$3')
    .replace(/\b(h|s)\.j\.res\./g, '$1jres')
    .replace(/\b(h|s)\.res\./g, '$1res')
    .replace(/\b([a-z])\.([a-z])\./g, '$1$2')
    .replace(/\b([a-z])\.([a-z])\b/g, '$1$2')
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function lookupSearchAlias(rawQuery: string): SearchAliasEntry | undefined {
  return ALIAS_LOOKUP.get(normalizeAliasKey(rawQuery));
}

export function stripIntentModifier(rawQuery: string): IntentModifierMatch | null {
  const norm = normalizeAliasKey(rawQuery);
  if (!norm || ALIAS_LOOKUP.has(norm)) return null;
  const parts = norm.split(' ').filter(Boolean);
  if (parts.length < 2) return null;
  const last = parts[parts.length - 1];
  const mod = INTENT_MODIFIERS.find((m) => m.word === last);
  if (!mod) return null;
  const stripped = parts.slice(0, -1).join(' ').trim();
  if (stripped.length < 2) return null;
  return {
    modifier: mod.word,
    strippedQuery: stripped,
    insightId: mod.insightId,
    actionLabel: mod.actionLabel,
  };
}

export function parseStructuredQuery(rawQuery: string): ParsedStructuredQuery {
  const raw = rawQuery.trim();
  const normalized = cleanSpaces(raw);
  if (!raw) return { raw, normalized: '', kind: 'empty', canonical: '' };
  if (isPlaceholderEntityKey(raw)) return { raw, normalized, kind: 'placeholder', canonical: raw };
  if (/^\d{5}(-\d{4})?$/.test(raw)) return { raw, normalized, kind: 'zip', canonical: raw.slice(0, 5) };
  if (/^(?:\+?1[\s.-]?)?\(?\d{3}\)?[\s.-]\d{3}[\s.-]\d{4}$/.test(raw)) {
    return { raw, normalized, kind: 'phone', canonical: raw };
  }
  if (/^[^a-zA-Z0-9]+$/.test(raw) || /\b(?:drop\s+table|select\s+\*|union\s+select)\b/i.test(raw)) {
    return { raw, normalized, kind: 'sql_noise', canonical: raw };
  }

  const billKeyMatch = raw.match(/^(\d{2,3})-(hr|s|hjres|sjres|hres|sres)-(\d+)$/i);
  if (billKeyMatch) {
    const [, congress, chamberRaw, num] = billKeyMatch;
    const billChamber = chamberRaw.toLowerCase() as ParsedStructuredQuery['billChamber'];
    return { raw, normalized, kind: 'bill_key', canonical: `${congress}-${billChamber}-${num}`, congress, billChamber, billNumber: num };
  }

  const billNumMatch = raw.match(/^(h\.?\s*j\.?\s*res\.?|s\.?\s*j\.?\s*res\.?|h\.?\s*res\.?|s\.?\s*res\.?|h\.?\s*r\.?|s\.?)\s*(\d+)$/i);
  if (billNumMatch) {
    const cRaw = billNumMatch[1].toLowerCase().replace(/[^a-z]/g, '');
    const billChamber = (
      cRaw === 'hr' ? 'hr' : cRaw === 's' ? 's' : cRaw === 'hjres' ? 'hjres' : cRaw === 'sjres' ? 'sjres' : cRaw === 'hres' ? 'hres' : 'sres'
    ) as ParsedStructuredQuery['billChamber'];
    const num = billNumMatch[2];
    const displayChamber =
      billChamber === 'hr' ? 'H.R.' : billChamber === 's' ? 'S.' : billChamber === 'hjres' ? 'H.J.Res.' : billChamber === 'sjres' ? 'S.J.Res.' : billChamber === 'hres' ? 'H.Res.' : 'S.Res.';
    return { raw, normalized, kind: 'bill_number', canonical: `${displayChamber} ${num}`, billChamber, billNumber: num };
  }

  const eoMatch = raw.match(/^(?:executive\s+order|e\.?\s*o\.?)\s*(?:no\.?\s*)?(\d{4,5})$/i);
  if (eoMatch) {
    return { raw, normalized, kind: 'executive_order', canonical: `EO ${eoMatch[1]}`, eoNumber: eoMatch[1] };
  }

  const upper = raw.toUpperCase();
  if (/^(?:RIN\s*)?\d{4}-[A-Z]{2}\d{2}$/.test(upper)) {
    return { raw, normalized, kind: 'rin', canonical: upper.replace(/^RIN\s*/, '') };
  }
  if (/^\d{1,2}\s*C\.?F\.?R\.?(?:\s+(?:PART\s+)?[\d.]+)?$/i.test(raw)) {
    return { raw, normalized, kind: 'cfr', canonical: upper.replace(/\s+/g, ' ').replace(/C\.?F\.?R\.?/, 'CFR') };
  }
  if (/^\d{1,2}\s*U\.?\s*S\.?\s*C\.?\s*(?:§\s*)?[\dA-Za-z.-]+$/i.test(raw)) {
    return { raw, normalized, kind: 'usc', canonical: upper.replace(/U\.?\s*S\.?\s*C\.?/, 'U.S.C.') };
  }
  if (/^[A-Z]{2,6}(-[A-Z0-9]{1,8}){0,3}-\d{4}-\d{3,6}$/.test(upper)) {
    return { raw, normalized, kind: 'docket', canonical: upper };
  }
  if (/^C\d{8}$/.test(upper)) return { raw, normalized, kind: 'fec_committee', canonical: upper };
  if (/^[HSP]\d[A-Z]{2}\d{5}$/.test(upper)) return { raw, normalized, kind: 'fec_candidate', canonical: upper };
  if (/^[A-Z]\d{6}$/.test(upper)) return { raw, normalized, kind: 'bioguide', canonical: upper };
  if (/^\d{2}-\d{7}$/.test(raw)) return { raw, normalized, kind: 'ein', canonical: raw };
  if (/^\d{10}$/.test(raw)) return { raw, normalized, kind: 'npi', canonical: raw };
  if (/^CIK\s*\d{4,10}$/i.test(raw)) return { raw, normalized, kind: 'cik', canonical: upper.replace(/\s+/g, ' ') };
  if (/^[A-Z0-9]{12}$/.test(upper) && /[A-Z]/.test(upper) && /\d/.test(upper)) {
    return { raw, normalized, kind: 'uei', canonical: upper };
  }
  return { raw, normalized, kind: 'general', canonical: normalized };
}

export function buildUnsupportedQueryMessage(parsed: ParsedStructuredQuery): string | null {
  if (parsed.kind === 'zip') {
    return "ZIP codes aren't searchable yet. Try a bill number, agency, organization name, or policy topic.";
  }
  if (parsed.kind === 'phone') {
    return "Phone numbers aren't searchable here. Try an agency, organization name, person, or federal ID.";
  }
  if (parsed.kind === 'sql_noise') {
    return 'Enter a plain name, bill number, topic, or federal ID to search public records.';
  }
  if (parsed.kind === 'placeholder') {
    return `“${parsed.raw}” is a placeholder value, not a specific federal record. Try a bill number, agency, or organization name.`;
  }
  return null;
}

export function containsTokenAtBoundary(haystack: string, token: string): boolean {
  const h = ` ${normalizeAliasKey(haystack)} `;
  const t = normalizeAliasKey(token);
  if (!t || h.trim().length === 0) return false;
  if (t.length <= 3 || /^\d+$/.test(t)) return h.includes(` ${t} `);
  return h.includes(` ${t}`);
}

export function matchesAllTokensAtBoundary(haystack: string, tokens: string[]): boolean {
  if (tokens.length === 0) return false;
  return tokens.every((t) => containsTokenAtBoundary(haystack, t));
}

export function damerauLevenshtein(a: string, b: string): number {
  const s = a.toLowerCase();
  const t = b.toLowerCase();
  if (s === t) return 0;
  if (!s.length) return t.length;
  if (!t.length) return s.length;

  const dp: number[][] = Array.from({ length: s.length + 1 }, () =>
    new Array<number>(t.length + 1).fill(0)
  );
  for (let i = 0; i <= s.length; i++) dp[i][0] = i;
  for (let j = 0; j <= t.length; j++) dp[0][j] = j;

  for (let i = 1; i <= s.length; i++) {
    for (let j = 1; j <= t.length; j++) {
      const cost = s[i - 1] === t[j - 1] ? 0 : 1;
      dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + cost);
      if (i > 1 && j > 1 && s[i - 1] === t[j - 2] && s[i - 2] === t[j - 1]) {
        dp[i][j] = Math.min(dp[i][j], dp[i - 2][j - 2] + 1);
      }
    }
  }
  return dp[s.length][t.length];
}

export function suggestTypoCorrection(
  rawQuery: string,
  hasStrongMatch: boolean,
  extraVocabulary: readonly string[] = []
): { corrected: string; distance: number } | null {
  if (hasStrongMatch) return null;
  const q = normalizeAliasKey(rawQuery);
  if (!q || q.length < 4 || /^\d+$/.test(q)) return null;
  if (parseStructuredQuery(rawQuery).kind !== 'general') return null;

  const maxDist = q.length <= 6 ? 1 : 2;
  let best: { corrected: string; distance: number } | null = null;
  const seen = new Set<string>();
  for (const term of [...TYPO_VOCABULARY, ...extraVocabulary]) {
    const normTerm = normalizeAliasKey(term);
    if (!normTerm || normTerm === q || seen.has(normTerm)) continue;
    seen.add(normTerm);
    if (Math.abs(normTerm.length - q.length) > maxDist) continue;
    const dist = damerauLevenshtein(q, normTerm);
    if (dist > 0 && dist <= maxDist && (!best || dist < best.distance || (dist === best.distance && term.length < best.corrected.length))) {
      best = { corrected: term, distance: dist };
    }
  }
  return best;
}

const ARCHETYPE_AUTHORITY: Record<EntityArchetypeId, number> = {
  'federal-agency': 90,
  'popular-act': 88,
  'bill-diff': 86,
  'executive-order': 85,
  'court-case': 84,
  'member-of-congress': 82,
  'congressional-committee': 78,
  'corporate-family': 75,
  'federal-rule': 72,
  'usc-section': 70,
  'federal-judge': 68,
  'executive-official': 64,
  'atlas-concept': 62,
  'place-district': 60,
  'hospital-research': 54,
  'healthcare-provider': 52,
  'foreign-principal': 50,
  'nonprofit-527': 45,
  'pac-committee': 42,
  'hearing-video': 40,
  'corporate-insider': 38,
  'lobbyist-witness': 36,
};

function scoreMatchRelevance(query: string, match: LiveSearchMatch, parsed: ParsedStructuredQuery): number {
  const normQ = normalizeAliasKey(query);
  const titleNorm = normalizeAliasKey(match.title);
  let score = (ARCHETYPE_AUTHORITY[match.archetype] ?? 30) * 0.25;

  if (parsed.kind === 'bill_key' && match.key.toLowerCase() === parsed.canonical.toLowerCase()) score += 500;
  else if (parsed.kind === 'bill_number' && match.archetype === 'bill-diff' && normalizeAliasKey(match.title.split(':')[0] ?? '') === normalizeAliasKey(parsed.canonical)) score += 480;
  else if (parsed.kind === 'executive_order' && match.archetype === 'executive-order' && match.key === parsed.eoNumber) score += 500;
  else if (parsed.kind === 'rin' && match.archetype === 'federal-rule' && match.key.toUpperCase() === parsed.canonical) score += 500;

  const baseTitle = titleNorm.replace(/\s+(?:inc|incorporated|corp|corporation|llc|llp|co|company|ltd)$/, '').trim();
  if (titleNorm === normQ) score += 240;
  else if (baseTitle === normQ) score += 225;
  else if (titleNorm.startsWith(`${normQ} `)) score += 140;
  else if (containsTokenAtBoundary(match.title, normQ)) score += 95;
  else if (normQ.length >= 4 && (titleNorm.split(' ')[0] ?? '').startsWith(normQ)) score += 120;
  else if (match.aliasNote) score += 180;

  if (match.identifierMatched) score += 200;
  return score;
}

export function rankAndDedupeSearchMatches(rawQuery: string, matches: LiveSearchMatch[]): LiveSearchMatch[] {
  const parsed = parseStructuredQuery(rawQuery);
  const byCanonical = new Map<string, LiveSearchMatch>();

  for (const m of matches) {
    if (isPlaceholderEntityKey(m.key)) continue;
    const canonKey = `${m.archetype}:${m.key.toLowerCase()}`;
    const normalized: LiveSearchMatch = { ...m, title: normalizeDisplayName(m.title) || m.title };
    const prev = byCanonical.get(canonKey);
    if (!prev || normalized.subtitle.length > prev.subtitle.length) byCanonical.set(canonKey, normalized);
  }

  const uniqueList = Array.from(byCanonical.values());
  const titleCounts = new Map<string, number>();
  for (const m of uniqueList) {
    const tk = `${m.archetype}:${normalizeAliasKey(m.title)}`;
    titleCounts.set(tk, (titleCounts.get(tk) ?? 0) + 1);
  }

  const disambiguated = uniqueList.map((m) => {
    const tk = `${m.archetype}:${normalizeAliasKey(m.title)}`;
    if ((titleCounts.get(tk) ?? 0) > 1) {
      const hasDetail = m.subtitle && m.subtitle.trim().length > 0 && m.subtitle.toLowerCase() !== m.archetypeLabel.toLowerCase();
      if (!hasDetail) return { ...m, subtitle: `${m.archetypeLabel} · Unverified identity (${m.catalog} record ${m.key})` };
      if (!m.subtitle.includes(m.key) && m.key.length <= 24) return { ...m, subtitle: `${m.subtitle} · ID ${m.key}` };
    }
    return m;
  });

  const scored = disambiguated.map((m) => ({ m, score: scoreMatchRelevance(rawQuery, m, parsed) }));
  scored.sort((a, b) => b.score - a.score || a.m.title.length - b.m.title.length || a.m.key.localeCompare(b.m.key));
  return linkLawPairs(scored.map((s) => s.m));
}

function linkLawPairs(matches: LiveSearchMatch[]): LiveSearchMatch[] {
  const knownPairs: { act: string; billKey: string; billLabel: string }[] = [
    { act: 'affordable care act', billKey: '111-hr-3590', billLabel: 'H.R. 3590 (111th Congress)' },
    { act: 'patient protection and affordable care act', billKey: '111-hr-3590', billLabel: 'H.R. 3590 (111th Congress)' },
    { act: 'infrastructure investment and jobs act', billKey: '117-hr-3684', billLabel: 'H.R. 3684 (117th Congress)' },
    { act: 'inflation reduction act', billKey: '117-hr-5376', billLabel: 'H.R. 5376 (117th Congress)' },
    { act: 'cares act', billKey: '116-hr-748', billLabel: 'H.R. 748 (116th Congress)' },
  ];
  const byBill = new Map(matches.filter((m) => m.archetype === 'bill-diff').map((m) => [m.key.toLowerCase(), m]));
  const byAct = new Map(matches.filter((m) => m.archetype === 'popular-act').map((m) => [normalizeAliasKey(m.title), m]));

  for (const pair of knownPairs) {
    const actMatch = byAct.get(pair.act);
    const billMatch = byBill.get(pair.billKey);
    if (actMatch && billMatch) {
      actMatch.relatedLabel = `Also view enacted bill ${pair.billLabel}`;
      actMatch.relatedHref = `#/entity/bill-diff/${encodeURIComponent(billMatch.key)}`;
      billMatch.relatedLabel = `Also view statute summary: ${actMatch.title}`;
      billMatch.relatedHref = `#/entity/popular-act/${encodeURIComponent(actMatch.key)}`;
    }
  }
  return matches;
}
