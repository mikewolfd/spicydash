import {
  getDashboardCatalogEntry,
} from '../data/dashboardCatalog.ts';
import { formatLobbyingIssue } from '../data/lobbyingIssues.ts';
import type {
  CrsTopicSummary,
  CrsTopicsIndexPayload,
  NextQuestionLink,
  TopicBriefingPayload,
  TopicCongressTrendPoint,
  TopicRankedActor,
} from '../types/entities.ts';
import type { DataTableSection } from '../types/visualizations.ts';
import {
  asString,
  formatBillCode,
  formatOrdinal,
  isPlaceholderEntityKey,
} from '../utils/civicPrimitives.ts';
import { normalizeDisplayName } from '../utils/displayNormalization.ts';
import { matchesOiraAgency } from '../utils/federalAgencyMatching.ts';
import { formatUsdCompact } from '../utils/formatters.ts';
import { toPolicyAreaSlug } from '../utils/topicSlug.ts';
import { TtlCache } from '../utils/ttlCache.ts';
import {
  CRS_POLICY_CROSSWALK,
  loadBillsAggregateSnapshot,
  loadCrsConceptSnapshot,
  loadFullLobbyingIssueAggregates,
  loadFullOiraReviews,
  type CrsConceptRecord,
  type LobbyingIssueAggregateEntry,
  type PolicyAreaAggregate,
  type PolicyCrosswalk,
} from './crsTopicData.ts';
import { getMultiCatalogData } from './graph/graphStore.ts';
import { getLiveManifest, type CatalogManifestCache } from './manifestService.ts';

interface IssueTotalRow {
  code: string;
  label: string;
  firmIncomeUsd: number;
  inHouseExpensesUsd: number;
  count: number;
}

interface CrosswalkEvidence {
  matchedRules: Record<string, unknown>[];
  agencySummaries: TopicBriefingPayload['agencies'];
  issueTotals: IssueTotalRow[];
  firmIncomeUsd: number;
  inHouseExpensesUsd: number;
}

const TOPIC_INDEX_CACHE = new TtlCache<CrsTopicsIndexPayload>({
  ttlMs: 30 * 60 * 1000,
  maxEntries: 4,
});

const TOPIC_BRIEFING_CACHE = new TtlCache<TopicBriefingPayload>({
  ttlMs: 20 * 60 * 1000,
  maxEntries: 48,
});

function buildCongressSpan(byCongress: Map<number, number>): string {
  const nums = Array.from(byCongress.keys()).sort((a, b) => a - b);
  if (nums.length === 0) return 'No dated Congresses';
  if (nums.length === 1) return `${formatOrdinal(nums[0])} Congress`;
  return `${formatOrdinal(nums[0])}–${formatOrdinal(nums[nums.length - 1])} Congress`;
}

function buildCongressTrend(
  byCongress: Map<number, number>,
  currentCongress: number
): TopicCongressTrendPoint[] {
  const minFound = Math.min(...byCongress.keys(), currentCongress);
  const start = Math.max(108, Number.isFinite(minFound) ? minFound : 108);
  const out: TopicCongressTrendPoint[] = [];
  for (let c = start; c <= currentCongress; c += 1) {
    out.push({
      congress: c,
      label: formatOrdinal(c),
      billCount: byCongress.get(c) ?? 0,
    });
  }
  return out;
}

