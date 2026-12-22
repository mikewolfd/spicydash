import type { CivicDestination, EntityArchetypeId } from '../../types/navigation.ts';
import { formatCourtName } from '../../utils/civicLabelFormatters.ts';
import {
  normalizeDisplayName,
  normalizeJudgeLookupName,
} from '../../utils/displayNormalization.ts';
import { validateArchetypeDestination } from '../dossiers/linkValidator.ts';
import { archetypeForOrgKind } from '../graph/graphIndexBuilders.ts';
import type { MultiCatalogDataCache, OrgEntityMeta } from '../graph/graphTypes.ts';

export interface MemberResolveContext {
  state?: string;
  district?: string;
  date?: string;
}

export interface ExplorerEntityLookup {
  resolveCourt: (rawCourt: string) => CivicDestination | undefined;
  resolveJudge: (rawJudge: string) => CivicDestination | undefined;
  resolveMember: (rawName: string, context?: MemberResolveContext) => CivicDestination | undefined;
  resolveCompany: (rawName: string) => CivicDestination | undefined;
  resolveFilerOrg: (rawName: string) => CivicDestination | undefined;
}

const CORP_SUFFIX_RE =
  /\b(?:inc|incorporated|llc|llp|lp|ltd|limited|corp|corporation|co|company|plc|holdings?)\b\.?/gi;

function cleanEntityKey(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/\bco[-\s]+op(?:erative)?\b/g, 'cooperative')
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function stripCorpSuffixes(raw: string): string {
  return cleanEntityKey(raw.replace(CORP_SUFFIX_RE, ' '));
}

function normalizePersonNameKey(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/\b(?:hon|judge|justice|magistrate|chief|sen|senator|rep|representative|mr|ms|mrs|dr|jr|sr|ii|iii|iv|v)\b\.?/g, ' ')
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function normalizeCourtKey(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/^u\.?\s*s\.?\s+/i, '')
    .replace(/^united states\s+/i, '')
    .replace(/\bbankr(?:uptcy)?\.?\s*(?:court\s*)?/g, 'bankruptcy court ')
    .replace(/\bw\.?\s*va\.?\b/g, 'west virginia')
    .replace(/\bn\.?\s*y\.?\b/g, 'new york')
    .replace(/\bn\.?\s*j\.?\b/g, 'new jersey')
    .replace(/\bn\.?\s*c\.?\b/g, 'north carolina')
    .replace(/\bs\.?\s*c\.?\b/g, 'south carolina')
    .replace(/\bn\.?\s*m\.?\b/g, 'new mexico')
    .replace(/\bn\.?\s*h\.?\b/g, 'new hampshire')
    .replace(/\br\.?\s*i\.?\b/g, 'rhode island')
    .replace(/\bn\.\s*d\.\s*/g, 'northern district of ')
    .replace(/\bs\.\s*d\.\s*/g, 'southern district of ')
    .replace(/\be\.\s*d\.\s*/g, 'eastern district of ')
    .replace(/\bw\.\s*d\.\s*/g, 'western district of ')
    .replace(/\bc\.\s*d\.\s*/g, 'central district of ')
    .replace(/\bm\.\s*d\.\s*/g, 'middle district of ')
    .replace(/\bd\.\s*c\.?\b/g, 'district of columbia')
    .replace(/\bd\.\s*/g, 'district of ')
    .replace(/\bca\b|\bcal\.?\b/g, 'california')
    .replace(/\btx\b|\btex\.?\b/g, 'texas')
    .replace(/\bpa\b|\bpenn\.?\b/g, 'pennsylvania')
    .replace(/\bva\b/g, 'virginia')
    .replace(/\bil\b|\bill\.?\b/g, 'illinois')
    .replace(/\bfl\b|\bfla\.?\b/g, 'florida')
    .replace(/\bga\b/g, 'georgia')
    .replace(/\bdel\.?\b/g, 'delaware')
    .replace(/\bma\b|\bmass\.?\b/g, 'massachusetts')
    .replace(/\bmd\b/g, 'maryland')
    .replace(/\bmo\b/g, 'missouri')
    .replace(/\bmich\.?\b/g, 'michigan')
    .replace(/\bminn\.?\b/g, 'minnesota')
    .replace(/\bmiss\.?\b/g, 'mississippi')
    .replace(/\bwash\.?\b/g, 'washington')
    .replace(/\bcolo\.?\b/g, 'colorado')
    .replace(/\bariz\.?\b/g, 'arizona')
    .replace(/\bnev\.?\b/g, 'nevada')
    .replace(/\bconn\.?\b/g, 'connecticut')
    .replace(/\bor\b|\bore\.?\b/g, 'oregon')
    .replace(/\bwis\.?\b|\bwi\b/g, 'wisconsin')
    .replace(/\bmont\.?\b|\bmt\b/g, 'montana')
    .replace(/\btenn\.?\b/g, 'tennessee')
    .replace(/\bokla\.?\b/g, 'oklahoma')
    .replace(/\bky\b/g, 'kentucky')
    .replace(/\bhaw\.?\b/g, 'hawaii')
    .replace(/\bala\.?\b/g, 'alabama')
    .replace(/\bla\b/g, 'louisiana')
    .replace(/\bark\.?\b/g, 'arkansas')
    .replace(/\bkan\.?\b/g, 'kansas')
    .replace(/\bneb\.?\b/g, 'nebraska')
    .replace(/\bwyo\.?\b/g, 'wyoming')
    .replace(/\bind\.?\b/g, 'indiana')
    .replace(/\bdist\.?\b/g, 'district')
    .replace(/\bct\.?\b/g, 'court')
    .replace(/,\s*/g, ' ')
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function scoreExplorerOrg(multi: MultiCatalogDataCache, org: OrgEntityMeta): number {
  let score = multi.edgeCountByEntityId.get(org.orgId) ?? 0;
  if (org.secCik) score += 1000;
  if (org.fecCommitteeId) score += 200;
  if (org.uei) score += 50;
  if (org.orgKind === 'sec_registrant') score += 500;
  if (org.orgKind === 'lda_client') score += 100;
  return score;
}

