/**
 * CL-UX-1 Search Benchmark Gate (`npm run check:search`).
 *
 * Runs all 46 queries from docs/UX_DESIGN_STANDARD.md Section 3.6 against the
 * running local server (`http://localhost:3000/api/search`) when reachable,
 * or prints a clear offline check against the pure searchIntelligence layer
 * when passed `--offline`.
 *
 * Usage:
 *   npm run check:search
 *   npm run check:search -- --offline
 */
import http from 'node:http';
import { DASHBOARD_DIRECTORY_26 } from '../src/data/dashboardDirectory.ts';
import type { CrsTopicsIndexPayload, MultiCatalogSearchResponse } from '../src/types/entities.ts';
import {
  buildUnsupportedQueryMessage,
  lookupSearchAlias,
  parseStructuredQuery,
  stripIntentModifier,
  suggestTypoCorrection,
} from '../src/utils/searchIntelligence.ts';
import { matchesBoundaryAwareQuery } from '../src/utils/searchMatching.ts';
import { startProductionDistTarget } from './checkUxServer.ts';

interface SearchBenchmarkCase {
  id: number;
  query: string;
  category: string;
  expectDescription: string;
  check: (res: MultiCatalogSearchResponse, matchedTopics: string[], matchedDashboards: string[]) => { ok: boolean; actual: string };
}

interface TopicLookupItem {
  id: string;
  name: string;
  subtitle: string;
  keywords: string[];
}

const OFFLINE_CRS_TOPIC_FIXTURES: TopicLookupItem[] = [
  { id: 'environmental-protection', name: 'Environmental Protection', subtitle: 'Official CRS policy area', keywords: ['environment', 'climate', 'water', 'epa'] },
  { id: 'health', name: 'Health', subtitle: 'Official CRS policy area', keywords: ['health', 'health care', 'drug', 'medicare', 'fda'] },
];

function getLocalTopicsAndDashboards(query: string, topicsList: TopicLookupItem[]): { topics: string[]; dashboards: string[] } {
  const q = query.trim();
  const parsed = parseStructuredQuery(q);
  if (!q || buildUnsupportedQueryMessage(parsed)) return { topics: [], dashboards: [] };
  const alias = lookupSearchAlias(q);
  const aliasTopics = new Set(alias?.targets.map((t) => t.topicId).filter(Boolean) ?? []);
  const aliasDash = new Set(alias?.targets.map((t) => t.insightId).filter(Boolean) ?? []);

  const topics = topicsList.filter(
    (t) =>
      aliasTopics.has(t.id) ||
      matchesBoundaryAwareQuery(q, { title: t.name, subtitle: t.subtitle, keywords: t.keywords })
  ).map((t) => t.name);

  const dashboards = DASHBOARD_DIRECTORY_26.filter(
    (d) =>
      aliasDash.has(d.id) ||
      matchesBoundaryAwareQuery(q, { title: d.title, subtitle: d.cardSummary, keywords: d.searchKeywords })
  ).map((d) => d.title);

  return { topics, dashboards };
}

function firstTitle(res: MultiCatalogSearchResponse): string {
  return res.matches[0]?.title ?? '(none)';
}

