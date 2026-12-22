/**
 * CL-UX-1 Search Benchmark Gate (`npm run check:search`).
 *
 * Runs the 80 queries below: the 46 of docs/UX_DESIGN_STANDARD.md Section 3.6 and later
 * additions. Each query states two expectations:
 *   - `offline`: how the query is understood before any data is read (a bill number, an
 *     alias, a corrected typo, ...), checked in both modes and in `npm test`;
 *   - `top` and `check`: what the search must return, checked against a running server.
 *
 * By default it starts this checkout's production build on a free port.
 *
 * Usage:
 *   npm run check:search
 *   npm run check:search -- --offline              only how queries are understood
 *   SEARCH_BASE_URL=http://... npm run check:search   an already-running server
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DASHBOARD_DIRECTORY_26 } from '../src/data/dashboardDirectory.ts';
import type { CrsTopicsIndexPayload, LiveSearchMatch, MultiCatalogSearchResponse } from '../src/types/entities.ts';
import {
  buildUnsupportedQueryMessage,
  lookupSearchAlias,
  parseStructuredQuery,
  stripIntentModifier,
  suggestTypoCorrection,
} from '../src/utils/searchIntelligence.ts';
import { matchesBoundaryAwareQuery } from '../src/utils/searchMatching.ts';
import { httpGet, isHealthReady, httpGetJson, startProductionDistTarget } from './checkUxServer.ts';

export interface SearchBenchmarkCase {
  id: number;
  query: string;
  category: string;
  expectDescription: string;
  /** How the query is understood without data (see `interpretQuery`); a list when more than one reading is right. */
  offline: string | readonly string[];
  /** Record type, and where it is certain the key, of the first result. */
  top?: { archetype: LiveSearchMatch['archetype']; key?: string };
  check: (res: MultiCatalogSearchResponse, matchedTopics: string[], matchedDashboards: string[]) => { ok: boolean; actual: string };
}

interface TopicLookupItem {
  id: string;
  name: string;
  subtitle: string;
  keywords: string[];
}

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

