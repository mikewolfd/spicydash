import type { DdkTableRef } from '../types/navigation.ts';
import type {
  TopicBriefingPayload,
  TopicLens,
} from '../types/entities.ts';
import { DASHBOARD_DIRECTORY_BY_ID } from '../data/dashboardDirectory.ts';
import { TOPIC_LENSES } from '../data/insightsAndTopics.ts';
import { getLiveManifest } from './manifestService.ts';
import { warnEmpty } from './logger.ts';
import { readBoundedParquetSlice } from './core/parquetSlice.ts';
import { getMultiCatalogData } from './graph/graphStore.ts';
import type { MultiCatalogDataCache as MultiCatalogData, RefspecAgencyRow } from './graph/graphTypes.ts';
import { formatUsdCompact } from '../utils/formatters.ts';
import { normalizeDisplayName } from '../utils/displayNormalization.ts';
import {
  asNumber as num,
  asString as str,
  formatBillCode as formatBillSlug,
  isPlaceholderEntityKey,
} from '../utils/civicPrimitives.ts';
import {
  matchesGaoAgency,
  matchesOiraAgency,
} from '../utils/federalAgencyMatching.ts';
import { TtlCache } from '../utils/ttlCache.ts';

interface TopicScopeConfig {
  id: string;
  agencyCodes: string[];
  agencyNamePatterns: RegExp[];
  ldaIssueCodes: string[];
  billPolicyAreas: RegExp[];
  billTitlePattern: RegExp;
  conceptQueryTerms: string[];
  dashboardDeepLinks: {
    insightId: string;
    filterHint: string;
    explorer?: { query?: string; filter?: string; tab?: string };
  }[];
}