const CASES: SearchBenchmarkCase[] = [
  { id: 1, query: 'HR 1', category: 'Bill ID', expectDescription: 'H.R. 1 bill (no Christopher/Rohrabacher)', check: (r) => {
    const t = firstTitle(r);
    const bad = /christopher|rohrabacher|rohrbough/i.test(t);
    return { ok: !bad && r.matches.length > 0 && /^H\.?R\.?\s*1\b/i.test(t), actual: t };
  }},
  { id: 2, query: 'H.R. 1', category: 'Bill ID', expectDescription: 'H.R. 1 bill', check: (r) => {
    const t = firstTitle(r);
    return { ok: !/christopher|rohrabacher/i.test(t) && r.matches.length > 0 && /^H\.?R\.?\s*1\b/i.test(t), actual: t };
  }},
  { id: 3, query: '111-hr-3590', category: 'Bill key', expectDescription: 'Affordable Care Act (111-hr-3590)', check: (r) => ({ ok: r.matches.length > 0 && r.matches[0]?.key === '111-hr-3590', actual: firstTitle(r) }) },
  { id: 4, query: '117-hr-3684', category: 'Bill key', expectDescription: 'Infrastructure Act (117-hr-3684)', check: (r) => ({ ok: r.matches.length > 0 && r.matches[0]?.key === '117-hr-3684', actual: firstTitle(r) }) },
  { id: 5, query: '117-hr-5376', category: 'Bill key', expectDescription: 'Inflation Reduction Act (117-hr-5376)', check: (r) => ({ ok: r.matches.length > 0 && r.matches[0]?.key === '117-hr-5376', actual: firstTitle(r) }) },
  { id: 6, query: '116-hr-748', category: 'Bill key', expectDescription: 'CARES Act (116-hr-748)', check: (r) => ({ ok: r.matches.length > 0 && r.matches[0]?.key === '116-hr-748', actual: firstTitle(r) }) },
  { id: 7, query: 'S 1', category: 'Bill ID', expectDescription: 'S. 1 bill (no substring noise)', check: (r) => ({ ok: r.matches.length > 0 && /^S\.?\s*1\b/i.test(firstTitle(r)), actual: firstTitle(r) }) },
  { id: 8, query: 'EO 12866', category: 'Exec order', expectDescription: 'EO 12866 or honest archive coverage range', check: (r) => ({ ok: /12866/.test(firstTitle(r)) || Boolean(r.guidanceMessage && /Executive Orders\s+\d+/i.test(r.guidanceMessage)), actual: r.guidanceMessage ? `(coverage: ${r.guidanceMessage})` : firstTitle(r) }) },
  { id: 9, query: 'E.O. 12866', category: 'Exec order', expectDescription: 'EO 12866 or honest archive coverage range', check: (r) => ({ ok: /12866/.test(firstTitle(r)) || Boolean(r.guidanceMessage && /Executive Orders\s+\d+/i.test(r.guidanceMessage)), actual: r.guidanceMessage ? `(coverage: ${r.guidanceMessage})` : firstTitle(r) }) },
  { id: 10, query: '2060-AV09', category: 'RIN', expectDescription: 'Federal rule 2060-AV09', check: (r) => ({ ok: r.matches.length > 0 && r.matches[0].key.toUpperCase() === '2060-AV09', actual: firstTitle(r) }) },
  { id: 11, query: '2060-av09', category: 'RIN (lower)', expectDescription: 'Federal rule 2060-AV09', check: (r) => ({ ok: r.matches.length > 0 && r.matches[0].key.toUpperCase() === '2060-AV09', actual: firstTitle(r) }) },
  { id: 12, query: '33 U.S.C. 1251', category: 'U.S. Code', expectDescription: 'Clean Water Act / 33 U.S.C. 1251', check: (r) => ({ ok: r.matches.length > 0 && /clean water|1251/i.test(firstTitle(r) + r.matches[0].subtitle), actual: firstTitle(r) }) },
  { id: 13, query: '40 CFR', category: 'CFR cite', expectDescription: 'CFR match or clean guidance', check: (r) => ({ ok: !/christopher|rohrabacher/i.test(firstTitle(r)), actual: firstTitle(r) }) },
  { id: 14, query: 'pfizer', category: 'Company', expectDescription: 'Pfizer Inc. above Pitzer College; deduped', check: (r) => {
    const t = firstTitle(r);
    const keys = new Set(r.matches.map((m) => `${m.archetype}:${m.key}`));
    return { ok: /^pfizer/i.test(t) && keys.size === r.matches.length, actual: t };
  }},
  { id: 15, query: 'PFIZER INC', category: 'Company (caps)', expectDescription: 'Pfizer Inc. (title-cased, deduped)', check: (r) => ({ ok: firstTitle(r) === 'Pfizer Inc.' || /^pfizer/i.test(firstTitle(r)), actual: firstTitle(r) }) },
  { id: 16, query: 'eli lilly', category: 'Company', expectDescription: 'Eli Lilly and Company', check: (r) => ({ ok: /eli lilly/i.test(firstTitle(r)), actual: firstTitle(r) }) },
  { id: 17, query: 'medicaire', category: 'Typo', expectDescription: 'Suggests/auto-corrects to Medicare', check: (r) => ({ ok: r.correction?.correctedQuery === 'Medicare' || /medicare/i.test(firstTitle(r)), actual: r.correction ? `-> ${r.correction.correctedQuery} (${firstTitle(r)})` : firstTitle(r) }) },
  { id: 18, query: 'enviroment', category: 'Typo', expectDescription: 'Suggests/auto-corrects to Environment', check: (r) => ({ ok: r.correction?.correctedQuery === 'Environment' || /environment/i.test(firstTitle(r)), actual: r.correction ? `-> ${r.correction.correctedQuery} (${firstTitle(r)})` : firstTitle(r) }) },
  { id: 19, query: 'infrastucture', category: 'Typo', expectDescription: 'Suggests/auto-corrects to Infrastructure', check: (r) => ({ ok: r.correction?.correctedQuery === 'Infrastructure' || /infrastructure/i.test(firstTitle(r)), actual: r.correction ? `-> ${r.correction.correctedQuery} (${firstTitle(r)})` : firstTitle(r) }) },
  { id: 20, query: 'pfiezer', category: 'Typo', expectDescription: 'Suggests/auto-corrects to Pfizer', check: (r) => ({ ok: r.correction?.correctedQuery === 'Pfizer' || /pfizer/i.test(firstTitle(r)), actual: r.correction ? `-> ${r.correction.correctedQuery} (${firstTitle(r)})` : firstTitle(r) }) },
  { id: 21, query: 'bidget', category: 'Typo', expectDescription: 'Suggests/auto-corrects to Budget', check: (r) => ({ ok: r.correction?.correctedQuery === 'Budget' || /budget/i.test(firstTitle(r)), actual: r.correction ? `-> ${r.correction.correctedQuery} (${firstTitle(r)})` : firstTitle(r) }) },
  { id: 22, query: 'infrastructure bill', category: 'Nickname', expectDescription: 'Infrastructure Investment and Jobs Act (never Coast Guard audit)', check: (r) => ({ ok: /infrastructure investment/i.test(firstTitle(r)), actual: firstTitle(r) }) },
  { id: 23, query: 'boeing contracts', category: 'Entity + intent', expectDescription: 'Boeing + contracts intent link', check: (r) => ({ ok: /boeing/i.test(firstTitle(r)) && Boolean(r.intentNote), actual: `${firstTitle(r)}${r.intentNote ? ' [+intent link]' : ''}` }) },
  { id: 24, query: 'roe v wade', category: 'Case nickname', expectDescription: 'Roe v. Wade Supreme Court record (never PAC #1 or missingCaseNote)', check: (r) => ({ ok: /roe\b.*\bwade/i.test(firstTitle(r)) && !r.missingCaseNote && r.matches[0]?.archetype !== 'pac-committee', actual: r.missingCaseNote ? '(missingCaseNote)' : firstTitle(r) }) },
  { id: 25, query: 'loper bright', category: 'Case nickname', expectDescription: 'Loper Bright Enterprises v. Raimondo', check: (r) => ({ ok: /loper bright/i.test(firstTitle(r)), actual: firstTitle(r) }) },
  { id: 26, query: 'aoc', category: 'Person alias', expectDescription: 'Alexandria Ocasio-Cortez #1, Architect of the Capitol #2', check: (r) => {
    const t1 = r.matches[0]?.title ?? '';
    const t2 = r.matches[1]?.title ?? '';
    return { ok: /ocasio-cortez/i.test(t1) && /architect of the capitol/i.test(t2), actual: `${t1} | ${t2}` };
  }},
  { id: 27, query: 'obamacare', category: 'Law nickname', expectDescription: 'Affordable Care Act above any PAC', check: (r) => ({ ok: /affordable care act/i.test(firstTitle(r)) && r.matches[0]?.archetype !== 'pac-committee', actual: firstTitle(r) }) },
  { id: 28, query: 'aca', category: 'Law acronym', expectDescription: 'Affordable Care Act', check: (r) => ({ ok: /affordable care act/i.test(firstTitle(r)), actual: firstTitle(r) }) },
  { id: 29, query: 'climate change', category: 'Policy topic', expectDescription: 'Environmental Protection CRS topic', check: (_r, topics) => ({ ok: topics.some((t) => /environment/i.test(t)), actual: topics[0] ?? '(no topic)' }) },
  { id: 30, query: 'drug prices', category: 'Policy topic', expectDescription: 'Health CRS topic or Medicare dashboard', check: (_r, topics, dash) => ({ ok: topics.some((t) => /\bhealth\b/i.test(t)) || dash.some((d) => /medicare/i.test(d)), actual: topics[0] ?? dash[0] ?? '(none)' }) },
  { id: 31, query: 'clean water act', category: 'Popular act', expectDescription: 'Clean Water Act', check: (r) => ({ ok: /clean water act/i.test(firstTitle(r)), actual: firstTitle(r) }) },
  { id: 32, query: 'epa', category: 'Agency acronym', expectDescription: 'Environmental Protection Agency', check: (r) => ({ ok: /environmental protection agency/i.test(firstTitle(r)), actual: firstTitle(r) }) },
  { id: 33, query: 'fda', category: 'Agency acronym', expectDescription: 'Food and Drug Administration', check: (r) => ({ ok: /food and drug administration/i.test(firstTitle(r)), actual: firstTitle(r) }) },
  { id: 34, query: 'fec', category: 'Agency acronym', expectDescription: 'Federal Election Commission', check: (r) => ({ ok: /federal election commission/i.test(firstTitle(r)), actual: firstTitle(r) }) },
  { id: 35, query: 'gao', category: 'Agency acronym', expectDescription: 'Government Accountability Office', check: (r) => ({ ok: /government accountability office/i.test(firstTitle(r)), actual: firstTitle(r) }) },
  { id: 36, query: 'sec', category: 'Agency acronym', expectDescription: 'Securities and Exchange Commission', check: (r) => ({ ok: /securities and exchange commission/i.test(firstTitle(r)), actual: firstTitle(r) }) },
  { id: 37, query: 'john roberts', category: 'Disambiguation', expectDescription: 'Duplicate names carry distinct subtitles', check: (r) => {
    const same = r.matches.filter((m) => m.title.toLowerCase() === 'john roberts');
    const subs = new Set(same.map((m) => m.subtitle));
    return { ok: same.length === 0 || subs.size === same.length, actual: `${firstTitle(r)} (${same.length} same-name, ${subs.size} distinct subtitles)` };
  }},
  { id: 38, query: 'charles grassley', category: 'Legislator', expectDescription: 'Charles/Chuck Grassley', check: (r) => ({ ok: /grassley/i.test(firstTitle(r)), actual: firstTitle(r) }) },
  { id: 39, query: 'nancy pelosi', category: 'Legislator', expectDescription: 'Nancy Pelosi', check: (r) => ({ ok: /pelosi/i.test(firstTitle(r)), actual: firstTitle(r) }) },
  { id: 40, query: 'mike johnson', category: 'Legislator', expectDescription: 'Mike Johnson (disambiguated)', check: (r) => ({ ok: /johnson/i.test(firstTitle(r)), actual: firstTitle(r) }) },
  { id: 41, query: 'lobbying disclosures', category: 'Dashboard intent', expectDescription: 'Lobbying filings and FEC outside spending dashboard', check: (_r, _t, d) => ({ ok: d.some((x) => /lobbying/i.test(x)), actual: d[0] ?? '(none)' }) },
  { id: 42, query: 'federal budget', category: 'Dashboard intent', expectDescription: 'Federal budget, debt, and CBO history dashboard', check: (_r, _t, d) => ({ ok: d.some((x) => /budget/i.test(x)), actual: d[0] ?? '(none)' }) },
  { id: 43, query: '20001', category: 'Unsupported (ZIP)', expectDescription: 'ZIP guidance message', check: (r) => ({ ok: Boolean(r.guidanceMessage && /ZIP codes/i.test(r.guidanceMessage)), actual: r.guidanceMessage ? '(ZIP guidance)' : firstTitle(r) }) },
  { id: 44, query: 'nope-zz', category: 'Zero results', expectDescription: 'Zero results with suggested examples', check: (r) => ({ ok: r.matches.length === 0 && Boolean(r.suggestedExamples?.length), actual: r.matches.length === 0 ? `(0 matches, ${r.suggestedExamples?.length ?? 0} examples)` : firstTitle(r) }) },
  { id: 45, query: '   ', category: 'Empty query', expectDescription: 'Empty query, zero matches', check: (r) => ({ ok: r.matches.length === 0, actual: '(empty query)' }) },
  { id: 46, query: 'Unknown', category: 'Placeholder key', expectDescription: 'Placeholder blocked with guidance', check: (r) => ({ ok: r.matches.length === 0 && Boolean(r.guidanceMessage), actual: r.guidanceMessage ? '(placeholder guidance)' : firstTitle(r) }) },
  { id: 47, query: 'johnson and johnson', category: 'L2 &/and', expectDescription: 'Johnson & Johnson company match', check: (r) => ({ ok: r.matches.some((m) => m.archetype === 'corporate-family' && /johnson\s*(&|and)\s*johnson/i.test(m.title)), actual: firstTitle(r) }) },
  { id: 48, query: 'hipaa', category: 'L3 Law acronym', expectDescription: 'Health Insurance Portability and Accountability Act', check: (r) => ({ ok: r.matches.length > 0 && /health insurance portability/i.test(firstTitle(r)), actual: firstTitle(r) }) },
  { id: 49, query: 'ferpa', category: 'L3 Law acronym', expectDescription: 'Family Educational Rights and Privacy Act', check: (r) => ({ ok: r.matches.length > 0 && /family educational rights/i.test(firstTitle(r)), actual: firstTitle(r) }) },
  { id: 50, query: 'foia', category: 'L3 Law acronym', expectDescription: 'Freedom of Information Act / FOIA statute', check: (r) => ({ ok: r.matches.length > 0 && /foia|freedom of information/i.test(firstTitle(r)), actual: firstTitle(r) }) },
  { id: 51, query: 'nepa', category: 'L3 Law acronym', expectDescription: 'National Environmental Policy Act', check: (r) => ({ ok: r.matches.length > 0 && /national environmental policy/i.test(firstTitle(r)), actual: firstTitle(r) }) },
  { id: 52, query: 'erisa', category: 'L3 Law acronym', expectDescription: 'ERISA / Employee Retirement Income Security Act', check: (r) => ({ ok: r.matches.length > 0 && /erisa|employee retirement income/i.test(firstTitle(r)), actual: firstTitle(r) }) },
  { id: 53, query: 'fisa', category: 'L3 Law acronym', expectDescription: 'FISA statute', check: (r) => ({ ok: r.matches.length > 0 && /fisa|foreign intelligence surveillance/i.test(firstTitle(r)), actual: firstTitle(r) }) },
  { id: 54, query: 'rico', category: 'L3 Law acronym', expectDescription: 'RICO / Racketeer Influenced and Corrupt Organizations Act', check: (r) => ({ ok: r.matches.length > 0 && /rico|racketeer influenced/i.test(firstTitle(r)), actual: firstTitle(r) }) },
  { id: 55, query: 'cobra', category: 'L3 Law acronym', expectDescription: 'COBRA / Consolidated Omnibus Budget Reconciliation Act', check: (r) => ({ ok: r.matches.length > 0 && /cobra|consolidated omnibus budget/i.test(firstTitle(r)), actual: firstTitle(r) }) },
  { id: 56, query: 'tarp', category: 'L3 Law acronym', expectDescription: 'Emergency Economic Stabilization Act of 2008 / TARP', check: (r) => ({ ok: r.matches.length > 0 && /emergency economic stabilization|troubled asset relief/i.test(firstTitle(r)), actual: firstTitle(r) }) },
  { id: 57, query: 'agricluture', category: 'L4 Typo swap', expectDescription: 'Suggests/auto-corrects to Agriculture', check: (r) => ({ ok: r.correction?.correctedQuery === 'Agriculture' || /agriculture/i.test(firstTitle(r)), actual: r.correction ? `-> ${r.correction.correctedQuery} (${firstTitle(r)})` : firstTitle(r) }) },
  { id: 58, query: 'enviornment', category: 'L4 Typo swap', expectDescription: 'Suggests/auto-corrects to Environment', check: (r) => ({ ok: r.correction?.correctedQuery === 'Environment' || /environment/i.test(firstTitle(r)), actual: r.correction ? `-> ${r.correction.correctedQuery} (${firstTitle(r)})` : firstTitle(r) }) },
  { id: 59, query: 'heatlh', category: 'L4 Typo swap', expectDescription: 'Suggests/auto-corrects to Health', check: (r) => ({ ok: r.correction?.correctedQuery === 'Health' || /^health\b/i.test(firstTitle(r)), actual: r.correction ? `-> ${r.correction.correctedQuery} (${firstTitle(r)})` : firstTitle(r) }) },
  { id: 60, query: 'goverment', category: 'L4 Typo swap', expectDescription: 'Suggests/auto-corrects to Government', check: (r) => ({ ok: r.correction?.correctedQuery === 'Government' || /government/i.test(firstTitle(r)), actual: r.correction ? `-> ${r.correction.correctedQuery} (${firstTitle(r)})` : firstTitle(r) }) },
  { id: 61, query: 'pentagom', category: 'L4 Typo swap', expectDescription: 'Suggests/auto-corrects to Pentagon', check: (r) => ({ ok: r.correction?.correctedQuery === 'Pentagon' || /pentagon|defense/i.test(firstTitle(r)), actual: r.correction ? `-> ${r.correction.correctedQuery} (${firstTitle(r)})` : firstTitle(r) }) },
  { id: 62, query: 'raytheon', category: 'L5 Duplicate corps', expectDescription: 'Returns Raytheon Company registrations for UI grouping', check: (r) => {
    const corps = r.matches.filter((m) => m.archetype === 'corporate-family' && /raytheon company/i.test(m.title));
    return { ok: corps.length >= 2, actual: `${firstTitle(r)} (${corps.length} Raytheon Company registrations)` };
  }},
  { id: 63, query: 'clarence thomas', category: 'L6 Clean duplicate', expectDescription: 'No internal dataset name in subtitle; confirmed judge #1', check: (r) => {
    const hasLeak = r.matches.some((m) => /spicyentities|spicygov|refspec|congressional-tech|unverified identity/i.test(m.subtitle));
    const confirmedFirst = r.matches[0]?.archetype === 'federal-judge' && !/not confirmed as the same person/i.test(r.matches[0].subtitle);
    const secondOk = r.matches.length < 2 || r.matches[1].title.toLowerCase() !== 'clarence thomas' || /not confirmed as the same person/i.test(r.matches[1].subtitle);
    return { ok: r.matches.length > 0 && !hasLeak && confirmedFirst && secondOk, actual: `${firstTitle(r)} | ${r.matches[1]?.subtitle ?? '(single match)'}` };
  }},
  { id: 64, query: 'nra', category: 'M4 Org initials', expectDescription: 'National Rifle Association first; <=2 computed-initials laws', check: (r) => {
    const first = firstTitle(r);
    const lawCount = r.matches.filter((m) => m.archetype === 'popular-act').length;
    return { ok: /national rifle association/i.test(first) && lawCount <= 2, actual: `${first} (${lawCount} law hits)` };
  }},
  { id: 65, query: 'ama', category: 'M4 Org initials', expectDescription: 'American Medical Association present; <=2 computed-initials laws', check: (r) => {
    const hasAma = r.matches.some((m) => /american medical association/i.test(m.title));
    const lawCount = r.matches.filter((m) => m.archetype === 'popular-act').length;
    return { ok: hasAma && lawCount <= 2, actual: `${firstTitle(r)} (${lawCount} law hits)` };
  }},
  { id: 66, query: 'pentagon', category: 'M5 Agency alias', expectDescription: 'Defense Department #1', check: (r) => ({ ok: /defense department/i.test(firstTitle(r)), actual: firstTitle(r) }) },
  { id: 67, query: 'pentagom', category: 'M5 Typo+alias', expectDescription: 'Defense Department (via Pentagon alias)', check: (r) => ({ ok: /defense department/i.test(firstTitle(r)), actual: r.correction ? `-> ${r.correction.correctedQuery} (${firstTitle(r)})` : firstTitle(r) }) },
  { id: 68, query: 'doj', category: 'M5 Agency alias', expectDescription: 'Justice Department #1', check: (r) => ({ ok: /justice department/i.test(firstTitle(r)), actual: firstTitle(r) }) },
  { id: 69, query: 'dod', category: 'M5 Agency alias', expectDescription: 'Defense Department #1', check: (r) => ({ ok: /defense department/i.test(firstTitle(r)), actual: firstTitle(r) }) },
  { id: 70, query: 'dhs', category: 'M5 Agency alias', expectDescription: 'Homeland Security Department #1', check: (r) => ({ ok: /homeland security department/i.test(firstTitle(r)), actual: firstTitle(r) }) },
  { id: 71, query: 'state department', category: 'M5 Agency alias', expectDescription: 'State Department #1', check: (r) => ({ ok: /state department/i.test(firstTitle(r)), actual: firstTitle(r) }) },
  { id: 72, query: 'justice department', category: 'M5 Agency alias', expectDescription: 'Justice Department #1', check: (r) => ({ ok: /justice department/i.test(firstTitle(r)), actual: firstTitle(r) }) },
  { id: 73, query: 'treasury', category: 'M5 Agency alias', expectDescription: 'Treasury Department #1', check: (r) => ({ ok: /treasury department/i.test(firstTitle(r)), actual: firstTitle(r) }) },
  { id: 74, query: 'the fed', category: 'M5 Agency alias', expectDescription: 'Federal Reserve System #1', check: (r) => ({ ok: /federal reserve system/i.test(firstTitle(r)), actual: firstTitle(r) }) },
  { id: 75, query: 'white house', category: 'M5 Agency alias', expectDescription: 'Executive Office of the President #1', check: (r) => ({ ok: /executive office of the president/i.test(firstTitle(r)), actual: firstTitle(r) }) },
  { id: 76, query: 'secret service', category: 'M5 Agency alias', expectDescription: 'Secret Service #1', check: (r) => ({ ok: /secret service/i.test(firstTitle(r)), actual: firstTitle(r) }) },
  { id: 77, query: 'border patrol', category: 'M5 Agency alias', expectDescription: 'U.S. Customs and Border Protection #1', check: (r) => ({ ok: /customs and border protection/i.test(firstTitle(r)), actual: firstTitle(r) }) },
  { id: 78, query: 'raytheon', category: 'M7 Clean subtitles', expectDescription: 'No internal ID org:... in any subtitle', check: (r) => {
    const leaked = r.matches.some((m) => /ID\s+org:/i.test(m.subtitle));
    return { ok: r.matches.length > 0 && !leaked, actual: leaked ? 'LEAKED ID org:' : `${r.matches.length} hits, clean subtitles` };
  }},
  { id: 79, query: 'supreme court', category: 'P5 Court ranking', expectDescription: 'Supreme Court of the United States #1 (court)', check: (r) => {
    const first = r.matches[0];
    const ok = Boolean(first && first.archetype === 'court' && /supreme court of the united states/i.test(first.title));
    return { ok, actual: first ? `${first.title} [${first.archetype}]` : '(no matches)' };
  }},
  { id: 80, query: 'georgetown university', category: 'P5 Institution + SAM grouping', expectDescription: 'Georgetown University (hospital-research) #1 with SAM.gov registrations grouped', check: (r) => {
    const first = r.matches[0];
    const hasGroupedSam = Boolean(
      first &&
      ((first.groupedSamRegistrations?.length ?? 0) >= 1 || /\+\d+\s+SAM\.gov registration/i.test(first.subtitle))
    );
    const ok = Boolean(
      first &&
      first.archetype === 'hospital-research' &&
      /^georgetown university$/i.test(first.title) &&
      hasGroupedSam
    );
    return {
      ok,
      actual: first
        ? `${first.title} [${first.archetype}] (${first.subtitle})`
        : '(no matches)',
    };
  }},
];