const EXPLORER_LOOKUP_CACHE = new WeakMap<MultiCatalogDataCache, ExplorerEntityLookup>();

function setBestExplorerOrg(
  map: Map<string, OrgEntityMeta>,
  multi: MultiCatalogDataCache,
  key: string,
  org: OrgEntityMeta
): void {
  if (!key || key.length < 3) return;
  const existing = map.get(key);
  if (!existing || scoreExplorerOrg(multi, org) > scoreExplorerOrg(multi, existing)) {
    map.set(key, org);
  }
}

interface MemberCandidate {
  targetKey: string;
  terms: { chamber?: string; state?: string; district?: number | string | null; start?: string; end?: string }[];
}

function pushUniqueString(map: Map<string, string[]>, key: string, id: string): void {
  const list = map.get(key);
  if (list) {
    if (!list.includes(id)) list.push(id);
  } else {
    map.set(key, [id]);
  }
}

function pushUniqueMember(
  map: Map<string, MemberCandidate[]>,
  key: string,
  cand: MemberCandidate
): void {
  const list = map.get(key);
  if (list) {
    if (!list.some((c) => c.targetKey === cand.targetKey)) list.push(cand);
  } else {
    map.set(key, [cand]);
  }
}

function matchesMemberContext(cand: MemberCandidate, ctx: MemberResolveContext): boolean {
  const ctxState = ctx.state?.trim().toUpperCase() || '';
  const ctxDist = ctx.district?.trim() || '';
  const ctxDate = ctx.date?.trim().slice(0, 10) || '';
  if (!ctxState && !ctxDist && !ctxDate) return true;
  if (cand.terms.length === 0) return false;
  return cand.terms.some((t) => {
    if (ctxState && String(t.state ?? '').trim().toUpperCase() !== ctxState) return false;
    if (ctxDist) {
      if (t.district === null || t.district === undefined || String(t.district).trim() === '') {
        return false;
      }
      const termDist = String(t.district).trim();
      const normTermDist = /^\d+$/.test(termDist) ? String(Number(termDist)) : termDist.toUpperCase();
      const normCtxDist = /^\d+$/.test(ctxDist) ? String(Number(ctxDist)) : ctxDist.toUpperCase();
      if (normTermDist !== normCtxDist) return false;
    }
    if (ctxDate) {
      const start = t.start ? String(t.start).slice(0, 10) : '';
      const end = t.end ? String(t.end).slice(0, 10) : '';
      if (start && ctxDate < start) return false;
      if (end && ctxDate > end) return false;
    }
    return true;
  });
}

