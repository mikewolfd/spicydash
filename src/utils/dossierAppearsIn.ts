import { getDashboardCatalogEntry } from '../data/dashboardCatalog.ts';
import type { LiveArchetypeDossier } from '../types/entities.ts';

export interface AppearsInItem {
  slug: string;
  title: string;
  count: number;
  countLabel: string;
  href: string;
  tab?: string;
}

export interface ProfilePolicyTopicLink {
  name: string;
  slug: string;
  href: string;
}

const SOURCE_TABLE_TO_DASHBOARD: Array<{
  pattern: RegExp;
  slug: string;
  tab?: string;
}> = [
  { pattern: /^congress_bills$/i, slug: 'bill-version-changes', tab: 'bills' },
  { pattern: /bill_version|bill_diff/i, slug: 'bill-version-changes' },
  { pattern: /^oira_reviews$/i, slug: 'federal-rulemaking', tab: 'reviews' },
  { pattern: /^oira_meetings$/i, slug: 'federal-rulemaking', tab: 'meetings' },
  { pattern: /^gao_/i, slug: 'gao-recommendations' },
  { pattern: /^executive_orders?$/i, slug: 'executive-orders-and-statements' },
  { pattern: /^fcc_filings$/i, slug: 'fcc-filings' },
  { pattern: /^sec_filings$/i, slug: 'sec-corporate-reports', tab: 'sec' },
  { pattern: /^sec_reported_facts$/i, slug: 'sec-corporate-reports', tab: 'facts' },
  { pattern: /bankruptcy/i, slug: 'bankruptcy-filings' },
  { pattern: /^fec_committees$/i, slug: 'campaign-committees-and-groups', tab: 'committees' },
  { pattern: /^irs527_/i, slug: 'campaign-committees-and-groups', tab: 'orgs' },
  { pattern: /^fec_outside_spending/i, slug: 'lobbying-and-outside-spending', tab: 'spenders' },
  { pattern: /^fec_legal_matters$/i, slug: 'lobbying-and-outside-spending', tab: 'fec' },
  { pattern: /^lobbying_conviction/i, slug: 'lobbying-and-outside-spending', tab: 'ld203' },
  { pattern: /^lobbying_issue/i, slug: 'lobbying-and-outside-spending', tab: 'issues' },
  { pattern: /^fara_/i, slug: 'foreign-agent-registrations' },
  { pattern: /^hearing_transcripts?$/i, slug: 'hearings-and-witnesses', tab: 'hearings' },
  { pattern: /^senate_disclosure/i, slug: 'official-financial-disclosures', tab: 'senate' },
  { pattern: /^house_disclosure/i, slug: 'official-financial-disclosures', tab: 'house' },
  { pattern: /^executive_disclosure/i, slug: 'official-financial-disclosures', tab: 'executive' },
  { pattern: /disclosure_reimbursement/i, slug: 'official-financial-disclosures', tab: 'reimbursements' },
  { pattern: /disclosure_gift/i, slug: 'official-financial-disclosures', tab: 'gifts' },
  { pattern: /^court_dockets$/i, slug: 'agency-court-challenges' },
  { pattern: /^scdb_/i, slug: 'supreme-court-cases' },
  { pattern: /^hospital_cost_reports$/i, slug: 'medicare-medicaid-drugs', tab: 'hospitals' },
  { pattern: /^cms_part_d/i, slug: 'medicare-medicaid-drugs', tab: 'partd' },
  { pattern: /^cms_medicaid/i, slug: 'medicare-medicaid-drugs', tab: 'medicaid' },
  { pattern: /^cms_part_b/i, slug: 'medicare-medicaid-drugs', tab: 'partb' },
  { pattern: /open_payments|provider_utilization/i, slug: 'clinician-industry-payments' },
  { pattern: /^gsa_leases|usaspending/i, slug: 'awards-and-leases' },
  { pattern: /scorecard/i, slug: 'scorecards-and-votes' },
  { pattern: /agency_events|agency_lineage/i, slug: 'agency-history' },
  { pattern: /lifecycle_events/i, slug: 'identifier-verification' },
  { pattern: /popular_acts|us_code|table3/i, slug: 'popular-acts-and-us-code' },
  { pattern: /atlas_concept|refspec\.atlas/i, slug: 'policy-topic-vocabularies' },
];