export async function getCrsTopicsIndex(
  forceRefresh = false
): Promise<CrsTopicsIndexPayload> {
  return TOPIC_INDEX_CACHE.getOrLoad(
    'topics-index-v1',
    async () => {
      const [conceptSnap, billsSnap] = await Promise.all([
        loadCrsConceptSnapshot(forceRefresh),
        loadBillsAggregateSnapshot(forceRefresh),
      ]);

      const topics: CrsTopicSummary[] = [];
      let totalLabeledInScheme = 0;

      for (const concept of conceptSnap.conceptsBySlug.values()) {
        const agg = billsSnap.byPolicyArea.get(concept.name.toLowerCase());
        const totalBills = agg?.totalBills ?? 0;
        const currentCongressBills = agg?.byCongress.get(billsSnap.currentCongress) ?? 0;
        const priorCongressBills = agg?.byCongress.get(billsSnap.priorCongress) ?? 0;
        totalLabeledInScheme += totalBills;

        const keywordSet = new Set<string>([
          concept.name.toLowerCase(),
          ...concept.name
            .toLowerCase()
            .split(/[^a-z0-9]+/)
            .filter((t) => t.length >= 3 && t !== 'and'),
        ]);

        topics.push({
          slug: concept.slug,
          name: concept.name,
          resourceIri: concept.resourceIri,
          definition: concept.definition,
          totalBills,
          currentCongress: billsSnap.currentCongress,
          currentCongressBills,
          priorCongress: billsSnap.priorCongress,
          priorCongressBills,
          congressSpan: agg ? buildCongressSpan(agg.byCongress) : 'No dated Congresses',
          keywords: Array.from(keywordSet),
        });
      }

      topics.sort((a, b) => {
        if (b.currentCongressBills !== a.currentCongressBills) {
          return b.currentCongressBills - a.currentCongressBills;
        }
        if (b.totalBills !== a.totalBills) {
          return b.totalBills - a.totalBills;
        }
        return a.name.localeCompare(b.name);
      });

      const excludedNonSchemeLabels = Array.from(billsSnap.excludedNonScheme.entries())
        .map(([name, totalBills]) => ({ name, totalBills }))
        .sort((a, b) => b.totalBills - a.totalBills);

      return {
        releaseId: billsSnap.releaseId,
        releaseShortId: billsSnap.releaseShortId,
        updatedDate: billsSnap.updatedDate,
        currentCongress: billsSnap.currentCongress,
        priorCongress: billsSnap.priorCongress,
        totalBillsScanned: billsSnap.totalBillsScanned,
        totalLabeledInScheme,
        topics,
        topCurrentCongress: topics.slice(0, 6),
        excludedNonSchemeLabels,
      };
    },
    forceRefresh
  );
}

function buildRecentBillsTable(
  conceptName: string,
  bills: PolicyAreaAggregate['recentBills']
): DataTableSection {
  return {
    id: 'topic-bills',
    title: `Recent ${conceptName} bills`,
    subtitle: `${bills.length.toLocaleString('en-US')} most recently acted-on bills labeled with this CRS policy area.`,
    sourceTable: 'congress_bills',
    columns: [
      { key: 'bill', label: 'Bill', align: 'left' },
      { key: 'title', label: 'Title', align: 'left' },
      { key: 'sponsor', label: 'Sponsor', align: 'left' },
      { key: 'date', label: 'Latest action', align: 'right' },
      { key: 'status', label: 'Action', align: 'left' },
    ],
    rows: bills.map((b) => {
      const code = formatBillCode(b.billType, b.billNumber) || b.billId;
      const cellDestinations: Record<
        string,
        { kind: 'archetype'; archetype: 'bill-diff' | 'member-of-congress'; key: string; label?: string }
      > = {};
      if (b.billId && !isPlaceholderEntityKey(b.billId)) {
        cellDestinations.bill = {
          kind: 'archetype',
          archetype: 'bill-diff',
          key: b.billId,
          label: code,
        };
      }
      if (b.sponsorBioguideId) {
        cellDestinations.sponsor = {
          kind: 'archetype',
          archetype: 'member-of-congress',
          key: b.sponsorBioguideId,
          label: b.sponsorName,
        };
      }
      return {
        id: b.billId || code,
        cells: {
          bill: code,
          title: b.title.length > 96 ? `${b.title.slice(0, 93)}…` : b.title || code,
          sponsor: b.sponsorName || '—',
          date: b.latestActionDate || '—',
          status: b.latestActionText
            ? b.latestActionText.length > 64
              ? `${b.latestActionText.slice(0, 61)}…`
              : b.latestActionText
            : b.stage || '—',
        },
        cellDestinations,
      };
    }),
  };
}