const TOPIC_SCOPE_CONFIGS: Record<string, TopicScopeConfig> = {
  'topic-energy': {
    id: 'topic-energy',
    agencyCodes: ['DOE', 'FERC', 'NRC', 'DOI', 'EPA'],
    agencyNamePatterns: [/energy/i, /ferc/i, /nuclear regulatory/i, /interior/i, /environmental protection/i],
    ldaIssueCodes: ['ENG', 'FUE', 'UTI', 'ENV', 'NAT'],
    billPolicyAreas: [/energy/i, /public lands/i, /environmental/i],
    billTitlePattern: /\b(energy|grid|electric|utility|pipeline|solar|wind|nuclear|oil|gas|fuel|transmission|clean energy)\b/i,
    conceptQueryTerms: ['Energy', 'Electric Power', 'Oil and Gas', 'Nuclear'],
    dashboardDeepLinks: [
      { insightId: 'insight-rulemaking', filterHint: 'Filtered to DOE / FERC / EPA reviews', explorer: { query: 'Energy' } },
      { insightId: 'insight-money-influence', filterHint: 'Filtered to Energy and Fuel lobbying', explorer: { query: 'Energy' } },
      { insightId: 'insight-contracting-atlas', filterHint: 'Filtered to Energy contracts and leases', explorer: { query: 'Energy' } },
      { insightId: 'insight-loper-bright-risk', filterHint: 'Filtered to Energy and EPA court challenges', explorer: { query: 'Energy' } },
    ],
  },
  'topic-healthcare': {
    id: 'topic-healthcare',
    agencyCodes: ['HHS', 'CMS', 'FDA', 'VA'],
    agencyNamePatterns: [/health and human services/i, /medicare/i, /food and drug/i, /veterans affairs/i],
    ldaIssueCodes: ['HCR', 'MMM', 'PHA', 'MED'],
    billPolicyAreas: [/health/i],
    billTitlePattern: /\b(medicare|medicaid|health|hospital|drug|prescription|pharmaceutical|fda|cms|clinic|patient)\b/i,
    conceptQueryTerms: ['Medicare', 'Medicaid', 'Prescription Drugs', 'Health Care'],
    dashboardDeepLinks: [
      { insightId: 'insight-healthcare', filterHint: 'Medicare Part D, Part B, and Medicaid drug spending', explorer: { query: '' } },
      { insightId: 'insight-provider-integrity', filterHint: 'Medicare providers and industry Open Payments', explorer: { query: '' } },
      { insightId: 'insight-rulemaking', filterHint: 'Filtered to HHS and FDA rules', explorer: { query: 'Health' } },
      { insightId: 'insight-money-influence', filterHint: 'Filtered to Healthcare and Pharma lobbying', explorer: { query: 'Health' } },
    ],
  },
  'topic-environment': {
    id: 'topic-environment',
    agencyCodes: ['EPA', 'DOI', 'NOAA', 'USDA', 'COE'],
    agencyNamePatterns: [/environmental protection/i, /interior/i, /oceanic and atmospheric/i, /fish and wildlife/i, /forest service/i],
    ldaIssueCodes: ['ENV', 'CAW', 'NAT', 'AGR', 'WAS'],
    billPolicyAreas: [/environmental/i, /water/i, /public lands/i, /animals/i],
    billTitlePattern: /\b(clean air|clean water|climate|emission|epa|pollution|wildlife|conservation|wetland|forest|endangered|water quality)\b/i,
    conceptQueryTerms: ['Environmental Protection', 'Clean Water', 'Clean Air', 'Climate'],
    dashboardDeepLinks: [
      { insightId: 'insight-rulemaking', filterHint: 'Filtered to EPA and Interior rules', explorer: { query: 'Environmental' } },
      { insightId: 'insight-scorecards', filterHint: 'Environmental and conservation lawmaker scorecards', explorer: { query: '' } },
      { insightId: 'insight-loper-bright-risk', filterHint: 'Filtered to EPA administrative court dockets', explorer: { query: 'EPA' } },
      { insightId: 'insight-money-influence', filterHint: 'Filtered to Environment and Clean Air lobbying', explorer: { query: 'Environment' } },
    ],
  },
  'topic-budget': {
    id: 'topic-budget',
    agencyCodes: ['TREAS', 'OMB', 'IRS', 'GSA'],
    agencyNamePatterns: [/treasury/i, /management and budget/i, /internal revenue/i, /general services/i],
    ldaIssueCodes: ['BUD', 'TAX', 'FIN', 'ACC', 'ECN'],
    billPolicyAreas: [/economics and public finance/i, /taxation/i, /appropriations/i],
    billTitlePattern: /\b(budget|appropriat|deficit|debt|treasury|tax|fiscal|revenue|spending|outlay)\b/i,
    conceptQueryTerms: ['Federal Budget', 'Taxation', 'Public Debt', 'Appropriations'],
    dashboardDeepLinks: [
      { insightId: 'insight-budget', filterHint: 'Federal outlays, revenue, deficit, and CBO estimates', explorer: { query: '' } },
      { insightId: 'insight-office-spending', filterHint: 'Congressional office allowances and disbursements', explorer: { query: '' } },
      { insightId: 'insight-contracting-atlas', filterHint: 'Federal awards, leases, and exclusions', explorer: { query: '' } },
      { insightId: 'insight-gao-oversight', filterHint: 'GAO fiscal oversight recommendations', explorer: { query: 'budget' } },
    ],
  },
};

const BRIEFING_CACHE = new TtlCache<TopicBriefingPayload>({
  ttlMs: 12 * 60 * 1000,
  maxEntries: 32,
});

const LDA_ISSUE_LABELS: Record<string, string> = {
  HCR: 'Health issues',
  MMM: 'Medicare and Medicaid',
  PHA: 'Pharmacy',
  MED: 'Medical or disease research',
  ENG: 'Energy and nuclear',
  FUE: 'Fuel, gas, and oil',
  UTI: 'Utilities',
  ENV: 'Environment and Superfund',
  CAW: 'Clean air and water',
  NAT: 'Natural resources',
  WAS: 'Waste and hazardous materials',
  BUD: 'Budget and appropriations',
  TAX: 'Taxation and internal revenue',
  FIN: 'Financial institutions and investments',
  BAN: 'Banking',
  ECN: 'Economics and economic development',
  DEF: 'Defense',
  TEC: 'Telecommunications',
  CPI: 'Computer industry',
  TRD: 'Trade (domestic and foreign)',
  TRA: 'Transportation',
  EDU: 'Education',
  AGR: 'Agriculture',
  HOU: 'Housing',
  IMM: 'Immigration',
  LAW: 'Law enforcement and crime',
  LBR: 'Labor, antitrust, and workplace',
  RET: 'Retirement',
  VET: 'Veterans',
};

