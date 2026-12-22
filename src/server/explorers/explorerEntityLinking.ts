import type { CivicDestination, EntityArchetypeId } from '../../types/navigation.ts';
import { formatCourtName } from '../../utils/civicLabelFormatters.ts';
import { validateArchetypeDestination } from '../dossiers/linkValidator.ts';
import { archetypeForOrgKind } from '../graph/graphIndexBuilders.ts';
import type { MultiCatalogDataCache, OrgEntityMeta } from '../graph/graphTypes.ts';

export interface ExplorerEntityLookup {
  resolveCourt: (rawCourt: string) => CivicDestination | undefined;
  resolveJudge: (rawJudge: string) => CivicDestination | undefined;
  resolveMember: (rawName: string) => CivicDestination | undefined;
  resolveCompany: (rawName: string) => CivicDestination | undefined;
  resolveFilerOrg: (rawName: string) => CivicDestination | undefined;
}

const CORP_SUFFIX_RE =
  /\b(?:inc|incorporated|llc|llp|lp|ltd|limited|corp|corporation|co|company|plc|holdings?|group|usa|us|primarycare|pharma|pharmaceuticals?|pharmaceutical|laboratories|labs|therapeutics|biotech|biosciences|healthcare|medical)\b\.?/gi;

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

  const judgesByExact = new Map<string, string>();
  const judgesByFirstLast = new Map<string, string[]>();
  const membersByExact = new Map<string, string>();
  const membersByFirstLast = new Map<string, string[]>();

  for (const person of multi.people.byId.values()) {
    const full = normalizePersonNameKey(person.name);
    if (!full) continue;
    const parts = full.split(' ').filter(Boolean);
    const firstLast = parts.length >= 2 ? `${parts[0]} ${parts[parts.length - 1]}` : full;

    if (person.role === 'judge' || person.role === 'non_article_iii_judge') {
      if (!judgesByExact.has(full)) judgesByExact.set(full, person.id);
      const list = judgesByFirstLast.get(firstLast);
      if (list) list.push(person.id);
      else judgesByFirstLast.set(firstLast, [person.id]);
    }
    if (person.bioguide || person.role === 'member_of_congress' || person.terms.length > 0) {
      const targetKey = person.bioguide || person.id;
      if (!membersByExact.has(full)) membersByExact.set(full, targetKey);
      const list = membersByFirstLast.get(firstLast);
      if (list) list.push(targetKey);
      else membersByFirstLast.set(firstLast, [targetKey]);
    }
  }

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
    const exactId = judgesByExact.get(key);
    if (exactId) {
      const dest = validateArchetypeDestination(multi, 'federal-judge', exactId);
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

  const resolveMember = (rawName: string): CivicDestination | undefined => {
    const key = normalizePersonNameKey(rawName);
    if (!key || key.length < 4) return undefined;
    const exactKey = membersByExact.get(key);
    if (exactKey) {
      const dest = validateArchetypeDestination(multi, 'member-of-congress', exactKey);
      if (dest.kind === 'archetype') return dest;
    }
    const parts = key.split(' ').filter(Boolean);
    if (parts.length >= 2) {
      const fl = `${parts[0]} ${parts[parts.length - 1]}`;
      const bucket = membersByFirstLast.get(fl);
      if (bucket && bucket.length === 1) {
        const dest = validateArchetypeDestination(multi, 'member-of-congress', bucket[0]);
        if (dest.kind === 'archetype') return dest;
      }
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
      const tokens = sk.split(' ').filter(Boolean);
      if (tokens.length >= 2 && tokens[0].length >= 5) {
        const leadHit = orgsByStripped.get(tokens[0]);
        if (leadHit && leadHit.secCik) return validateOrgDest(leadHit);
      }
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

const LDA_ISSUE_TO_CRS_TOPIC_SLUG: Record<string, string> = {
  HCR: 'health',
  MMM: 'health',
  PHA: 'health',
  TAX: 'taxation',
  BUD: 'economics-and-public-finance',
  ENG: 'energy',
  FUE: 'energy',
  UTI: 'energy',
  ENV: 'environmental-protection',
  DEF: 'armed-forces-and-national-security',
  FIN: 'finance-and-financial-sector',
  BAN: 'finance-and-financial-sector',
  TEC: 'science-technology-communications',
  CPI: 'science-technology-communications',
  TRD: 'foreign-trade-and-international-finance',
  TRA: 'transportation-and-public-works',
  EDU: 'education',
  AGR: 'agriculture-and-food',
  HOU: 'housing-and-community-development',
  IMM: 'immigration',
  LAW: 'crime-and-law-enforcement',
  LBR: 'labor-and-employment',
  RET: 'social-welfare',
  VET: 'armed-forces-and-national-security',
};

export function resolveLdaIssueTopicSlug(issueCode: string): string | undefined {
  return LDA_ISSUE_TO_CRS_TOPIC_SLUG[issueCode.trim().toUpperCase()];
}

export function resolveLdaIssueTopicHref(issueCode: string): string | undefined {
  const slug = resolveLdaIssueTopicSlug(issueCode);
  return slug ? `#/topic/${slug}` : undefined;
}