function buildPendingRulesTable(
  conceptName: string,
  rules: Record<string, unknown>[]
): DataTableSection {
  return {
    id: 'topic-rules',
    title: `Regulatory reviews touching ${conceptName}`,
    subtitle: `${rules.length.toLocaleString('en-US')} OIRA regulatory reviews matched across the full review archive.`,
    sourceTable: 'oira_reviews',
    totalMatches: rules.length,
    columns: [
      { key: 'rin', label: 'RIN', align: 'left' },
      { key: 'agency', label: 'Agency', align: 'left' },
      { key: 'title', label: 'Rule title', align: 'left' },
      { key: 'status', label: 'Status', align: 'left' },
      { key: 'date', label: 'Received', align: 'right' },
    ],
    rows: rules.slice(0, 20).map((r) => {
      const rin = asString(r.rin).trim();
      const title = asString(r.title).trim();
      return {
        id: rin || title,
        cells: {
          rin: rin || '—',
          agency: normalizeDisplayName(asString(r.agency_name)) || asString(r.agency_code) || '—',
          title: title.length > 88 ? `${title.slice(0, 85)}…` : title || '—',
          status: asString(r.review_status) || asString(r.stage) || '—',
          date: asString(r.received_date).slice(0, 10) || '—',
        },
        cellDestinations:
          rin && !isPlaceholderEntityKey(rin)
            ? {
                rin: {
                  kind: 'archetype' as const,
                  archetype: 'federal-rule' as const,
                  key: rin,
                  label: rin,
                },
              }
            : undefined,
      };
    }),
  };
}

function buildLobbyingIssuesTable(
  conceptName: string,
  issueTotals: IssueTotalRow[]
): DataTableSection {
  return {
    id: 'topic-lobbying',
    title: `Lobbying issues related to ${conceptName}`,
    subtitle:
      'Full Senate LDA issue observations grouped by official code. Firm income and in-house expenses overlap and are never added together.',
    sourceTable: 'lobbying_issue_financial_observations',
    columns: [
      { key: 'code', label: 'Code', align: 'left' },
      { key: 'issue', label: 'Issue area', align: 'left' },
      { key: 'filings', label: 'Rows', align: 'right' },
      { key: 'inHouse', label: 'In-house expenses', align: 'right' },
      { key: 'firmIncome', label: 'Firm income', align: 'right' },
    ],
    rows: issueTotals.map((item) => ({
      id: item.code,
      cells: {
        code: item.code,
        issue: item.label,
        filings: item.count.toLocaleString('en-US'),
        inHouse: formatUsdCompact(item.inHouseExpensesUsd),
        firmIncome: formatUsdCompact(item.firmIncomeUsd),
      },
    })),
  };
}

function buildNextQuestions(params: {
  concept: CrsConceptRecord;
  dashboardLinks: TopicBriefingPayload['dashboardLinks'];
  lobbyingTotalUsd: number;
  agencyCount: number;
  ruleCount: number;
}): NextQuestionLink[] {
  const { concept, dashboardLinks, lobbyingTotalUsd, agencyCount, ruleCount } = params;
  const out: NextQuestionLink[] = [];
  const lower = concept.name.toLowerCase();

  if (lobbyingTotalUsd > 0) {
    out.push({
      question: `Who lobbied most on ${lower}?`,
      href: `#/dashboard/lobbying-and-outside-spending?q=${encodeURIComponent(concept.name)}`,
      hint: 'Open lobbying disclosures and outside spending records.',
    });
  }

  if (agencyCount > 0 || ruleCount > 0) {
    out.push({
      question: `Which agencies are writing rules on ${lower}?`,
      href: `#/dashboard/federal-rulemaking?q=${encodeURIComponent(concept.name)}`,
      hint: 'Browse regulatory reviews and stakeholder meetings.',
    });
  }

  if (out.length < 2 && dashboardLinks[0]) {
    out.push({
      question: `How does ${lower} connect to ${dashboardLinks[0].title.toLowerCase()}?`,
      href: `#/dashboard/${encodeURIComponent(dashboardLinks[0].slug)}`,
      hint: dashboardLinks[0].filterHint,
    });
  }

  if (out.length < 3) {
    out.push({
      question: `Which bills changed most in ${lower}?`,
      href: `#/dashboard/bill-version-changes?q=${encodeURIComponent(concept.name)}`,
      hint: 'Compare text revisions across introduced and later versions.',
    });
  }

  if (out.length < 3) {
    out.push({
      question: `Search all public records for “${concept.name}”`,
      href: `#/search?q=${encodeURIComponent(concept.name)}`,
      hint: 'Find connected bills, agencies, committees, and organizations.',
    });
  }

  return out.slice(0, 3);
}