function isPendingStatus(status: string): boolean {
  return /pending|under review/i.test(status);
}

function isCeremonialBill(b: Record<string, unknown>): boolean {
  const bt = str(b.bill_type).toLowerCase();
  const title = str(b.title);
  if (bt === 'sres' || bt === 'hres' || bt === 'sconres' || bt === 'hconres') {
    return /\b(designating|commemorating|recognizing|honoring|celebrating|expressing the sense|supporting the goals|congratulating|national .* (day|week|month))\b/i.test(
      title
    );
  }
  return false;
}

function getParentAgencyCodes(
  agency: RefspecAgencyRow,
  agencyByIri: Map<string, RefspecAgencyRow>
): string[] {
  if (!agency.parent) return [];
  const parent = agencyByIri.get(agency.parent);
  if (!parent) return [];
  return [parent.short_name, ...parent.regulations_gov_codes].filter(Boolean);
}

function scoreTopicAgenciesAndRules(
  scope: TopicScopeConfig,
  agencies: RefspecAgencyRow[],
  oiraRows: Record<string, unknown>[],
  gaoRows: Record<string, unknown>[]
): {
  agencySummaries: TopicBriefingPayload['agencies'];
  ruleMatches: Record<string, unknown>[];
  pendingRuleCount: number;
} {
  const agencyByIri = new Map(agencies.map((ag) => [ag.resource_iri, ag]));
  const subAgenciesByParent = new Map<string, RefspecAgencyRow[]>();
  for (const ag of agencies) {
    if (!ag.parent) continue;
    const list = subAgenciesByParent.get(ag.parent) ?? [];
    list.push(ag);
    subAgenciesByParent.set(ag.parent, list);
  }

  const matchedAgencies = agencies.filter((ag) => {
    const parentCodes = new Set(
      getParentAgencyCodes(ag, agencyByIri).map((c) => c.toUpperCase())
    );
    const ownShort = ag.short_name.toUpperCase();
    const codeMatch =
      (ownShort !== '' &&
        !parentCodes.has(ownShort) &&
        scope.agencyCodes.includes(ownShort)) ||
      ag.regulations_gov_codes.some((c) => {
        const uc = c.toUpperCase();
        return !parentCodes.has(uc) && scope.agencyCodes.includes(uc);
      });
    const nameMatch = scope.agencyNamePatterns.some((re) => re.test(ag.name));
    return (codeMatch || nameMatch) && !ag.current_successors.length;
  });

  const ruleMatches = oiraRows.filter((r) => {
    const code = str(r.agency_code).toUpperCase();
    const name = str(r.agency_name);
    const rin = str(r.rin);
    const title = str(r.title);
    if (
      matchedAgencies.some((ag) =>
        matchesOiraAgency(
          name,
          code,
          rin,
          ag.name,
          ag.short_name,
          ag.regulations_gov_codes,
          subAgenciesByParent.get(ag.resource_iri) ?? [],
          getParentAgencyCodes(ag, agencyByIri)
        )
      )
    ) {
      return true;
    }
    return (
      scope.agencyCodes.some((c) => code === c || code.startsWith(`${c}-`)) ||
      scope.agencyNamePatterns.some((re) => re.test(name)) ||
      scope.billTitlePattern.test(title)
    );
  });

  const agencySummaries = matchedAgencies
    .map((ag) => {
      const subs = subAgenciesByParent.get(ag.resource_iri) ?? [];
      const parentCodes = getParentAgencyCodes(ag, agencyByIri);
      const ruleCount = ruleMatches.filter((r) =>
        matchesOiraAgency(
          str(r.agency_name),
          str(r.agency_code),
          str(r.rin),
          ag.name,
          ag.short_name,
          ag.regulations_gov_codes,
          subs,
          parentCodes
        )
      ).length;
      const gaoCount = gaoRows.filter((g) =>
        matchesGaoAgency(
          str(g.agency),
          ag.name,
          ag.short_name,
          ag.regulations_gov_codes,
          subs,
          parentCodes
        )
      ).length;
      return {
        key: ag.resource_iri,
        name: ag.name,
        shortName: ag.short_name || ag.regulations_gov_codes[0] || '',
        ruleCount,
        gaoCount,
      };
    })
    .sort((a, b) => (b.ruleCount + b.gaoCount) - (a.ruleCount + a.gaoCount))
    .slice(0, 8);

  const pendingRuleCount = ruleMatches.filter((r) =>
    isPendingStatus(str(r.review_status))
  ).length;

  return { agencySummaries, ruleMatches, pendingRuleCount };
}