const ARCHETYPE_PRIMARY_DASHBOARD: Record<string, { slug: string; tab?: string }> = {
  'member-of-congress': { slug: 'scorecards-and-votes' },
  'federal-judge': { slug: 'agency-court-challenges' },
  'executive-official': { slug: 'official-financial-disclosures', tab: 'executive' },
  'lobbyist-witness': { slug: 'hearings-and-witnesses', tab: 'witnesses' },
  'corporate-insider': { slug: 'company-ownership-and-boards', tab: 'interlocks' },
  'healthcare-provider': { slug: 'clinician-industry-payments' },
  'corporate-family': { slug: 'company-ownership-and-boards' },
  'nonprofit-527': { slug: 'campaign-committees-and-groups', tab: 'orgs' },
  'pac-committee': { slug: 'campaign-committees-and-groups', tab: 'committees' },
  'hospital-research': { slug: 'medicare-medicaid-drugs', tab: 'hospitals' },
  'federal-agency': { slug: 'federal-rulemaking' },
  'foreign-principal': { slug: 'foreign-agent-registrations' },
  'congressional-committee': { slug: 'hearings-and-witnesses' },
  'popular-act': { slug: 'popular-acts-and-us-code' },
  'usc-section': { slug: 'popular-acts-and-us-code' },
  'bill-diff': { slug: 'bill-version-changes' },
  'federal-rule': { slug: 'federal-rulemaking' },
  'executive-order': { slug: 'executive-orders-and-statements' },
  'court-case': { slug: 'supreme-court-cases' },
  court: { slug: 'agency-court-challenges' },
  'hearing-video': { slug: 'hearings-and-witnesses' },
  'atlas-concept': { slug: 'policy-topic-vocabularies' },
  'place-district': { slug: 'awards-and-leases' },
};

const OFFICIAL_CRS_TOPICS: Array<{ name: string; slug: string; keywords: string[] }> = [
  { name: 'Agriculture and Food', slug: 'agriculture-and-food', keywords: ['agriculture', 'farm', 'food', 'usda', 'crop', 'nutrition'] },
  { name: 'Animals', slug: 'animals', keywords: ['wildlife', 'livestock', 'endangered species', 'animal'] },
  { name: 'Armed Forces and National Security', slug: 'armed-forces-and-national-security', keywords: ['defense', 'military', 'pentagon', 'veterans', 'armed forces', 'national security', 'army', 'navy', 'air force'] },
  { name: 'Arts, Culture, Religion', slug: 'arts-culture-religion', keywords: ['smithsonian', 'humanities', 'endowment for the arts', 'cultural'] },
  { name: 'Civil Rights and Liberties, Minority Issues', slug: 'civil-rights-and-liberties-minority-issues', keywords: ['civil rights', 'voting rights', 'discrimination', 'privacy act'] },
  { name: 'Commerce', slug: 'commerce', keywords: ['commerce', 'antitrust', 'ftc', 'small business', 'retail', 'consumer protection'] },
  { name: 'Congress', slug: 'congress', keywords: ['congressional committee', 'senate', 'house of representatives', 'capitol'] },
  { name: 'Crime and Law Enforcement', slug: 'crime-and-law-enforcement', keywords: ['crime', 'law enforcement', 'fbi', 'doj', 'justice', 'prison', 'sentencing'] },
  { name: 'Economics and Public Finance', slug: 'economics-and-public-finance', keywords: ['budget', 'appropriations', 'public debt', 'treasury', 'fiscal', 'deficit', 'cbo'] },
  { name: 'Education', slug: 'education', keywords: ['university', 'college', 'education', 'school', 'student loan', 'higher ed'] },
  { name: 'Emergency Management', slug: 'emergency-management', keywords: ['fema', 'disaster', 'emergency management', 'hurricane', 'wildfire'] },
  { name: 'Energy', slug: 'energy', keywords: ['energy', 'ferc', 'nuclear', 'oil', 'gas', 'solar', 'wind', 'electricity', 'power grid'] },
  { name: 'Environmental Protection', slug: 'environmental-protection', keywords: ['environment', 'epa', 'clean water', 'clean air', 'climate', 'emissions', 'superfund', 'pollution'] },
  { name: 'Families', slug: 'families', keywords: ['child care', 'family leave', 'adoption', 'foster care'] },
  { name: 'Finance and Financial Sector', slug: 'finance-and-financial-sector', keywords: ['bank', 'securities', 'sec', 'fdic', 'federal reserve', 'credit', 'mortgage', 'financial'] },
  { name: 'Foreign Trade and International Finance', slug: 'foreign-trade-and-international-finance', keywords: ['tariff', 'trade', 'import', 'export', 'customs', 'wto'] },
  { name: 'Government Operations and Politics', slug: 'government-operations-and-politics', keywords: ['election', 'fec', 'campaign', 'lobbying', 'gsa', 'federal employee', 'postal', 'ethics'] },
  { name: 'Health', slug: 'health', keywords: ['health', 'hospital', 'medicare', 'medicaid', 'fda', 'cms', 'drug', 'pharma', 'medical', 'vaccine', 'clinic'] },
  { name: 'Housing and Community Development', slug: 'housing-and-community-development', keywords: ['housing', 'hud', 'mortgage', 'rental', 'community development'] },
  { name: 'Immigration', slug: 'immigration', keywords: ['immigration', 'visa', 'border', 'asylum', 'refugee', 'citizenship', 'uscis'] },
  { name: 'International Affairs', slug: 'international-affairs', keywords: ['foreign affairs', 'foreign principal', 'fara', 'diplomat', 'treaty', 'state department', 'embassy', 'nato'] },
  { name: 'Labor and Employment', slug: 'labor-and-employment', keywords: ['labor', 'osha', 'nlrb', 'union', 'wage', 'employment', 'workplace'] },
  { name: 'Law', slug: 'law', keywords: ['court', 'judge', 'justice', 'supreme court', 'judicial', 'litigation', 'bankruptcy', 'attorney', 'legal'] },
  { name: 'Native Americans', slug: 'native-americans', keywords: ['tribal', 'indian affairs', 'native american', 'indigenous'] },
  { name: 'Public Lands and Natural Resources', slug: 'public-lands-and-natural-resources', keywords: ['national park', 'interior', 'forest service', 'blm', 'public lands', 'mineral'] },
  { name: 'Science, Technology, Communications', slug: 'science-technology-communications', keywords: ['fcc', 'telecom', 'broadband', 'nasa', 'nsf', 'technology', 'cyber', 'artificial intelligence', 'semiconductor', 'science'] },
  { name: 'Social Sciences and History', slug: 'social-sciences-and-history', keywords: ['census', 'historical', 'statistics', 'archive'] },
  { name: 'Social Welfare', slug: 'social-welfare', keywords: ['social security', 'snap', 'welfare', 'retirement', 'pension'] },
  { name: 'Sports and Recreation', slug: 'sports-and-recreation', keywords: ['olympic', 'athletics', 'recreation', 'stadium'] },
  { name: 'Taxation', slug: 'taxation', keywords: ['tax', 'irs', 'internal revenue', 'deduction', 'tariff'] },
  { name: 'Transportation and Public Works', slug: 'transportation-and-public-works', keywords: ['transportation', 'dot', 'faa', 'highway', 'aviation', 'rail', 'maritime', 'pipeline', 'bridge', 'transit'] },
  { name: 'Water Resources Development', slug: 'water-resources-development', keywords: ['army corps', 'dam', 'flood control', 'waterway', 'dredging'] },
];