async function loadTopicCrosswalkEvidence(
  manifest: CatalogManifestCache,
  multiData: Awaited<ReturnType<typeof getMultiCatalogData>>,
  crosswalk: PolicyCrosswalk
): Promise<CrosswalkEvidence> {
  const agencyCodeSet = new Set(crosswalk.agencyCodes.map((c) => c.toUpperCase()));
  const dedicatedCodeSet = new Set((crosswalk.dedicatedRuleCodes ?? []).map((c) => c.toUpperCase()));
  const ldaCodeSet = new Set(crosswalk.ldaCodes.map((c) => c.toUpperCase()));

  const [oiraRows, lobbyAgg] = await Promise.all([
    agencyCodeSet.size > 0 || dedicatedCodeSet.size > 0
      ? loadFullOiraReviews(manifest)
      : Promise.resolve([]),
    ldaCodeSet.size > 0
      ? loadFullLobbyingIssueAggregates(manifest)
      : Promise.resolve({ totalRows: 0, byCode: new Map<string, LobbyingIssueAggregateEntry>() }),
  ]);

  const activeAgencies = multiData.agencies.filter((ag) => ag.current_successors.length === 0);
  const subAgenciesByParent = new Map<string, typeof activeAgencies>();
  for (const ag of activeAgencies) {
    if (!ag.parent) continue;
    const list = subAgenciesByParent.get(ag.parent) ?? [];
    list.push(ag);
    subAgenciesByParent.set(ag.parent, list);
  }
  const agencyByIri = new Map(multiData.agencies.map((ag) => [ag.resource_iri, ag]));

  const matchedAgencies =
    agencyCodeSet.size > 0
      ? activeAgencies.filter((ag) => {
          const short = ag.short_name.toUpperCase();
          if (short && agencyCodeSet.has(short)) {
            // Avoid selecting a child office sharing its parent's code (e.g. EERE sharing DOE).
            if (ag.parent) {
              const parent = agencyByIri.get(ag.parent);
              if (parent && parent.short_name.toUpperCase() === short) return false;
            }
            return true;
          }
          return ag.regulations_gov_codes.some((c) => agencyCodeSet.has(c.toUpperCase()));
        })
      : [];

  const matchedRules = oiraRows.filter((r) => {
    const rc = asString(r.agency_code).trim().toUpperCase();
    const rName = asString(r.agency_name);
    const rRin = asString(r.rin);
    const rTitle = asString(r.title);
    if (dedicatedCodeSet.has(rc)) return true;

    const hitsCrosswalkAgency = matchedAgencies.some((ag) => {
      const parent = ag.parent ? agencyByIri.get(ag.parent) : undefined;
      const parentCodes = parent
        ? [parent.short_name, ...parent.regulations_gov_codes].filter(Boolean)
        : [];
      const subs = subAgenciesByParent.get(ag.resource_iri) ?? [];
      return matchesOiraAgency(
        rName,
        rc,
        rRin,
        ag.name,
        ag.short_name,
        ag.regulations_gov_codes,
        subs,
        parentCodes
      );
    });
    if (!hitsCrosswalkAgency) return false;
    if (crosswalk.ruleKeywords && !crosswalk.ruleKeywords.test(rTitle)) {
      return false;
    }
    return true;
  });

  const agencySummaries: TopicBriefingPayload['agencies'] = [];
  for (const ag of matchedAgencies.slice(0, 6)) {
    const parent = ag.parent ? agencyByIri.get(ag.parent) : undefined;
    const parentCodes = parent
      ? [parent.short_name, ...parent.regulations_gov_codes].filter(Boolean)
      : [];
    const subs = subAgenciesByParent.get(ag.resource_iri) ?? [];
    const ruleCount = oiraRows.filter((r) =>
      matchesOiraAgency(
        asString(r.agency_name),
        asString(r.agency_code),
        asString(r.rin),
        ag.name,
        ag.short_name,
        ag.regulations_gov_codes,
        subs,
        parentCodes
      )
    ).length;
    agencySummaries.push({
      key: ag.resource_iri,
      name: ag.name,
      shortName: ag.short_name || ag.regulations_gov_codes[0] || '',
      ruleCount,
      gaoCount: 0,
    });
  }

  let firmIncomeUsd = 0;
  let inHouseExpensesUsd = 0;
  const issueTotals: IssueTotalRow[] = [];
  for (const code of ldaCodeSet) {
    const entry = lobbyAgg.byCode.get(code);
    if (!entry) continue;
    firmIncomeUsd += entry.firmIncomeUsd;
    inHouseExpensesUsd += entry.inHouseExpensesUsd;
    issueTotals.push({
      code,
      label: formatLobbyingIssue(code),
      firmIncomeUsd: entry.firmIncomeUsd,
      inHouseExpensesUsd: entry.inHouseExpensesUsd,
      count: entry.count,
    });
  }
  issueTotals.sort(
    (a, b) =>
      Math.max(b.inHouseExpensesUsd, b.firmIncomeUsd) -
      Math.max(a.inHouseExpensesUsd, a.firmIncomeUsd)
  );

  return { matchedRules, agencySummaries, issueTotals, firmIncomeUsd, inHouseExpensesUsd };
}