function buildTopicRulesTable(
  lens: TopicLens,
  ruleMatches: Record<string, unknown>[]
): TopicBriefingPayload['pendingRules'] {
  const sortedRules = [...ruleMatches]
    .sort((a, b) => {
      const pendDiff =
        Number(isPendingStatus(str(b.review_status))) -
        Number(isPendingStatus(str(a.review_status)));
      if (pendDiff !== 0) return pendDiff;
      return str(b.received_date).localeCompare(str(a.received_date));
    })
    .slice(0, 12);

  return {
    id: 'topic-rules',
    title: `OIRA regulatory reviews in ${lens.name}`,
    subtitle: 'Recent federal regulations reviewed by the White House Office of Information and Regulatory Affairs.',
    sourceTable: 'oira_reviews',
    totalMatches: ruleMatches.length,
    scopeNote: `Showing ${sortedRules.length} most recent of ${ruleMatches.length.toLocaleString('en-US')} matched reviews.`,
    columns: [
      { key: 'title', label: 'Regulation title' },
      { key: 'agency', label: 'Agency' },
      { key: 'rin', label: 'RIN', mono: true, officialIdType: 'rin' },
      { key: 'stage', label: 'Stage' },
      { key: 'received', label: 'Received', mono: true },
      { key: 'days', label: 'Days', align: 'right', mono: true },
    ],
    rows: sortedRules.map((r, idx) => {
      const rawRin = str(r.rin);
      const rin = isPlaceholderEntityKey(rawRin) ? '' : rawRin;
      const agencyName = str(r.agency_name || r.agency_code);
      return {
        id: `topic-rule-${rin || idx}`,
        cells: {
          title: str(r.title),
          agency: agencyName,
          rin: rin || '—',
          stage: str(r.stage || r.review_status || 'Review'),
          received: str(r.received_date).slice(0, 10) || '—',
          days: num(r.review_days) > 0 ? `${Math.round(num(r.review_days))}d` : '—',
        },
        cellDestinations: {
          ...(rin
            ? { title: { kind: 'archetype' as const, archetype: 'federal-rule' as const, key: rin } }
            : {}),
          ...(agencyName && !isPlaceholderEntityKey(str(r.agency_code) || agencyName)
            ? {
                agency: {
                  kind: 'archetype' as const,
                  archetype: 'federal-agency' as const,
                  key: str(r.agency_code) || agencyName,
                },
              }
            : {}),
        },
        sortValues: { days: num(r.review_days) },
      };
    }),
  };
}