function indexExplorerPeople(multi: MultiCatalogDataCache) {
  const judgesByExact = new Map<string, string[]>();
  const judgesByFirstLast = new Map<string, string[]>();
  const membersByExact = new Map<string, MemberCandidate[]>();
  const membersByFirstLast = new Map<string, MemberCandidate[]>();

  for (const person of multi.people.byId.values()) {
    const full = normalizePersonNameKey(person.name);
    if (!full) continue;
    const parts = full.split(' ').filter(Boolean);
    const firstLast = parts.length >= 2 ? `${parts[0]} ${parts[parts.length - 1]}` : full;

    if (person.role === 'judge' || person.role === 'non_article_iii_judge') {
      pushUniqueString(judgesByExact, full, person.id);
      pushUniqueString(judgesByFirstLast, firstLast, person.id);
    }
    if (person.bioguide || person.role === 'member_of_congress' || person.terms.length > 0) {
      const cand: MemberCandidate = { targetKey: person.bioguide || person.id, terms: person.terms ?? [] };
      pushUniqueMember(membersByExact, full, cand);
      pushUniqueMember(membersByFirstLast, firstLast, cand);
    }
  }
  return { judgesByExact, judgesByFirstLast, membersByExact, membersByFirstLast };
}

export function getExplorerEntityLookup(multi: MultiCatalogDataCache): ExplorerEntityLookup {
  const cached = EXPLORER_LOOKUP_CACHE.get(multi);
  if (cached) return cached;

  const courtsByNorm = new Map<string, OrgEntityMeta>();
  const orgsByExact = new Map<string, OrgEntityMeta>();
  const orgsByStripped = new Map<string, OrgEntityMeta>();

  for (const org of multi.orgMetaById.values()) {
    const name = org.canonicalName.trim();
    if (!name) continue;
    if (org.orgKind === 'court') {
      const ck = normalizeCourtKey(name);
      if (ck) setBestExplorerOrg(courtsByNorm, multi, ck, org);
      const ckNoOf = ck.replace(/\bof\b/g, '').replace(/\s+/g, ' ').trim();
      if (ckNoOf) setBestExplorerOrg(courtsByNorm, multi, ckNoOf, org);
      const exactCk = cleanEntityKey(name);
      if (exactCk) setBestExplorerOrg(courtsByNorm, multi, exactCk, org);
    }
    const ek = cleanEntityKey(name);
    if (ek) setBestExplorerOrg(orgsByExact, multi, ek, org);
    const sk = stripCorpSuffixes(name);
    if (
      sk &&
      sk.length >= 4 &&
      !/^(?:american|united|national|federal|general|first|new|us|usa|the)$/.test(sk)
    ) {
      setBestExplorerOrg(orgsByStripped, multi, sk, org);
    }
  }

  const { judgesByExact, judgesByFirstLast, membersByExact, membersByFirstLast } =
    indexExplorerPeople(multi);

  const validateOrgDest = (org: OrgEntityMeta | undefined): CivicDestination | undefined => {
    if (!org) return undefined;
    const isLinkedAgency = multi.agencyByOrg.has(org.orgId);
    const arch: EntityArchetypeId = archetypeForOrgKind(org.orgKind, isLinkedAgency);
    const validated = validateArchetypeDestination(multi, arch, org.orgId);
    return validated.kind === 'archetype' ? validated : undefined;
  };

  const resolveCourt = (rawCourt: string): CivicDestination | undefined => {
    const trimmed = rawCourt.trim();
    if (!trimmed || trimmed === '—' || /^federal court$/i.test(trimmed)) return undefined;
    const expanded = formatCourtName(trimmed);
    const candidates = [trimmed, expanded];
    for (const cand of candidates) {
      const ck = normalizeCourtKey(cand);
      const ckNoOf = ck.replace(/\bof\b/g, '').replace(/\s+/g, ' ').trim();
      const hit =
        courtsByNorm.get(ck) ??
        courtsByNorm.get(ckNoOf) ??
        courtsByNorm.get(cleanEntityKey(cand)) ??
        (ck.startsWith('district court ')
          ? courtsByNorm.get(`district court ${ck.slice('district court '.length)}`)
          : undefined) ??
        (!ck.includes('bankruptcy') &&
        !ck.includes('district') &&
        !ck.includes('appeals') &&
        !ck.includes('supreme')
          ? courtsByNorm.get(`district court ${ck}`) ?? courtsByNorm.get(`bankruptcy court ${ck}`)
          : undefined);
      if (hit) {
        const dest = validateArchetypeDestination(multi, 'court', hit.orgId);
        if (dest.kind === 'archetype') return dest;
      }
    }
    return undefined;
  };

  const resolveJudge = (rawJudge: string): CivicDestination | undefined => {
    const key = normalizePersonNameKey(rawJudge);
    if (!key || key.length < 4) return undefined;
    const exactBucket = judgesByExact.get(key);
    if (exactBucket && exactBucket.length === 1) {
      const dest = validateArchetypeDestination(multi, 'federal-judge', exactBucket[0]);
      if (dest.kind === 'archetype') return dest;
    }
    const parts = key.split(' ').filter(Boolean);
    if (parts.length >= 2) {
      const fl = `${parts[0]} ${parts[parts.length - 1]}`;
      const bucket = judgesByFirstLast.get(fl);
      if (bucket && bucket.length === 1) {
        const dest = validateArchetypeDestination(multi, 'federal-judge', bucket[0]);
        if (dest.kind === 'archetype') return dest;
      }
    }
    return undefined;
  };

  const resolveMember = (
    rawName: string,
    context?: MemberResolveContext
  ): CivicDestination | undefined => {
    const key = normalizePersonNameKey(rawName);
    if (!key || key.length < 4) return undefined;
    const hasContext = Boolean(context?.state || context?.district || context?.date);
    const exactBucket = membersByExact.get(key) ?? [];
    const parts = key.split(' ').filter(Boolean);
    const fl = parts.length >= 2 ? `${parts[0]} ${parts[parts.length - 1]}` : '';
    const flBucket = fl ? membersByFirstLast.get(fl) ?? [] : [];

    if (hasContext && context) {
      const exactFiltered = exactBucket.filter((c) => matchesMemberContext(c, context));
      if (exactFiltered.length === 1) {
        const dest = validateArchetypeDestination(
          multi,
          'member-of-congress',
          exactFiltered[0].targetKey
        );
        if (dest.kind === 'archetype') return dest;
      }
      const flFiltered = flBucket.filter((c) => matchesMemberContext(c, context));
      if (flFiltered.length === 1) {
        const dest = validateArchetypeDestination(
          multi,
          'member-of-congress',
          flFiltered[0].targetKey
        );
        if (dest.kind === 'archetype') return dest;
      }
      return undefined;
    }

    if (exactBucket.length === 1) {
      const dest = validateArchetypeDestination(multi, 'member-of-congress', exactBucket[0].targetKey);
      if (dest.kind === 'archetype') return dest;
    }
    if (flBucket.length === 1) {
      const dest = validateArchetypeDestination(multi, 'member-of-congress', flBucket[0].targetKey);
      if (dest.kind === 'archetype') return dest;
    }
    return undefined;
  };

  const resolveCompany = (rawName: string): CivicDestination | undefined => {
    const cleaned = rawName.trim();
    if (!cleaned || /^overall$/i.test(cleaned) || /^all manufacturers/i.test(cleaned)) {
      return undefined;
    }
    const ek = cleanEntityKey(cleaned);
    const exact = orgsByExact.get(ek);
    if (exact) return validateOrgDest(exact);
    const sk = stripCorpSuffixes(cleaned);
    if (sk && sk.length >= 4) {
      const stripped = orgsByStripped.get(sk);
      if (stripped) return validateOrgDest(stripped);
    }
    return undefined;
  };

  const resolveFilerOrg = (rawName: string): CivicDestination | undefined => {
    const cleaned = rawName.trim();
    if (!cleaned || /^public filer$/i.test(cleaned)) return undefined;
    // Direct org name match (including hyphen-normalized "co-operative" -> "cooperative").
    const candidateNames = [cleaned];
    // Handle FCC filers written as "Person Name, Title, the Organization Name".
    if (cleaned.includes(',')) {
      const lastSegment = cleaned.split(',').pop()?.replace(/^\s*the\s+/i, '').trim() ?? '';
      if (lastSegment.split(/\s+/).length >= 2 && lastSegment.length >= 6) {
        candidateNames.push(lastSegment);
      } else {
        return undefined;
      }
    }
    for (const cand of candidateNames) {
      const ek = cleanEntityKey(cand);
      const exact = orgsByExact.get(ek);
      if (exact) return validateOrgDest(exact);
      if (!cleaned.includes(',')) {
        const sk = stripCorpSuffixes(cand);
        if (sk && sk.length >= 5) {
          const stripped = orgsByStripped.get(sk);
          if (stripped) return validateOrgDest(stripped);
        }
      }
    }
    return undefined;
  };

  const lookup: ExplorerEntityLookup = {
    resolveCourt,
    resolveJudge,
    resolveMember,
    resolveCompany,
    resolveFilerOrg,
  };
  EXPLORER_LOOKUP_CACHE.set(multi, lookup);
  return lookup;
}