function buildTopicStatsAndNotes(params: {
  concept: CrsConceptRecord;
  currentCongress: number;
  priorCongress: number;
  currentCongressBills: number;
  priorCongressBills: number;
  totalBills: number;
  congressSpan: string;
  busiestCommittees: TopicRankedActor[];
  topSponsors: TopicRankedActor[];
  relatedSubjectTerms: { label: string; billCount: number }[];
  evidence: CrosswalkEvidence;
  dashboardLinks: TopicBriefingPayload['dashboardLinks'];
}) {
  const {
    concept,
    currentCongress,
    priorCongress,
    currentCongressBills,
    priorCongressBills,
    totalBills,
    congressSpan,
    busiestCommittees,
    topSponsors,
    relatedSubjectTerms,
    evidence,
    dashboardLinks,
  } = params;

  const curOrd = formatOrdinal(currentCongress);
  const priorOrd = formatOrdinal(priorCongress);
  const delta = currentCongressBills - priorCongressBills;
  const deltaSentence =
    currentCongressBills === 0
      ? `No bills in the ${curOrd} Congress appear in our data.`
      : priorCongressBills === 0
        ? `${currentCongressBills.toLocaleString('en-US')} bills appear in the ${curOrd} Congress.`
        : delta === 0
          ? `${currentCongressBills.toLocaleString('en-US')} bills in the ${curOrd} Congress (unchanged from the ${priorOrd}).`
          : `${currentCongressBills.toLocaleString('en-US')} bills in the ${curOrd} Congress (${delta > 0 ? '+' : ''}${delta.toLocaleString('en-US')} vs. the ${priorOrd}).`;

  const plainSummary = `${totalBills.toLocaleString('en-US')} bills carry the official CRS policy area “${concept.name}” across ${congressSpan}. ${deltaSentence}`;

  const missingNotes: TopicBriefingPayload['missingNotes'] = {};
  if (busiestCommittees.length === 0) {
    missingNotes.committees = `No committee referrals matched ${concept.name} bills in our data.`;
  }
  if (topSponsors.length === 0) {
    missingNotes.sponsors = `No sponsor records matched ${concept.name} bills in our data.`;
  }
  if (evidence.agencySummaries.length === 0) {
    missingNotes.agencies = `No core federal agency crosswalk is recorded for ${concept.name} in our data.`;
  }
  if (evidence.matchedRules.length === 0) {
    missingNotes.rules = `No OIRA regulatory reviews matched ${concept.name} in our data.`;
  }
  if (evidence.issueTotals.length === 0) {
    missingNotes.lobbying = `No lobbying issue codes matched ${concept.name} in the disclosures.`;
  }
  if (dashboardLinks.length === 0) {
    missingNotes.dashboards = `No dedicated dashboard is mapped specifically to ${concept.name} yet.`;
  }

  const hasLobbying = evidence.firmIncomeUsd > 0 || evidence.inHouseExpensesUsd > 0;
  const stats: TopicBriefingPayload['stats'] = [
    {
      label: `${curOrd} Congress bills`,
      value: currentCongressBills.toLocaleString('en-US'),
      numericValue: currentCongressBills,
      unitKind: 'count',
      unit:
        priorCongressBills > 0
          ? `${delta > 0 ? '+' : ''}${delta.toLocaleString('en-US')} vs. ${priorOrd}`
          : 'current Congress',
      plainNote: `Bills labeled ${concept.name} in the ${curOrd} Congress.`,
      stafferNote: `congress_bills rows with policy_area='${concept.name}' and congress=${currentCongress}.`,
    },
    {
      label: 'Total bills tracked',
      value: totalBills.toLocaleString('en-US'),
      numericValue: totalBills,
      unitKind: 'count',
      unit: congressSpan,
      plainNote: 'All bills tagged with this official CRS policy area.',
      stafferNote: `All congress_bills rows matching CRS concept ${concept.slug}.`,
    },
    {
      label: 'Top committees',
      value: busiestCommittees.length.toLocaleString('en-US'),
      numericValue: busiestCommittees.length,
      unitKind: 'count',
      unit: busiestCommittees[0]
        ? `led by ${busiestCommittees[0].name} (${busiestCommittees[0].count.toLocaleString('en-US')} bills)`
        : 'none matched',
      plainNote: 'Committees receiving the most bills in this policy area.',
      stafferNote: 'Top-level committees joined from bill_committees.',
    },
    ...(hasLobbying
      ? [
          {
            label: 'Lobbying in-house expenses',
            value: formatUsdCompact(evidence.inHouseExpensesUsd),
            numericValue: evidence.inHouseExpensesUsd,
            unitKind: 'usd' as const,
            unit: `${evidence.issueTotals.length} issue codes`,
            scopeNote: `Separate firm income: ${formatUsdCompact(evidence.firmIncomeUsd)}`,
            plainNote:
              'Reported in-house lobbying expenses across all rows in matched Senate LDA issue codes (kept separate from outside firm income).',
            stafferNote: 'lobbying_issue_financial_observations (full table, sum(expenses)).',
          },
        ]
      : [
          {
            label: 'Subject terms',
            value: relatedSubjectTerms.length.toLocaleString('en-US'),
            numericValue: relatedSubjectTerms.length,
            unitKind: 'count' as const,
            unit: 'CRS terms',
            plainNote: 'Finer CRS subject terms appearing on these bills.',
            stafferNote: 'Distinct subject labels counted across congress_bills.subjects.',
          },
        ]),
  ];

  const nextQuestions = buildNextQuestions({
    concept,
    dashboardLinks,
    lobbyingTotalUsd: Math.max(evidence.firmIncomeUsd, evidence.inHouseExpensesUsd),
    agencyCount: evidence.agencySummaries.length,
    ruleCount: evidence.matchedRules.length,
  });

  return { plainSummary, missingNotes, stats, nextQuestions };
}