function buildTopicBillsSection(
  lens: TopicLens,
  scope: TopicScopeConfig,
  billRows: Record<string, unknown>[]
): { matchedCount: number; table: TopicBriefingPayload['recentBills'] } {
  const matchedBills = billRows.filter((b) => {
    const area = str(b.policy_area);
    const title = str(b.title);
    return (
      scope.billPolicyAreas.some((re) => re.test(area)) ||
      scope.billTitlePattern.test(title)
    );
  });
  const sortedBills = [...matchedBills]
    .sort((a, b) => {
      const cerDiff = Number(isCeremonialBill(a)) - Number(isCeremonialBill(b));
      if (cerDiff !== 0) return cerDiff;
      const congDiff = num(b.congress) - num(a.congress);
      if (congDiff !== 0) return congDiff;
      return str(b.latest_action_date).localeCompare(str(a.latest_action_date));
    })
    .slice(0, 12);

  return {
    matchedCount: matchedBills.length,
    table: {
      id: 'topic-bills',
      title: `Congressional legislation in ${lens.name}`,
      subtitle: 'Recent bills matching this policy area and topic terms, linked to Congress.gov and section diff views.',
      sourceTable: 'congress_bills',
      totalMatches: matchedBills.length,
      scopeNote: `Showing ${sortedBills.length} most recently active of ${matchedBills.length.toLocaleString('en-US')} matched bills.`,
      columns: [
        { key: 'bill', label: 'Bill', mono: true },
        { key: 'title', label: 'Title' },
        { key: 'sponsor', label: 'Sponsor' },
        { key: 'actionDate', label: 'Latest action', mono: true },
        { key: 'cosponsors', label: 'Cosponsors', align: 'right', mono: true },
      ],
      rows: sortedBills.map((b, idx) => {
        const billId = str(b.bill_id);
        const billCode = formatBillSlug(str(b.bill_type), str(b.bill_number));
        const congress = str(b.congress);
        return {
          id: `topic-bill-${billId || idx}`,
          cells: {
            bill: congress ? `${billCode} (${congress}th)` : billCode || billId,
            title: str(b.title),
            sponsor: normalizeDisplayName(str(b.sponsor_full_name)) || '—',
            actionDate: str(b.latest_action_date).slice(0, 10) || '—',
            cosponsors: num(b.cosponsor_count).toLocaleString('en-US'),
          },
          cellSubtext: str(b.latest_action_text)
            ? { title: str(b.latest_action_text).slice(0, 110) }
            : undefined,
          cellDestinations: billId
            ? {
                bill: { kind: 'archetype' as const, archetype: 'bill-diff' as const, key: billId },
                title: { kind: 'archetype' as const, archetype: 'bill-diff' as const, key: billId },
              }
            : undefined,
          sortValues: { cosponsors: num(b.cosponsor_count) },
        };
      }),
    },
  };
}

function buildTopicLobbyingSection(
  scope: TopicScopeConfig,
  lobbyIssueRows: Record<string, unknown>[]
): { totalUsd: number; groupCount: number; table: TopicBriefingPayload['lobbyingIssues'] } {
  const matchedLobby = lobbyIssueRows.filter((r) => {
    const code = str(r.issue_code).toUpperCase();
    const label = LDA_ISSUE_LABELS[code] || code;
    return scope.ldaIssueCodes.includes(code) || scope.billTitlePattern.test(label);
  });

  const lobbyByIssue = new Map<
    string,
    { code: string; name: string; totalUsd: number; filings: number; latestYear: string }
  >();
  let totalUsd = 0;
  for (const r of matchedLobby) {
    const code = str(r.issue_code).toUpperCase() || 'OTHER';
    const name = LDA_ISSUE_LABELS[code] || code;
    const usd = Math.max(num(r.income), num(r.expenses));
    const yr = str(r.period_end || r.period_start).slice(0, 4);
    totalUsd += usd;
    const cur = lobbyByIssue.get(code) ?? { code, name, totalUsd: 0, filings: 0, latestYear: yr };
    cur.totalUsd += usd;
    cur.filings += 1;
    if (yr > cur.latestYear) cur.latestYear = yr;
    lobbyByIssue.set(code, cur);
  }
  const lobbyGroups = Array.from(lobbyByIssue.values()).sort((a, b) => b.totalUsd - a.totalUsd);

  return {
    totalUsd,
    groupCount: lobbyGroups.length,
    table: {
      id: 'topic-lobbying',
      title: `Lobbying disclosure spending (${scope.ldaIssueCodes.join(', ')})`,
      subtitle: 'Lobbying income and expense totals disclosed under federal LDA issue codes for this policy area.',
      sourceTable: 'lobbying_issue_financial_observations',
      totalMatches: lobbyGroups.length,
      columns: [
        { key: 'code', label: 'Issue code', mono: true },
        { key: 'name', label: 'Policy issue' },
        { key: 'spend', label: 'Disclosed total', align: 'right', mono: true },
        { key: 'filings', label: 'Filings', align: 'right', mono: true },
        { key: 'year', label: 'Latest year', align: 'right', mono: true },
      ],
      rows: lobbyGroups.map((g) => ({
        id: `topic-lda-${g.code}`,
        cells: {
          code: g.code,
          name: g.name,
          spend: formatUsdCompact(g.totalUsd),
          filings: g.filings.toLocaleString('en-US'),
          year: g.latestYear || '—',
        },
        cellDestinations: {
          code: {
            kind: 'dashboard' as const,
            insightId: 'insight-money-influence',
            label: `Explore ${g.code} lobbying filings`,
            explorer: { tab: 'issues', query: g.code },
          },
          name: {
            kind: 'dashboard' as const,
            insightId: 'insight-money-influence',
            label: `Explore ${g.name} lobbying filings`,
            explorer: { tab: 'issues', query: g.code },
          },
        },
        sortValues: { spend: g.totalUsd, filings: g.filings },
      })),
    },
  };
}