function buildAppearsInDashboardHref(slug: string, query: string, tab?: string): string {
  const params = new URLSearchParams();
  if (tab) params.set('tab', tab);
  if (query.trim()) params.set('q', query.trim());
  const qs = params.toString();
  return `#/dashboard/${encodeURIComponent(slug)}${qs ? `?${qs}` : ''}`;
}

export function buildDossierAppearsIn(dossier: LiveArchetypeDossier): AppearsInItem[] {
  const counts = new Map<string, { slug: string; tab?: string; count: number }>();
  const add = (slug: string, count: number, tab?: string) => {
    if (!getDashboardCatalogEntry(slug) || count <= 0) return;
    const prev = counts.get(slug);
    if (!prev) {
      counts.set(slug, { slug, tab, count });
    } else if (count > prev.count) {
      prev.count = count;
      if (tab && !prev.tab) prev.tab = tab;
    }
  };

  for (const tbl of dossier.tables) {
    const src = (tbl.sourceTable ?? '').trim();
    const rowCount = tbl.totalMatches ?? tbl.rows.length;
    if (!src || rowCount <= 0) continue;
    for (const rule of SOURCE_TABLE_TO_DASHBOARD) {
      if (rule.pattern.test(src)) {
        add(rule.slug, rowCount, rule.tab);
        break;
      }
    }
  }

  const relCounts = new Map<string, number>();
  for (const rel of dossier.relationships) {
    relCounts.set(rel.relationshipType, (relCounts.get(rel.relationshipType) ?? 0) + 1);
  }
  const sumRels = (...types: string[]) => types.reduce((acc, t) => acc + (relCounts.get(t) ?? 0), 0);

  add('former-officials-and-data-flags', sumRels('former_official_of'), 'former');
  add('hearings-and-witnesses', sumRels('testified_representing'), 'witnesses');
  add(
    'company-ownership-and-boards',
    sumRels('ultimate_parent', 'connected_organization', 'subsidiary_of'),
    'ownership'
  );
  add(
    'company-ownership-and-boards',
    sumRels('director_of', 'officer_of', 'ten_percent_owner_of'),
    'interlocks'
  );
  add('scorecards-and-votes', sumRels('committee_member'));

  // Do NOT map judge_of/appointed_to edges to agency-court-challenges (which is APA court_dockets only).
  // Only actual court_dockets tables contribute rows to agency-court-challenges (F2).
  if (dossier.archetype === 'court' && /supreme court/i.test(dossier.title)) {
    const judgeRels = dossier.relationships.filter(
      (r) => r.relationshipType === 'judge_of' || r.relationshipType === 'appointed_to'
    );
    const distinctJudges = new Set(judgeRels.map((r) => r.subjectId || r.subjectLabel).filter(Boolean)).size;
    if (distinctJudges > 0 && !counts.has('supreme-court-cases')) {
      counts.set('supreme-court-cases', { slug: 'supreme-court-cases', count: 0 });
    }
  }

  const items: AppearsInItem[] = Array.from(counts.values())
    .sort((a, b) => b.count - a.count)
    .slice(0, 6)
    .map((entry) => {
      const meta = getDashboardCatalogEntry(entry.slug)!;
      return {
        slug: entry.slug,
        title: meta.title,
        count: entry.count,
        countLabel:
          entry.count > 0
            ? `${entry.count.toLocaleString('en-US')} ${entry.count === 1 ? 'row' : 'rows'}`
            : 'Browse dashboard',
        href: buildAppearsInDashboardHref(entry.slug, entry.count > 0 ? dossier.title : '', entry.tab),
        tab: entry.tab,
      };
    });

  if (items.length === 0) {
    const primary = ARCHETYPE_PRIMARY_DASHBOARD[dossier.archetype];
    const meta = primary ? getDashboardCatalogEntry(primary.slug) : undefined;
    if (primary && meta) {
      items.push({
        slug: primary.slug,
        title: meta.title,
        count: 0,
        countLabel: 'Search dashboard',
        href: buildAppearsInDashboardHref(primary.slug, dossier.title, primary.tab),
        tab: primary.tab,
      });
    }
  }

  return items;
}