export async function getCrsTopicBriefing(
  rawSlug: string,
  forceRefresh = false
): Promise<TopicBriefingPayload | null> {
  const slug = toPolicyAreaSlug(rawSlug);
  if (!slug) return null;

  const conceptSnap = await loadCrsConceptSnapshot(forceRefresh);
  const concept = conceptSnap.conceptsBySlug.get(slug);
  if (!concept) return null;

  return TOPIC_BRIEFING_CACHE.getOrLoad(
    slug,
    async () => {
      const [billsSnap, manifest, multiData] = await Promise.all([
        loadBillsAggregateSnapshot(forceRefresh),
        getLiveManifest(forceRefresh),
        getMultiCatalogData(),
      ]);

      const agg = billsSnap.byPolicyArea.get(concept.name.toLowerCase());
      const totalBills = agg?.totalBills ?? 0;
      const currentCongress = billsSnap.currentCongress;
      const priorCongress = billsSnap.priorCongress;
      const currentCongressBills = agg?.byCongress.get(currentCongress) ?? 0;
      const priorCongressBills = agg?.byCongress.get(priorCongress) ?? 0;
      const congressSpan = agg ? buildCongressSpan(agg.byCongress) : 'No dated Congresses';
      const congressTrend = agg ? buildCongressTrend(agg.byCongress, currentCongress) : [];

      const crosswalk = CRS_POLICY_CROSSWALK[concept.slug] ?? {
        agencyCodes: [],
        ldaCodes: [],
        dashboardSlugs: [],
      };
      const evidence = await loadTopicCrosswalkEvidence(manifest, multiData, crosswalk);

      const busiestCommittees: TopicRankedActor[] = agg
        ? Array.from(agg.committeeCounts.entries())
            .map(([systemCode, info]) => ({
              key: systemCode,
              name: info.name,
              subtitle: info.chamber ? `${info.chamber} committee` : 'Congressional committee',
              count: info.count,
              archetype: 'congressional-committee' as const,
            }))
            .sort((a, b) => b.count - a.count)
            .slice(0, 6)
        : [];

      const topSponsors: TopicRankedActor[] = agg
        ? Array.from(agg.sponsorCounts.entries())
            .map(([bioguideId, info]) => ({
              key: bioguideId,
              name: info.name,
              subtitle: 'Bill sponsor',
              count: info.count,
              archetype: 'member-of-congress' as const,
            }))
            .sort((a, b) => b.count - a.count)
            .slice(0, 6)
        : [];

      const relatedSubjectTerms = agg
        ? Array.from(agg.subjectCounts.entries())
            .map(([label, billCount]) => ({ label, billCount }))
            .sort((a, b) => b.billCount - a.billCount)
            .slice(0, 24)
        : [];

      const dashboardLinks: TopicBriefingPayload['dashboardLinks'] = [];
      for (const dashSlug of crosswalk.dashboardSlugs) {
        const entry = getDashboardCatalogEntry(dashSlug);
        if (!entry) continue;
        dashboardLinks.push({
          insightId: entry.primaryLegacyId,
          slug: entry.slug,
          title: entry.title,
          summary: entry.cardSummary,
          kicker: entry.groupId.replace(/-/g, ' '),
          filterHint: entry.cardSummary,
        });
      }

      const { plainSummary, missingNotes, stats, nextQuestions } = buildTopicStatsAndNotes({
        concept,
        currentCongress,
        priorCongress,
        currentCongressBills,
        priorCongressBills,
        totalBills,
        congressSpan,
        busiestCommittees,
        topSponsors,
        relatedSubjectTerms,
        evidence,
        dashboardLinks,
      });

      return {
        id: concept.slug,
        slug: concept.slug,
        name: concept.name,
        subtitle:
          concept.definition ||
          `Legislation, committees, sponsors, agencies, and public records tagged with the official CRS policy area “${concept.name}”.`,
        plainSummary,
        stats,
        totalBills,
        currentCongress,
        currentCongressBills,
        priorCongress,
        priorCongressBills,
        congressSpan,
        congressTrend,
        busiestCommittees,
        topSponsors,
        agencies: evidence.agencySummaries,
        ...(evidence.firmIncomeUsd > 0 || evidence.inHouseExpensesUsd > 0
          ? {
              lobbyingSummary: {
                firmIncomeUsd: evidence.firmIncomeUsd,
                inHouseExpensesUsd: evidence.inHouseExpensesUsd,
                issueCount: evidence.issueTotals.length,
                issueCodes: evidence.issueTotals.map((t) => t.code),
              },
            }
          : {}),
        missingNotes,
        nextQuestions,
        pendingRules: buildPendingRulesTable(concept.name, evidence.matchedRules),
        recentBills: buildRecentBillsTable(concept.name, agg?.recentBills ?? []),
        lobbyingIssues: buildLobbyingIssuesTable(concept.name, evidence.issueTotals),
        policyConcepts: [
          {
            label: concept.name,
            scheme: 'crs-policy-areas',
            definition: concept.definition,
            resourceIri: concept.resourceIri,
          },
          ...concept.matchingSchemes.map((m) => ({
            label: concept.name,
            scheme: m.scheme,
            definition: m.definition,
            resourceIri: m.resourceIri,
          })),
        ],
        relatedSubjectTerms,
        dashboardLinks,
        ddkTables: [
          {
            tableName: 'congress_bills',
            plainRole: 'All bills tagged with this CRS policy area',
            filterHint: `policy_area = '${concept.name}'`,
          },
          {
            tableName: 'bill_committees',
            plainRole: 'Committee referrals for these bills',
          },
          {
            tableName: 'refspec.atlas-concepts',
            plainRole: 'Official CRS policy area vocabulary',
            filterHint: `resource = '${concept.resourceIri}'`,
          },
        ],
        releaseId: billsSnap.releaseShortId,
        updatedDate: billsSnap.updatedDate,
      };
    },
    forceRefresh
  );
}