export const CASES: SearchBenchmarkCase[] = [
  { id: 1, query: 'HR 1', category: 'Bill ID', offline: 'bill_number H.R. 1', top: { archetype: 'bill-diff' }, expectDescription: 'H.R. 1 bill (no Christopher/Rohrabacher)', check: (r) => {
    const t = firstTitle(r);
    const bad = /christopher|rohrabacher|rohrbough/i.test(t);
    return { ok: !bad && r.matches.length > 0 && /^H\.?R\.?\s*1\b/i.test(t), actual: t };
  }},
  { id: 2, query: 'H.R. 1', category: 'Bill ID', offline: 'bill_number H.R. 1', top: { archetype: 'bill-diff' }, expectDescription: 'H.R. 1 bill', check: (r) => {
    const t = firstTitle(r);
    return { ok: !/christopher|rohrabacher/i.test(t) && r.matches.length > 0 && /^H\.?R\.?\s*1\b/i.test(t), actual: t };
  }},
  { id: 3, query: '111-hr-3590', category: 'Bill key', offline: 'bill_key 111-hr-3590', top: { archetype: 'bill-diff', key: '111-hr-3590' }, expectDescription: 'Affordable Care Act (111-hr-3590)', check: (r) => ({ ok: r.matches.length > 0 && r.matches[0]?.key === '111-hr-3590', actual: firstTitle(r) }) },
  { id: 4, query: '117-hr-3684', category: 'Bill key', offline: 'bill_key 117-hr-3684', top: { archetype: 'bill-diff', key: '117-hr-3684' }, expectDescription: 'Infrastructure Act (117-hr-3684)', check: (r) => ({ ok: r.matches.length > 0 && r.matches[0]?.key === '117-hr-3684', actual: firstTitle(r) }) },
  { id: 5, query: '117-hr-5376', category: 'Bill key', offline: 'bill_key 117-hr-5376', top: { archetype: 'bill-diff', key: '117-hr-5376' }, expectDescription: 'Inflation Reduction Act (117-hr-5376)', check: (r) => ({ ok: r.matches.length > 0 && r.matches[0]?.key === '117-hr-5376', actual: firstTitle(r) }) },
  { id: 6, query: '116-hr-748', category: 'Bill key', offline: 'bill_key 116-hr-748', top: { archetype: 'bill-diff', key: '116-hr-748' }, expectDescription: 'CARES Act (116-hr-748)', check: (r) => ({ ok: r.matches.length > 0 && r.matches[0]?.key === '116-hr-748', actual: firstTitle(r) }) },
  { id: 7, query: 'S 1', category: 'Bill ID', offline: 'bill_number S. 1', top: { archetype: 'bill-diff' }, expectDescription: 'S. 1 bill (no substring noise)', check: (r) => ({ ok: r.matches.length > 0 && /^S\.?\s*1\b/i.test(firstTitle(r)), actual: firstTitle(r) }) },
  { id: 8, query: 'EO 12866', category: 'Exec order', offline: 'executive_order EO 12866', expectDescription: 'EO 12866 or honest archive coverage range', check: (r) => ({ ok: /12866/.test(firstTitle(r)) || Boolean(r.guidanceMessage && /Executive Orders\s+\d+/i.test(r.guidanceMessage)), actual: r.guidanceMessage ? `(coverage: ${r.guidanceMessage})` : firstTitle(r) }) },
  { id: 9, query: 'E.O. 12866', category: 'Exec order', offline: 'executive_order EO 12866', expectDescription: 'EO 12866 or honest archive coverage range', check: (r) => ({ ok: /12866/.test(firstTitle(r)) || Boolean(r.guidanceMessage && /Executive Orders\s+\d+/i.test(r.guidanceMessage)), actual: r.guidanceMessage ? `(coverage: ${r.guidanceMessage})` : firstTitle(r) }) },
  { id: 10, query: '2060-AV09', category: 'RIN', offline: 'rin 2060-AV09', top: { archetype: 'federal-rule', key: '2060-AV09' }, expectDescription: 'Federal rule 2060-AV09', check: (r) => ({ ok: r.matches.length > 0 && r.matches[0].key.toUpperCase() === '2060-AV09', actual: firstTitle(r) }) },
  { id: 11, query: '2060-av09', category: 'RIN (lower)', offline: 'rin 2060-AV09', top: { archetype: 'federal-rule', key: '2060-AV09' }, expectDescription: 'Federal rule 2060-AV09', check: (r) => ({ ok: r.matches.length > 0 && r.matches[0].key.toUpperCase() === '2060-AV09', actual: firstTitle(r) }) },
  { id: 12, query: '33 U.S.C. 1251', category: 'U.S. Code', offline: 'usc 33 U.S.C. 1251', top: { archetype: 'popular-act' }, expectDescription: 'Clean Water Act / 33 U.S.C. 1251', check: (r) => ({ ok: r.matches.length > 0 && /clean water|1251/i.test(firstTitle(r) + r.matches[0].subtitle), actual: firstTitle(r) }) },
  { id: 13, query: '40 CFR', category: 'CFR cite', offline: 'cfr 40 CFR', top: { archetype: 'federal-rule' }, expectDescription: 'A rule that names 40 CFR', check: (r) => ({ ok: /\b40 CFR\b/i.test(`${firstTitle(r)} ${r.matches[0]?.subtitle ?? ''}`), actual: firstTitle(r) }) },
  { id: 14, query: 'pfizer', category: 'Company', offline: 'words pfizer', top: { archetype: 'corporate-family', key: 'org:2c30ac312e8ac402' }, expectDescription: 'Pfizer Inc. above Pitzer College; deduped', check: (r) => {
    const t = firstTitle(r);
    const keys = new Set(r.matches.map((m) => `${m.archetype}:${m.key}`));
    return { ok: /^pfizer/i.test(t) && keys.size === r.matches.length, actual: t };
  }},
  { id: 15, query: 'PFIZER INC', category: 'Company (caps)', offline: 'words pfizer inc', top: { archetype: 'corporate-family', key: 'org:2c30ac312e8ac402' }, expectDescription: 'Pfizer Inc. (title-cased, deduped)', check: (r) => ({ ok: firstTitle(r) === 'Pfizer Inc.' || /^pfizer/i.test(firstTitle(r)), actual: firstTitle(r) }) },
  { id: 16, query: 'eli lilly', category: 'Company', offline: 'words eli lilly', top: { archetype: 'corporate-family', key: 'org:24d2f6d5d536fbb2' }, expectDescription: 'Eli Lilly and Company', check: (r) => ({ ok: /eli lilly/i.test(firstTitle(r)), actual: firstTitle(r) }) },
  { id: 17, query: 'medicaire', category: 'Typo', offline: 'typo Medicare', expectDescription: 'Suggests/auto-corrects to Medicare', check: (r) => ({ ok: r.correction?.correctedQuery === 'Medicare' || /medicare/i.test(firstTitle(r)), actual: r.correction ? `-> ${r.correction.correctedQuery} (${firstTitle(r)})` : firstTitle(r) }) },
  { id: 18, query: 'enviroment', category: 'Typo', offline: 'typo Environment', expectDescription: 'Suggests/auto-corrects to Environment', check: (r) => ({ ok: r.correction?.correctedQuery === 'Environment' || /environment/i.test(firstTitle(r)), actual: r.correction ? `-> ${r.correction.correctedQuery} (${firstTitle(r)})` : firstTitle(r) }) },
  { id: 19, query: 'infrastucture', category: 'Typo', offline: 'typo Infrastructure', expectDescription: 'Suggests/auto-corrects to Infrastructure', check: (r) => ({ ok: r.correction?.correctedQuery === 'Infrastructure' || /infrastructure/i.test(firstTitle(r)), actual: r.correction ? `-> ${r.correction.correctedQuery} (${firstTitle(r)})` : firstTitle(r) }) },
  { id: 20, query: 'pfiezer', category: 'Typo', offline: 'typo Pfizer', top: { archetype: 'corporate-family', key: 'org:2c30ac312e8ac402' }, expectDescription: 'Suggests/auto-corrects to Pfizer', check: (r) => ({ ok: r.correction?.correctedQuery === 'Pfizer' || /pfizer/i.test(firstTitle(r)), actual: r.correction ? `-> ${r.correction.correctedQuery} (${firstTitle(r)})` : firstTitle(r) }) },
  { id: 21, query: 'bidget', category: 'Typo', offline: 'typo Budget', expectDescription: 'Suggests/auto-corrects to Budget', check: (r) => ({ ok: r.correction?.correctedQuery === 'Budget' || /budget/i.test(firstTitle(r)), actual: r.correction ? `-> ${r.correction.correctedQuery} (${firstTitle(r)})` : firstTitle(r) }) },
  { id: 22, query: 'infrastructure bill', category: 'Nickname', offline: 'alias bill-diff/117-hr-3684', top: { archetype: 'bill-diff', key: '117-hr-3684' }, expectDescription: 'Infrastructure Investment and Jobs Act (never Coast Guard audit)', check: (r) => ({ ok: /infrastructure investment/i.test(firstTitle(r)), actual: firstTitle(r) }) },
  { id: 23, query: 'boeing contracts', category: 'Entity + intent', // The awards extract covers one agency, so offering no dashboard is right too; the word "contracts" must be split off either way.
    offline: ['intent boeing + awards-and-leases', 'intent boeing + no dashboard'], top: { archetype: 'corporate-family' }, expectDescription: 'Boeing; a "contracts" link, if there is one, opens a dashboard', check: (r) => ({ ok: /boeing/i.test(firstTitle(r)) && (!r.intentNote || /dashboard\//.test(JSON.stringify(r.intentNote))), actual: `${firstTitle(r)}${r.intentNote ? ' [+intent link]' : ''}` }) },
  { id: 24, query: 'roe v wade', category: 'Case nickname', offline: 'alias court-case/Roe v. Wade', top: { archetype: 'court-case', key: '1972-048' }, expectDescription: 'Roe v. Wade Supreme Court record (never PAC #1 or missingCaseNote)', check: (r) => ({ ok: /roe\b.*\bwade/i.test(firstTitle(r)) && !r.missingCaseNote && r.matches[0]?.archetype !== 'pac-committee', actual: r.missingCaseNote ? '(missingCaseNote)' : firstTitle(r) }) },
  { id: 25, query: 'loper bright', category: 'Case nickname', offline: 'alias court-case/Loper Bright Enterprises v. Raimondo', top: { archetype: 'court-case', key: '2023-015' }, expectDescription: 'Loper Bright Enterprises v. Raimondo', check: (r) => ({ ok: /loper bright/i.test(firstTitle(r)), actual: firstTitle(r) }) },
  { id: 26, query: 'aoc', category: 'Person alias', offline: ['alias member-of-congress/Alexandria Ocasio-Cortez', 'alias member-of-congress/O000172'], top: { archetype: 'member-of-congress' }, expectDescription: 'Alexandria Ocasio-Cortez #1, Architect of the Capitol #2', check: (r) => {
    const t1 = r.matches[0]?.title ?? '';
    const t2 = r.matches[1]?.title ?? '';
    return { ok: /ocasio-cortez/i.test(t1) && /architect of the capitol/i.test(t2), actual: `${t1} | ${t2}` };
  }},
  { id: 27, query: 'obamacare', category: 'Law nickname', offline: 'alias bill-diff/111-hr-3590', top: { archetype: 'bill-diff', key: '111-hr-3590' }, expectDescription: 'Affordable Care Act above any PAC', check: (r) => ({ ok: /affordable care act/i.test(firstTitle(r)) && r.matches[0]?.archetype !== 'pac-committee', actual: firstTitle(r) }) },
  { id: 28, query: 'aca', category: 'Law acronym', offline: 'alias bill-diff/111-hr-3590', top: { archetype: 'bill-diff', key: '111-hr-3590' }, expectDescription: 'Affordable Care Act', check: (r) => ({ ok: /affordable care act/i.test(firstTitle(r)), actual: firstTitle(r) }) },
  { id: 29, query: 'climate change', category: 'Policy topic', offline: 'alias topic/environmental-protection', expectDescription: 'Environmental Protection CRS topic', check: (_r, topics) => ({ ok: topics.some((t) => /environment/i.test(t)), actual: topics[0] ?? '(no topic)' }) },
  { id: 30, query: 'drug prices', category: 'Policy topic', offline: 'alias topic/health + dashboard/medicare-medicaid-drugs', expectDescription: 'Health CRS topic or Medicare dashboard', check: (_r, topics, dash) => ({ ok: topics.some((t) => /\bhealth\b/i.test(t)) || dash.some((d) => /medicare/i.test(d)), actual: topics[0] ?? dash[0] ?? '(none)' }) },
  { id: 31, query: 'clean water act', category: 'Popular act', offline: 'words clean water act', top: { archetype: 'popular-act', key: 'Clean Water Act' }, expectDescription: 'Clean Water Act', check: (r) => ({ ok: /clean water act/i.test(firstTitle(r)), actual: firstTitle(r) }) },
  { id: 32, query: 'epa', category: 'Agency acronym', offline: 'words epa', top: { archetype: 'federal-agency', key: 'urn:ref:federal-register-agency:145' }, expectDescription: 'Environmental Protection Agency', check: (r) => ({ ok: /environmental protection agency/i.test(firstTitle(r)), actual: firstTitle(r) }) },
  { id: 33, query: 'fda', category: 'Agency acronym', offline: 'words fda', top: { archetype: 'federal-agency', key: 'urn:ref:federal-register-agency:199' }, expectDescription: 'Food and Drug Administration', check: (r) => ({ ok: /food and drug administration/i.test(firstTitle(r)), actual: firstTitle(r) }) },
  { id: 34, query: 'fec', category: 'Agency acronym', offline: 'words fec', top: { archetype: 'federal-agency', key: 'urn:ref:federal-register-agency:165' }, expectDescription: 'Federal Election Commission', check: (r) => ({ ok: /federal election commission/i.test(firstTitle(r)), actual: firstTitle(r) }) },
  { id: 35, query: 'gao', category: 'Agency acronym', offline: 'words gao', top: { archetype: 'federal-agency', key: 'urn:ref:federal-register-agency:213' }, expectDescription: 'Government Accountability Office', check: (r) => ({ ok: /government accountability office/i.test(firstTitle(r)), actual: firstTitle(r) }) },
  { id: 36, query: 'sec', category: 'Agency acronym', offline: 'words sec', top: { archetype: 'federal-agency', key: 'urn:ref:federal-register-agency:466' }, expectDescription: 'Securities and Exchange Commission', check: (r) => ({ ok: /securities and exchange commission/i.test(firstTitle(r)), actual: firstTitle(r) }) },
  { id: 37, query: 'john roberts', category: 'Disambiguation', offline: 'words john roberts', top: { archetype: 'federal-judge' }, expectDescription: 'Duplicate names carry distinct subtitles', check: (r) => {
    const same = r.matches.filter((m) => m.title.toLowerCase() === 'john roberts');
    const subs = new Set(same.map((m) => m.subtitle));
    return { ok: /^john (?:g\.? )?roberts/i.test(firstTitle(r)) && same.length > 0 && subs.size === same.length, actual: `${firstTitle(r)} (${same.length} same-name, ${subs.size} distinct subtitles)` };
  }},
  { id: 38, query: 'charles grassley', category: 'Legislator', offline: 'words charles grassley', top: { archetype: 'member-of-congress' }, expectDescription: 'Charles/Chuck Grassley', check: (r) => ({ ok: /grassley/i.test(firstTitle(r)), actual: firstTitle(r) }) },
  { id: 39, query: 'nancy pelosi', category: 'Legislator', offline: 'words nancy pelosi', top: { archetype: 'member-of-congress' }, expectDescription: 'Nancy Pelosi', check: (r) => ({ ok: /pelosi/i.test(firstTitle(r)), actual: firstTitle(r) }) },
  { id: 40, query: 'mike johnson', category: 'Legislator', offline: 'words mike johnson', top: { archetype: 'member-of-congress' }, expectDescription: 'Mike Johnson (disambiguated)', check: (r) => ({ ok: /^mike johnson$/i.test(firstTitle(r)), actual: firstTitle(r) }) },
  { id: 41, query: 'lobbying disclosures', category: 'Dashboard intent', offline: 'alias dashboard/lobbying-and-outside-spending', expectDescription: 'Lobbying filings and FEC outside spending dashboard', check: (_r, _t, d) => ({ ok: d.some((x) => /lobbying/i.test(x)), actual: d[0] ?? '(none)' }) },
  { id: 42, query: 'federal budget', category: 'Dashboard intent', offline: 'alias topic/economics-and-public-finance + dashboard/federal-budget', expectDescription: 'Federal budget, debt, and CBO history dashboard', check: (_r, _t, d) => ({ ok: d.some((x) => /budget/i.test(x)), actual: d[0] ?? '(none)' }) },
  { id: 43, query: '20001', category: 'Unsupported (ZIP)', offline: 'guidance zip', expectDescription: 'ZIP guidance message', check: (r) => ({ ok: Boolean(r.guidanceMessage && /ZIP codes/i.test(r.guidanceMessage)), actual: r.guidanceMessage ? '(ZIP guidance)' : firstTitle(r) }) },
  { id: 44, query: 'nope-zz', category: 'Zero results', offline: 'words nope-zz', expectDescription: 'Zero results with suggested examples', check: (r) => ({ ok: r.matches.length === 0 && Boolean(r.suggestedExamples?.length), actual: r.matches.length === 0 ? `(0 matches, ${r.suggestedExamples?.length ?? 0} examples)` : firstTitle(r) }) },
  { id: 45, query: '   ', category: 'Empty query', offline: 'empty', expectDescription: 'Empty query, zero matches', check: (r) => ({ ok: r.matches.length === 0, actual: '(empty query)' }) },
  { id: 46, query: 'Unknown', category: 'Placeholder key', offline: 'guidance placeholder', expectDescription: 'Placeholder blocked with guidance', check: (r) => ({ ok: r.matches.length === 0 && Boolean(r.guidanceMessage), actual: r.guidanceMessage ? '(placeholder guidance)' : firstTitle(r) }) },
  { id: 47, query: 'johnson and johnson', category: 'L2 &/and', offline: 'words johnson and johnson', top: { archetype: 'corporate-family' }, expectDescription: 'Johnson & Johnson company match', check: (r) => ({ ok: r.matches.some((m) => m.archetype === 'corporate-family' && /johnson\s*(&|and)\s*johnson/i.test(m.title)), actual: firstTitle(r) }) },
  { id: 48, query: 'hipaa', category: 'L3 Law acronym', offline: 'words hipaa', top: { archetype: 'popular-act' }, expectDescription: 'Health Insurance Portability and Accountability Act', check: (r) => ({ ok: r.matches.length > 0 && /health insurance portability/i.test(firstTitle(r)), actual: firstTitle(r) }) },
  { id: 49, query: 'ferpa', category: 'L3 Law acronym', offline: 'words ferpa', top: { archetype: 'popular-act' }, expectDescription: 'Family Educational Rights and Privacy Act', check: (r) => ({ ok: r.matches.length > 0 && /family educational rights/i.test(firstTitle(r)), actual: firstTitle(r) }) },
  { id: 50, query: 'foia', category: 'L3 Law acronym', offline: 'words foia', top: { archetype: 'popular-act' }, expectDescription: 'Freedom of Information Act / FOIA statute', check: (r) => ({ ok: r.matches.length > 0 && /foia|freedom of information/i.test(firstTitle(r)), actual: firstTitle(r) }) },
  { id: 51, query: 'nepa', category: 'L3 Law acronym', offline: 'words nepa', top: { archetype: 'popular-act' }, expectDescription: 'National Environmental Policy Act', check: (r) => ({ ok: r.matches.length > 0 && /national environmental policy/i.test(firstTitle(r)), actual: firstTitle(r) }) },
  { id: 52, query: 'erisa', category: 'L3 Law acronym', offline: 'words erisa', top: { archetype: 'popular-act' }, expectDescription: 'ERISA / Employee Retirement Income Security Act', check: (r) => ({ ok: r.matches.length > 0 && /erisa|employee retirement income/i.test(firstTitle(r)), actual: firstTitle(r) }) },
  { id: 53, query: 'fisa', category: 'L3 Law acronym', offline: 'alias popular-act/Foreign Intelligence Surveillance Act of 1978', top: { archetype: 'popular-act' }, expectDescription: 'FISA statute', check: (r) => ({ ok: r.matches.length > 0 && /fisa|foreign intelligence surveillance/i.test(firstTitle(r)), actual: firstTitle(r) }) },
  { id: 54, query: 'rico', category: 'L3 Law acronym', offline: 'words rico', top: { archetype: 'popular-act' }, expectDescription: 'RICO / Racketeer Influenced and Corrupt Organizations Act', check: (r) => ({ ok: r.matches.length > 0 && /rico|racketeer influenced/i.test(firstTitle(r)), actual: firstTitle(r) }) },
  { id: 55, query: 'cobra', category: 'L3 Law acronym', offline: 'words cobra', top: { archetype: 'popular-act' }, expectDescription: 'COBRA / Consolidated Omnibus Budget Reconciliation Act', check: (r) => ({ ok: r.matches.length > 0 && /cobra|consolidated omnibus budget/i.test(firstTitle(r)), actual: firstTitle(r) }) },
  { id: 56, query: 'tarp', category: 'L3 Law acronym', offline: 'alias popular-act/Emergency Economic Stabilization Act of 2008', top: { archetype: 'popular-act' }, expectDescription: 'Emergency Economic Stabilization Act of 2008 / TARP', check: (r) => ({ ok: r.matches.length > 0 && /emergency economic stabilization|troubled asset relief/i.test(firstTitle(r)), actual: firstTitle(r) }) },
  { id: 57, query: 'agricluture', category: 'L4 Typo swap', offline: 'typo Agriculture', expectDescription: 'Suggests/auto-corrects to Agriculture', check: (r) => ({ ok: r.correction?.correctedQuery === 'Agriculture' || /agriculture/i.test(firstTitle(r)), actual: r.correction ? `-> ${r.correction.correctedQuery} (${firstTitle(r)})` : firstTitle(r) }) },
  { id: 58, query: 'enviornment', category: 'L4 Typo swap', offline: 'typo Environment', expectDescription: 'Suggests/auto-corrects to Environment', check: (r) => ({ ok: r.correction?.correctedQuery === 'Environment' || /environment/i.test(firstTitle(r)), actual: r.correction ? `-> ${r.correction.correctedQuery} (${firstTitle(r)})` : firstTitle(r) }) },
  { id: 59, query: 'heatlh', category: 'L4 Typo swap', offline: 'typo Health', expectDescription: 'Suggests/auto-corrects to Health', check: (r) => ({ ok: r.correction?.correctedQuery === 'Health' || /^health\b/i.test(firstTitle(r)), actual: r.correction ? `-> ${r.correction.correctedQuery} (${firstTitle(r)})` : firstTitle(r) }) },
  { id: 60, query: 'goverment', category: 'L4 Typo swap', offline: 'typo Government', expectDescription: 'Suggests/auto-corrects to Government', check: (r) => ({ ok: r.correction?.correctedQuery === 'Government' || /government/i.test(firstTitle(r)), actual: r.correction ? `-> ${r.correction.correctedQuery} (${firstTitle(r)})` : firstTitle(r) }) },
  { id: 61, query: 'pentagom', category: 'L4 Typo swap', offline: 'typo Pentagon', top: { archetype: 'federal-agency', key: 'urn:ref:federal-register-agency:103' }, expectDescription: 'Suggests/auto-corrects to Pentagon', check: (r) => ({ ok: r.correction?.correctedQuery === 'Pentagon' || /pentagon|defense/i.test(firstTitle(r)), actual: r.correction ? `-> ${r.correction.correctedQuery} (${firstTitle(r)})` : firstTitle(r) }) },
  { id: 62, query: 'raytheon', category: 'L5 Duplicate corps', offline: 'words raytheon', top: { archetype: 'corporate-family' }, expectDescription: 'Returns Raytheon Company registrations for UI grouping', check: (r) => {
    const corps = r.matches.filter((m) => m.archetype === 'corporate-family' && /raytheon company/i.test(m.title));
    return { ok: corps.length >= 2, actual: `${firstTitle(r)} (${corps.length} Raytheon Company registrations)` };
  }},
  { id: 63, query: 'clarence thomas', category: 'L6 Clean duplicate', offline: 'words clarence thomas', top: { archetype: 'federal-judge' }, expectDescription: 'No internal dataset name in subtitle; confirmed judge #1', check: (r) => {
    const hasLeak = r.matches.some((m) => /spicyentities|spicygov|refspec|congressional-tech|unverified identity/i.test(m.subtitle));
    const confirmedFirst = r.matches[0]?.archetype === 'federal-judge' && !/not confirmed as the same person/i.test(r.matches[0].subtitle);
    const secondOk = r.matches.length < 2 || r.matches[1].title.toLowerCase() !== 'clarence thomas' || /not confirmed as the same person/i.test(r.matches[1].subtitle);
    return { ok: r.matches.length > 0 && !hasLeak && confirmedFirst && secondOk, actual: `${firstTitle(r)} | ${r.matches[1]?.subtitle ?? '(single match)'}` };
  }},
  { id: 64, query: 'nra', category: 'M4 Org initials', offline: 'words nra', top: { archetype: 'corporate-family' }, expectDescription: 'National Rifle Association first; <=2 computed-initials laws', check: (r) => {
    const first = firstTitle(r);
    const lawCount = r.matches.filter((m) => m.archetype === 'popular-act').length;
    return { ok: /national rifle association/i.test(first) && lawCount <= 2, actual: `${first} (${lawCount} law hits)` };
  }},
  { id: 65, query: 'ama', category: 'M4 Org initials', offline: 'words ama', expectDescription: 'American Medical Association present; <=2 computed-initials laws', check: (r) => {
    const hasAma = r.matches.some((m) => /american medical association/i.test(m.title));
    const lawCount = r.matches.filter((m) => m.archetype === 'popular-act').length;
    return { ok: hasAma && lawCount <= 2, actual: `${firstTitle(r)} (${lawCount} law hits)` };
  }},
  { id: 66, query: 'pentagon', category: 'M5 Agency alias', offline: 'alias federal-agency/Defense Department', top: { archetype: 'federal-agency', key: 'urn:ref:federal-register-agency:103' }, expectDescription: 'Defense Department #1', check: (r) => ({ ok: /defense department/i.test(firstTitle(r)), actual: firstTitle(r) }) },
  { id: 67, query: 'pentagom', category: 'M5 Typo+alias', offline: 'typo Pentagon', top: { archetype: 'federal-agency', key: 'urn:ref:federal-register-agency:103' }, expectDescription: 'Defense Department (via Pentagon alias)', check: (r) => ({ ok: /defense department/i.test(firstTitle(r)), actual: r.correction ? `-> ${r.correction.correctedQuery} (${firstTitle(r)})` : firstTitle(r) }) },
  { id: 68, query: 'doj', category: 'M5 Agency alias', offline: 'alias federal-agency/Justice Department', top: { archetype: 'federal-agency', key: 'urn:ref:federal-register-agency:268' }, expectDescription: 'Justice Department #1', check: (r) => ({ ok: /justice department/i.test(firstTitle(r)), actual: firstTitle(r) }) },
  { id: 69, query: 'dod', category: 'M5 Agency alias', offline: 'alias federal-agency/Defense Department', top: { archetype: 'federal-agency', key: 'urn:ref:federal-register-agency:103' }, expectDescription: 'Defense Department #1', check: (r) => ({ ok: /defense department/i.test(firstTitle(r)), actual: firstTitle(r) }) },
  { id: 70, query: 'dhs', category: 'M5 Agency alias', offline: 'alias federal-agency/Homeland Security Department', top: { archetype: 'federal-agency', key: 'urn:ref:federal-register-agency:227' }, expectDescription: 'Homeland Security Department #1', check: (r) => ({ ok: /homeland security department/i.test(firstTitle(r)), actual: firstTitle(r) }) },
  { id: 71, query: 'state department', category: 'M5 Agency alias', offline: 'alias federal-agency/State Department', top: { archetype: 'federal-agency', key: 'urn:ref:federal-register-agency:476' }, expectDescription: 'State Department #1', check: (r) => ({ ok: /state department/i.test(firstTitle(r)), actual: firstTitle(r) }) },
  { id: 72, query: 'justice department', category: 'M5 Agency alias', offline: 'alias federal-agency/Justice Department', top: { archetype: 'federal-agency', key: 'urn:ref:federal-register-agency:268' }, expectDescription: 'Justice Department #1', check: (r) => ({ ok: /justice department/i.test(firstTitle(r)), actual: firstTitle(r) }) },
  { id: 73, query: 'treasury', category: 'M5 Agency alias', offline: 'alias federal-agency/Treasury Department', top: { archetype: 'federal-agency', key: 'urn:ref:federal-register-agency:497' }, expectDescription: 'Treasury Department #1', check: (r) => ({ ok: /treasury department/i.test(firstTitle(r)), actual: firstTitle(r) }) },
  { id: 74, query: 'the fed', category: 'M5 Agency alias', offline: 'alias federal-agency/Federal Reserve System', top: { archetype: 'federal-agency', key: 'urn:ref:federal-register-agency:188' }, expectDescription: 'Federal Reserve System #1', check: (r) => ({ ok: /federal reserve system/i.test(firstTitle(r)), actual: firstTitle(r) }) },
  { id: 75, query: 'white house', category: 'M5 Agency alias', offline: 'alias federal-agency/Executive Office of the President', top: { archetype: 'federal-agency', key: 'urn:ref:federal-register-agency:538' }, expectDescription: 'Executive Office of the President #1', check: (r) => ({ ok: /executive office of the president/i.test(firstTitle(r)), actual: firstTitle(r) }) },
  { id: 76, query: 'secret service', category: 'M5 Agency alias', offline: 'alias federal-agency/Secret Service', top: { archetype: 'federal-agency', key: 'urn:ref:federal-register-agency:465' }, expectDescription: 'Secret Service #1', check: (r) => ({ ok: /secret service/i.test(firstTitle(r)), actual: firstTitle(r) }) },
  { id: 77, query: 'border patrol', category: 'M5 Agency alias', offline: 'alias federal-agency/U.S. Customs and Border Protection', top: { archetype: 'federal-agency', key: 'urn:ref:federal-register-agency:501' }, expectDescription: 'U.S. Customs and Border Protection #1', check: (r) => ({ ok: /customs and border protection/i.test(firstTitle(r)), actual: firstTitle(r) }) },
  { id: 78, query: 'raytheon', category: 'M7 Clean subtitles', offline: 'words raytheon', top: { archetype: 'corporate-family' }, expectDescription: 'No internal ID org:... in any subtitle', check: (r) => {
    const leaked = r.matches.some((m) => /ID\s+org:/i.test(m.subtitle));
    return { ok: r.matches.length > 0 && !leaked, actual: leaked ? 'LEAKED ID org:' : `${r.matches.length} hits, clean subtitles` };
  }},
  { id: 79, query: 'supreme court', category: 'P5 Court ranking', offline: 'words supreme court', top: { archetype: 'court', key: 'org:6c6ab6a741ef4ab8' }, expectDescription: 'Supreme Court of the United States #1 (court)', check: (r) => {
    const first = r.matches[0];
    const ok = Boolean(first && first.archetype === 'court' && /supreme court of the united states/i.test(first.title));
    return { ok, actual: first ? `${first.title} [${first.archetype}]` : '(no matches)' };
  }},
  { id: 80, query: 'georgetown university', category: 'P5 Institution + SAM grouping', offline: 'words georgetown university', top: { archetype: 'hospital-research', key: 'org:d96dad9ec8acc521' }, expectDescription: 'Georgetown University (hospital-research) #1 with SAM.gov registrations grouped', check: (r) => {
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

/** The dashboard an intent word such as "contracts" leads to, if the site has one. */
function intentDashboard(intent: { insightId?: string; destination?: { insightId: string } }): string {
  return intent.destination?.insightId ?? intent.insightId ?? 'no dashboard';
}

/**
 * How a query is understood before any data is read, as one short text: a structured
 * identifier, an alias and what it points to, a corrected typo, a name with an intent, a
 * query that only gets guidance, or plain words.
 */
export function interpretQuery(query: string): string {
  const parsed = parseStructuredQuery(query);
  if (parsed.kind === 'empty') return 'empty';
  if (buildUnsupportedQueryMessage(parsed)) return `guidance ${parsed.kind}`;
  const target = lookupSearchAlias(query)?.targets[0];
  if (target) {
    const places = [
      target.archetype && `${target.archetype}/${target.entityKey ?? target.preferredTitle}`,
      target.topicId && `topic/${target.topicId}`,
      target.insightId && `dashboard/${target.insightId}`,
    ];
    return `alias ${places.filter(Boolean).join(' + ')}`;
  }
  const intent = stripIntentModifier(query);
  if (intent) return `intent ${intent.strippedQuery} + ${intentDashboard(intent)}`;
  if (parsed.kind !== 'general') return `${parsed.kind} ${parsed.canonical}`;
  const typo = suggestTypoCorrection(query, false);
  return typo ? `typo ${typo.corrected}` : `words ${parsed.normalized}`;
}

/** Queries that are not understood as stated. */
export function findOfflineProblems(cases: Array<Pick<SearchBenchmarkCase, 'id' | 'query' | 'offline'>> = CASES): string[] {
  return cases.flatMap((c) => {
    const actual = interpretQuery(c.query);
    const accepted = [c.offline].flat();
    return accepted.includes(actual) ? [] : [`#${c.id} "${c.query}" is understood as "${actual}"; expected "${accepted.join('" or "')}"`];
  });
}

/** What is wrong with one search answer. */
export function findAnswerProblem(
  c: SearchBenchmarkCase,
  res: MultiCatalogSearchResponse,
  topics: string[],
  dashboards: string[]
): string | null {
  const first = res.matches[0];
  const got = first ? `${first.title} [${first.archetype}/${first.key}]` : '(no match)';
  if (c.top && (first?.archetype !== c.top.archetype || (c.top.key && first.key !== c.top.key))) {
    return `first result must be ${c.top.archetype}${c.top.key ? `/${c.top.key}` : ''}, got ${got}`;
  }
  const outcome = c.check(res, topics, dashboards);
  return outcome.ok ? null : `expected ${c.expectDescription}, got ${outcome.actual} (first: ${got})`;
}

async function runLiveBenchmark(baseUrl: string): Promise<string[]> {
  const index = await httpGetJson<CrsTopicsIndexPayload>(`${baseUrl}/api/topics`, 60_000);
  if (index.status !== 200 || !index.body?.topics?.length) {
    return [`/api/topics returned HTTP ${index.status} without topics, so topic matches cannot be checked`];
  }
  const topicList = index.body.topics.map((t) => ({ id: t.slug, name: t.name, subtitle: t.definition ?? '', keywords: t.keywords }));
  const problems: string[] = [];
  for (const c of CASES) {
    const { status, body } = await httpGetJson<MultiCatalogSearchResponse>(`${baseUrl}/api/search?q=${encodeURIComponent(c.query)}`, 45_000);
    const { topics, dashboards } = getLocalTopicsAndDashboards(c.query, topicList);
    const problem =
      status === 200 && Array.isArray(body?.matches) ? findAnswerProblem(c, body, topics, dashboards) : `HTTP ${status}`;
    console.log(`  [${problem ? 'FAIL' : 'PASS'}] #${String(c.id).padStart(2, '0')} "${c.query}"${problem ? `: ${problem}` : ` -> ${body?.matches[0]?.title ?? '(no match)'}`}`);
    if (problem) problems.push(`#${c.id} "${c.query}": ${problem}`);
  }
  return problems;
}

async function runSearchGateCli(): Promise<void> {
  const problems = findOfflineProblems();
  console.log(`Query understanding: ${CASES.length - problems.length} of ${CASES.length} as expected.`);
  if (!process.argv.includes('--offline')) {
    const explicitBaseUrl = process.env.SEARCH_BASE_URL?.trim().replace(/\/$/, '');
    if (explicitBaseUrl && !isHealthReady(await httpGet(`${explicitBaseUrl}/api/health`))) {
      throw new Error(`The server at ${explicitBaseUrl} is not ready`);
    }
    const target = explicitBaseUrl
      ? { baseUrl: explicitBaseUrl, description: explicitBaseUrl, close: async () => undefined }
      : await startProductionDistTarget();
    console.log(`Running check:search against ${target.description}...`);
    try {
      problems.push(...(await runLiveBenchmark(target.baseUrl)));
    } finally {
      await target.close();
    }
  }
  if (problems.length > 0) {
    console.error(`\nSearch gate FAILED: ${problems.length} problem(s):`);
    for (const p of problems) console.error(`  - ${p}`);
    process.exit(1);
  }
  console.log(`Search gate PASSED (${process.argv.includes('--offline') ? 'query understanding only; no result was checked' : 'query understanding and live results'}).`);
}

const isDirectRun =
  process.argv[1] !== undefined && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isDirectRun) {
  void runSearchGateCli().catch((err) => {
    console.error('check:search crashed:', err);
    process.exit(1);
  });
}