function collectTopicConceptsAndLinks(
  lens: TopicLens,
  scope: TopicScopeConfig,
  multiData: MultiCatalogData
): {
  policyConcepts: TopicBriefingPayload['policyConcepts'];
  dashboardLinks: TopicBriefingPayload['dashboardLinks'];
  ddkTables: DdkTableRef[];
} {
  const conceptSeen = new Set<string>();
  const policyConcepts: TopicBriefingPayload['policyConcepts'] = [];
  for (const term of scope.conceptQueryTerms) {
    for (const hit of multiData.atlas.search(term, 'all', 3, false)) {
      const k = hit.label.toLowerCase();
      if (conceptSeen.has(k)) continue;
      conceptSeen.add(k);
      policyConcepts.push({
        label: hit.label,
        scheme: hit.schemeShortName,
        definition: hit.definition,
      });
    }
  }

  const dashboardLinks: TopicBriefingPayload['dashboardLinks'] = scope.dashboardDeepLinks.map((dl) => {
    const dir = DASHBOARD_DIRECTORY_BY_ID.get(dl.insightId);
    return {
      insightId: dl.insightId,
      title: dir?.title ?? dl.insightId,
      summary: dir?.cardSummary ?? '',
      kicker: dir?.kicker ?? 'Dashboard',
      filterHint: dl.filterHint,
      explorer: dl.explorer,
    };
  });

  const ddkTables: DdkTableRef[] = [
    {
      tableName: 'oira_reviews',
      plainRole: `OIRA regulatory reviews scoped to ${lens.name}`,
      filterHint: `agency_code IN (${scope.agencyCodes.map((c) => `'${c}'`).join(', ')})`,
    },
    {
      tableName: 'congress_bills',
      plainRole: `Federal legislation scoped to ${lens.name}`,
      filterHint: `policy_area matches ${lens.name}`,
    },
    {
      tableName: 'lobbying_issue_financial_observations',
      plainRole: `Lobbying Disclosure Act spending for ${scope.ldaIssueCodes.join(', ')}`,
      filterHint: `issue_code IN (${scope.ldaIssueCodes.map((c) => `'${c}'`).join(', ')})`,
    },
    {
      tableName: 'gao_recommendations',
      plainRole: 'GAO oversight recommendations for topic agencies',
      filterHint: `agency matches ${scope.agencyCodes.join(' / ')}`,
    },
  ];

  return { policyConcepts: policyConcepts.slice(0, 10), dashboardLinks, ddkTables };
}