export function buildDossierPolicyTopics(
  dossier: LiveArchetypeDossier
): ProfilePolicyTopicLink[] {
  const hay = [
    dossier.title,
    dossier.archetypeLabel,
    dossier.subtitle,
    dossier.plainSummary,
    ...dossier.relationships.slice(0, 12).map((r) => `${r.objectLabel} ${r.roleDetail ?? ''}`),
  ]
    .join(' ')
    .toLowerCase();

  const matches: Array<{ topic: (typeof OFFICIAL_CRS_TOPICS)[number]; score: number }> = [];
  for (const topic of OFFICIAL_CRS_TOPICS) {
    let score = 0;
    for (const kw of topic.keywords) {
      const escaped = kw.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      if (new RegExp(`\\b${escaped}\\b`, 'i').test(hay)) {
        score += kw.includes(' ') ? 3 : 2;
      }
    }
    if (score > 0) matches.push({ topic, score });
  }

  if (matches.length === 0) {
    const fallbackSlug =
      dossier.archetype === 'court' || dossier.archetype === 'court-case' || dossier.archetype === 'federal-judge'
        ? 'law'
        : dossier.archetype === 'hospital-research' || dossier.archetype === 'healthcare-provider'
          ? 'health'
          : dossier.archetype === 'foreign-principal'
            ? 'international-affairs'
            : dossier.archetype === 'pac-committee' || dossier.archetype === 'nonprofit-527'
              ? 'government-operations-and-politics'
              : 'congress';
    const found = OFFICIAL_CRS_TOPICS.find((t) => t.slug === fallbackSlug);
    if (found) {
      return [{ name: found.name, slug: found.slug, href: `#/topic/${found.slug}` }];
    }
  }

  return matches
    .sort((a, b) => b.score - a.score || a.topic.name.localeCompare(b.topic.name))
    .slice(0, 3)
    .map(({ topic }) => ({
      name: topic.name,
      slug: topic.slug,
      href: `#/topic/${topic.slug}`,
    }));
}