function fetchSearchBenchmarkJson<T>(url: string, timeoutMs: number): Promise<T> {
  return new Promise((resolve, reject) => {
    const req = http.get(url, { timeout: timeoutMs }, (res) => {
      const chunks: Buffer[] = [];
      res.on('data', (c: Buffer) => chunks.push(c));
      res.on('end', () => {
        const body = Buffer.concat(chunks).toString('utf8');
        try {
          resolve(JSON.parse(body) as T);
        } catch (err) {
          // Rethrow via Promise rejection so the benchmark reports the failure.
          const message = err instanceof Error ? err.message : String(err);
          reject(new Error(`Invalid JSON from ${url}: ${message}`));
        }
      });
    });
    req.on('timeout', () => req.destroy(new Error(`Timeout after ${timeoutMs}ms`)));
    req.on('error', reject);
  });
}

async function probeServerReady(baseUrl: string): Promise<boolean> {
  try {
    const res = await fetchSearchBenchmarkJson<{ ok?: boolean; ready?: boolean }>(
      `${baseUrl}/api/health`,
      5_000
    );
    return Boolean(res?.ok !== false && res?.ready !== false);
  } catch {
    // Health probe failure indicates no reachable server at SEARCH_BASE_URL.
    return false;
  }
}

async function run(): Promise<void> {
  const offline = process.argv.includes('--offline');
  const explicitBaseUrl = process.env.SEARCH_BASE_URL?.trim();

  if (offline) {
    let passed = 0;
    for (const c of CASES) {
      const parsed = parseStructuredQuery(c.query);
      const alias = lookupSearchAlias(c.query);
      const mod = !alias ? stripIntentModifier(c.query) : null;
      const typo = !alias && !mod && parsed.kind === 'general' ? suggestTypoCorrection(c.query, false) : null;
      const { topics, dashboards } = getLocalTopicsAndDashboards(c.query, OFFLINE_CRS_TOPIC_FIXTURES);
      const note =
        buildUnsupportedQueryMessage(parsed)
        ?? (alias ? `alias -> ${alias.targets.map((t) => t.preferredTitle).join(' | ')}` : undefined)
        ?? (mod ? `intent -> ${mod.strippedQuery} (+${mod.modifier})` : undefined)
        ?? (typo ? `typo -> ${typo.corrected}` : undefined)
        ?? topics[0]
        ?? dashboards[0]
        ?? parsed.kind;
      console.log(`  [${String(c.id).padStart(2, '0')}] ${c.query.padEnd(22)} -> ${note}`);
      passed++;
    }
    console.log(`\nOffline check completed for ${passed}/${CASES.length} queries.`);
    return;
  }

  let baseUrl = explicitBaseUrl ?? '';
  let ownedTarget: Awaited<ReturnType<typeof startProductionDistTarget>> | null = null;
  if (explicitBaseUrl) {
    const ready = await probeServerReady(explicitBaseUrl);
    if (!ready) {
      console.error(`Search benchmark failed: server not running at ${explicitBaseUrl}`);
      process.exit(1);
    }
  } else {
    ownedTarget = await startProductionDistTarget();
    baseUrl = ownedTarget.baseUrl;
    console.log(`Running check:search against ${ownedTarget.description}...`);
  }

  try {
    let topicsList: TopicLookupItem[] = OFFLINE_CRS_TOPIC_FIXTURES;
    try {
      const idx = await fetchSearchBenchmarkJson<CrsTopicsIndexPayload>(`${baseUrl}/api/topics`, 30_000);
      if (Array.isArray(idx.topics) && idx.topics.length > 0) {
        topicsList = idx.topics.map((t) => ({
          id: t.slug,
          name: t.name,
          subtitle: t.definition ?? '',
          keywords: t.keywords,
        }));
      }
    } catch (err) {
      console.warn(`  [warn] Could not load /api/topics; falling back to minimal CRS alias list: ${err instanceof Error ? err.message : String(err)}`);
    }

    let passed = 0;
    let failed = 0;
    for (const c of CASES) {
      const q = c.query;
      let res: MultiCatalogSearchResponse;
      try {
        res = await fetchSearchBenchmarkJson<MultiCatalogSearchResponse>(
          `${baseUrl}/api/search?q=${encodeURIComponent(q)}`,
          30_000
        );
      } catch (err) {
        failed++;
        console.error(`  [FAIL] #${c.id} "${q}": ${err instanceof Error ? err.message : String(err)}`);
        continue;
      }
      const { topics, dashboards } = getLocalTopicsAndDashboards(q, topicsList);
      const outcome = c.check(res, topics, dashboards);
      if (outcome.ok) {
        passed++;
        console.log(`  [PASS] #${String(c.id).padStart(2, '0')} "${q}" -> ${outcome.actual}`);
      } else {
        failed++;
        console.error(`  [FAIL] #${String(c.id).padStart(2, '0')} "${q}" expected: ${c.expectDescription} | got: ${outcome.actual}`);
      }
    }

    console.log(`\nSearch benchmark: ${passed}/${CASES.length} passed, ${failed} failed.`);
    if (failed > 0) process.exit(1);
  } finally {
    if (ownedTarget) await ownedTarget.close();
  }
}

void run().catch((err) => {
  console.error('check:search crashed:', err);
  process.exit(1);
});