export async function getLiveTopicBriefing(topicId: string): Promise<TopicBriefingPayload | null> {
  const lens = TOPIC_LENSES.find((t) => t.id === topicId);
  const scope = TOPIC_SCOPE_CONFIGS[topicId];
  if (!lens || !scope) return null;

  return BRIEFING_CACHE.getOrLoad(topicId, async () => {
    const [manifest, multiData] = await Promise.all([
      getLiveManifest(),
      getMultiCatalogData(),
    ]);

    const [oiraRows, billRows, lobbyIssueRows, gaoRows] = await Promise.all([
      readBoundedParquetSlice(
        manifest,
        'oira_reviews',
        ['rin', 'agency_code', 'agency_name', 'title', 'stage', 'review_status', 'received_date', 'review_days', 'economically_significant'],
        8000,
        8000,
        { fromHead: true }
      ).then((r) => r.rows).catch(warnEmpty('topicBriefing', 'oira_reviews')),
      readBoundedParquetSlice(
        manifest,
        'congress_bills',
        ['bill_id', 'congress', 'bill_type', 'bill_number', 'title', 'policy_area', 'sponsor_full_name', 'latest_action_date', 'latest_action_text', 'cosponsor_count'],
        8000,
        8000,
        { fromHead: true }
      ).then((r) => r.rows).catch(warnEmpty('topicBriefing', 'congress_bills')),
      readBoundedParquetSlice(
        manifest,
        'lobbying_issue_financial_observations',
        ['issue_code', 'income', 'expenses', 'period_start', 'period_end', 'filing_uuid'],
        5000,
        5000
      ).then((r) => r.rows).catch(warnEmpty('topicBriefing', 'lobbying_issue_financial_observations')),
      readBoundedParquetSlice(
        manifest,
        'gao_recommendations',
        ['agency', 'status', 'priority'],
        6000,
        6000
      ).then((r) => r.rows).catch(warnEmpty('topicBriefing', 'gao_recommendations')),
    ]);

    const { agencySummaries, ruleMatches, pendingRuleCount } = scoreTopicAgenciesAndRules(
      scope,
      multiData.agencies,
      oiraRows,
      gaoRows
    );
    const pendingRules = buildTopicRulesTable(lens, ruleMatches);
    const bills = buildTopicBillsSection(lens, scope, billRows);
    const lobbying = buildTopicLobbyingSection(scope, lobbyIssueRows);
    const { policyConcepts, dashboardLinks, ddkTables } = collectTopicConceptsAndLinks(
      lens,
      scope,
      multiData
    );

    return {
      id: lens.id,
      name: lens.name,
      subtitle: lens.subtitle,
      plainSummary: `Live cross-government briefing scoped specifically to ${lens.name}: ${agencySummaries.length} core federal agencies, ${ruleMatches.length.toLocaleString('en-US')} sampled OIRA regulatory reviews, ${bills.matchedCount.toLocaleString('en-US')} sampled congressional bills, and ${lobbying.totalUsd > 0 ? formatUsdCompact(lobbying.totalUsd) : 'tracked'} in issue-coded lobbying disclosures.`,
      stats: [
        {
          label: 'Scoped agencies',
          value: agencySummaries.length.toLocaleString('en-US'),
          unit: 'agencies',
          plainNote: `Core federal agencies overseeing ${lens.name.toLowerCase()}.`,
          stafferNote: `Matched via agency codes (${scope.agencyCodes.join(', ')}) and statutory titles.`,
          targetSectionId: 'topic-agencies',
        },
        {
          label: 'Topic rule reviews',
          value: ruleMatches.length.toLocaleString('en-US'),
          unit: pendingRuleCount > 0 ? `${pendingRuleCount} pending` : 'reviews',
          plainNote: 'OIRA regulatory reviews matched to these agencies and keywords.',
          stafferNote: 'Bounded sample of 8,000 most recent oira_reviews rows.',
          scopeNote: 'Sampled from recent OIRA docket',
          targetSectionId: 'topic-rules',
        },
        {
          label: 'Matched bills',
          value: bills.matchedCount.toLocaleString('en-US'),
          unit: 'bills',
          plainNote: 'Congressional bills tagged with matching policy areas or titles.',
          stafferNote: 'Bounded sample of 8,000 recent congress_bills rows.',
          scopeNote: 'Sampled from recent Congress bill catalog',
          targetSectionId: 'topic-bills',
        },
        {
          label: 'Issue lobbying spend',
          value: lobbying.totalUsd > 0 ? formatUsdCompact(lobbying.totalUsd) : '—',
          unit: `${lobbying.groupCount} issue codes`,
          plainNote: `Disclosed lobbying totals across ${scope.ldaIssueCodes.join(', ')}.`,
          stafferNote: 'Aggregated from lobbying_issue_financial_observations.',
          scopeNote: `LDA codes: ${scope.ldaIssueCodes.join(', ')}`,
          targetSectionId: 'topic-lobbying',
        },
      ],
      agencies: agencySummaries,
      pendingRules,
      recentBills: bills.table,
      lobbyingIssues: lobbying.table,
      policyConcepts,
      dashboardLinks,
      ddkTables,
      releaseId: manifest.releaseShortId,
      updatedDate: manifest.updatedDate,
    };
  });
}