/** Names a docket's court and judge, and links the ones that have a profile. */
export function describeDocketCourtAndJudge(
  rawCourt: string,
  rawJudge: string,
  lookup?: Pick<ExplorerEntityLookup, 'resolveCourt' | 'resolveJudge'>
): { court: string; judge: string; cellDestinations: Record<string, CivicDestination> | undefined } {
  const court = formatCourtName(rawCourt);
  const judge = normalizeJudgeLookupName(normalizeDisplayName(rawJudge));
  const cellDestinations: Record<string, CivicDestination> = {};
  const courtDest = lookup?.resolveCourt(court) ?? lookup?.resolveCourt(rawCourt);
  if (courtDest) cellDestinations.court = courtDest;
  const judgeDest = judge ? lookup?.resolveJudge(judge) : undefined;
  if (judgeDest) cellDestinations.judge = judgeDest;
  return {
    court,
    judge: judge || '—',
    cellDestinations: courtDest || judgeDest ? cellDestinations : undefined,
  };
}

/** Links a case name to its docket on CourtListener, or to a search when the docket id is missing. */
export function linkCourtListenerDocket(docketId: string, caseName: string, label: string) {
  return {
    url: docketId
      ? `https://www.courtlistener.com/docket/${encodeURIComponent(docketId)}/`
      : `https://www.courtlistener.com/?q=${encodeURIComponent(caseName)}`,
    label,
    external: true,
  };
}
