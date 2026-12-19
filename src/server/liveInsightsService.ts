import { DashboardSources, withCardFigures } from './dashboardSources.ts';
import { warnEmpty } from './logger.ts';
import {
  assertAllowedCatalogUrl,
  getLiveManifest,
  readParquetTable,
  type CatalogManifestCache,
} from './manifestService.ts';
import { TtlCache } from '../utils/ttlCache.ts';
import { CORE_INSIGHT_IDS, DASHBOARD_DIRECTORY_30, DASHBOARD_DIRECTORY_BY_ID as BASE_BY_ID } from '../data/dashboardDirectory.ts';
import type { InsightDashboard } from '../types/civic.ts';
import {
  getMultiCatalogData,
  getHydratedExpandedInsights,
  getWitnessAppearanceDecisions,
} from './multiCatalogGraphService.ts';
import {
  EXTENDED_LIVE_INSIGHT_IDS,
  buildExtendedLiveInsight,
} from './extendedLiveInsights.ts';
import {
  buildBudgetInsight,
  buildHealthcareInsight,
  buildMoneyInsight,
  buildRulemakingInsight,
  buildRevolvingDoorInsight,
  buildScorecardsInsight,
} from './insightBuilders.ts';
import type {
  AgencyLifecycleStatRow,
  CboCostEstimateRow,
  CboEvalActualRow,
  CboHistoricalBudgetRow,
  CmsMedicaidRow,
  CmsPartBRow,
  CmsPartDRow,
  FecOutsideProfileRow,
  FecOutsideSpenderRow,
  HospitalCostReportRow,
  HospitalMeasureRow,
  HouseDisclosureReportRow,
  LiveBuildContext,
  LobbyIssueRow,
  LobbyQuarterlyRow,
  MemberRow,
  OiraMeetingRow,
  OiraReviewRow,
  ScorecardComparisonRow,
  ScorecardLinkRow,
  ScorecardMetaRow,
  ScorecardPublisherRow,
  ScorecardRatingRow,
  SenateDisclosureTxRow,
  TreasuryDebtRow,
} from './insightBuilders.ts';


const CACHE_TTL_MS = 15 * 60 * 1000;
const REFRESH_COOLDOWN_MS = 30 * 1000;

export { assertAllowedCatalogUrl, getLiveManifest, type CatalogManifestCache };

export interface LiveInsightsEnvelope {
  releaseId: string;
  computedAt: string;
  source: 'live' | 'partial';
  insights: InsightDashboard[];
  failedIds?: string[];
}

const insightStore = new TtlCache<InsightDashboard>({
  ttlMs: CACHE_TTL_MS,
  maxEntries: 64,
});
let lastManualRefreshAt = 0;

export function isValidInsightId(id: string): boolean {
  return BASE_BY_ID.has(id);
}

async function computeSingleInsight(
  insightId: string,
  manifest: CatalogManifestCache,
  sources: DashboardSources
): Promise<InsightDashboard> {
  const read = <T>(table: string, columns: string[]) => {
    sources.add(table, 'All ' + manifest.tableRowCounts[table].toLocaleString('en-US') + ' rows available for analysis');
    return readParquetTable<T>(manifest, table, columns);
  };
  const base = BASE_BY_ID.get(insightId);
  if (!base) {
    throw new Error(`Unknown insight ID: ${insightId}`);
  }
  const ctx: LiveBuildContext = {
    releaseId: manifest.releaseId,
    releaseShortId: manifest.releaseShortId,
    updatedDate: manifest.updatedDate,
    tableRowCounts: manifest.tableRowCounts,
  };

  switch (insightId) {
    case 'insight-budget': {
      const [historicalBudget, evalActuals, debtObs, costEstimates] =
        await Promise.all([
          read<CboHistoricalBudgetRow>('cbo_historical_budget',
            ['vintage', 'date', 'variable', 'value', 'unit', 'category']
          ),
          read<CboEvalActualRow>('cbo_eval_actuals', [
            'component',
            'category',
            'subcategory',
            'fiscal_year',
            'actual_value_billions',
            'gdp_billions',
          ]),
          read<TreasuryDebtRow>('treasury_debt_observations',
            ['record_date', 'total_debt_usd', 'public_debt_usd']
          ),
          read<CboCostEstimateRow>('cbo_cost_estimates', [
            'bill_id',
            'congress',
            'pub_date',
            'title',
            'description',
            'report_citation_count',
          ]),
        ]);
      return buildBudgetInsight(
        base,
        evalActuals,
        debtObs,
        costEstimates,
        ctx,
        historicalBudget
      );
    }

    case 'insight-money-influence': {
      const [lobbyQuarterly, lobbyIssues, outsideSpenders, outsideProfiles] =
        await Promise.all([
          read<LobbyQuarterlyRow>('lobbying_quarterly_profiles', [
            'client_name',
            'registrant_name',
            'filing_year',
            'selection_status',
            'income',
            'expenses',
          ]),
          read<LobbyIssueRow>('lobbying_issue_financial_observations',
            ['issue_code', 'income', 'expenses', 'period_start']
          ),
          read<FecOutsideSpenderRow>('fec_outside_spending_spenders',
            ['spender_name', 'candidate_name', 'support_oppose', 'total', 'source_cycle']
          ),
          read<FecOutsideProfileRow>('fec_outside_spending_profiles',
            ['candidate_id', 'candidate_name', 'support_oppose', 'total', 'source_cycle']
          ),
        ]);
      return buildMoneyInsight(
        base,
        lobbyQuarterly,
        lobbyIssues,
        outsideSpenders,
        sources.count('irs527_eains', manifest.tableRowCounts),
        sources.count('org_committee_links', manifest.tableRowCounts),
        ctx,
        outsideProfiles
      );
    }

    case 'insight-rulemaking': {
      const [oiraReviews, oiraMeetings, lifecycleStats, agencies] = await Promise.all([
        read<OiraReviewRow>('oira_reviews', [
          'rin',
          'agency_code',
          'agency_name',
          'title',
          'stage',
          'review_status',
          'received_date',
          'review_days',
          'economically_significant',
          'major',
        ]),
        read<OiraMeetingRow>('oira_meetings', ['meeting_status', 'meeting_date']),
        read<AgencyLifecycleStatRow>('agency_lifecycle_stats', [
          'agency_code',
          'stratum',
          'rules',
          'finals',
          'median_days',
        ]),
        getMultiCatalogData().then(data => data.agencies).catch(warnEmpty('liveInsightsService', 'agencies')),
      ]);
      if (agencies.length) sources.add('refspec.agency-registry-organizations', 'Agency names for review records');
      return buildRulemakingInsight(
        base,
        oiraReviews,
        oiraMeetings,
        lifecycleStats,
        sources.count('comment_periods', manifest.tableRowCounts),
        ctx, agencies
      );
    }

    case 'insight-healthcare': {
      const [partD, partB, medicaid, hospitalReports, hospitalMeasures] =
        await Promise.all([
          read<CmsPartDRow>('cms_part_d_drug_spending', [
            'benefit_year',
            'brand_name',
            'generic_name',
            'manufacturer_name',
            'aggregation_level',
            'total_spending_usd',
            'beneficiaries',
            'spending_per_beneficiary_usd',
          ]),
          read<CmsPartBRow>('cms_part_b_drug_spending', [
            'benefit_year',
            'brand_name',
            'generic_name',
            'hcpcs_code',
            'total_spending_usd',
            'beneficiaries',
            'spending_per_beneficiary_usd',
          ]),
          read<CmsMedicaidRow>('cms_medicaid_drug_spending', [
            'benefit_year',
            'brand_name',
            'generic_name',
            'aggregation_level',
            'total_spending_usd',
          ]),
          read<HospitalCostReportRow>('hospital_cost_reports', [
            'ccn',
            'cohort_year',
          ]),
          read<HospitalMeasureRow>('hospital_cost_report_measures',
            ['ccn', 'measure', 'value']
          ),
        ]);
      return buildHealthcareInsight(
        base,
        partD,
        partB,
        medicaid,
        hospitalReports,
        hospitalMeasures,
        sources.count('cms_open_payments_summaries', manifest.tableRowCounts),
        sources.count('sam_exclusion_observations', manifest.tableRowCounts),
        ctx
      );
    }

    case 'insight-revolving-door': {
      sources.add('spicyentities.witness-appearance-decisions', 'Witness and lobbyist match decisions');
      sources.add('congressional-tech.witnesses', 'Appearance records and hearing identifiers');
      const [witnessData, senateTx, houseReports] = await Promise.all([
        getWitnessAppearanceDecisions(),
        read<SenateDisclosureTxRow>('senate_disclosure_transactions',
          [
            'filing_year',
            'transaction_date',
            'owner',
            'ticker',
            'asset_name',
            'transaction_type',
            'amount_raw',
            'amount_lower_usd',
            'amount_upper_usd',
          ]
        ),
        read<HouseDisclosureReportRow>('house_disclosure_reports',
          ['index_year', 'transaction_count', 'extraction_status']
        ),
      ]);
      return buildRevolvingDoorInsight(
        base,
        witnessData.rows,
        senateTx,
        houseReports,
        sources.count('court_financial_disclosures', manifest.tableRowCounts),
        {
          ...ctx,
          updatedDate: witnessData.asOfDate || ctx.updatedDate,
        }
      );
    }

    case 'insight-scorecards': {
      const [publishers, scorecards, ratings, links, comparisons, members] =
        await Promise.all([
          read<ScorecardPublisherRow>('scorecard_publishers', [
            'publisher_id',
            'name',
            'abbreviation',
          ]),
          read<ScorecardMetaRow>('scorecards', [
            'scorecard_id',
            'publisher_id',
            'publisher_name_text',
            'title',
            'congress_text',
            'year_text',
          ]),
          read<ScorecardRatingRow>('scorecard_member_ratings', [
            'scorecard_id',
            'metric_id',
            'publisher_member_key',
            'value_number',
          ]),
          read<ScorecardLinkRow>('scorecard_member_links', [
            'scorecard_id',
            'publisher_member_key',
            'bioguide_id',
            'resolution_status',
          ]),
          read<ScorecardComparisonRow>('scorecard_action_comparisons',
            ['scorecard_id', 'comparison_status', 'vote_id']
          ),
          read<MemberRow>('members', [
            'bioguide_id',
            'roster',
            'name_official_full',
            'name_first',
            'name_last',
            'current_term_type',
            'current_term_state',
            'current_term_party',
            'current_term_district',
          ]),
        ]);
      return buildScorecardsInsight(
        base,
        publishers,
        scorecards,
        ratings,
        links,
        comparisons,
        members,
        ctx
      );
    }

    default:
      return base;
  }
}

async function computeCachedLiveInsight(
  insightId: string,
  manifest: CatalogManifestCache,
  force: boolean
): Promise<InsightDashboard> {
  const base = BASE_BY_ID.get(insightId);
  if (!base) {
    throw new Error(`Unknown insight ID: ${insightId}`);
  }
  const requestKey = `${manifest.releaseId}:${insightId}`;
  return insightStore.getOrLoad(
    requestKey,
    async () => {
      const sources = new DashboardSources();
      const data = EXTENDED_LIVE_INSIGHT_IDS.has(insightId)
        ? await buildExtendedLiveInsight(base, manifest, sources)
        : await computeSingleInsight(insightId, manifest, sources);
      return withCardFigures({
        ...data,
        ddkTables: sources.describe(data),
        releaseId: manifest.releaseId,
        title: base.title,
        kicker: base.kicker,
      });
    },
    force
  );
}

export async function getLiveInsightById(
  insightId: string,
  allowForceRefresh = false
): Promise<{
  releaseId: string;
  computedAt: string;
  source: 'live';
  insight: InsightDashboard;
}> {
  const base = BASE_BY_ID.get(insightId);
  if (!base) throw new Error(`Unknown insight ID: ${insightId}`);

  const now = Date.now();
  const force =
    allowForceRefresh && now - lastManualRefreshAt >= REFRESH_COOLDOWN_MS;
  if (force) lastManualRefreshAt = now;

  // Multi-catalog graph insights (the 9 graph-hydrated dashboards)
  if (
    !CORE_INSIGHT_IDS.has(insightId) &&
    !EXTENDED_LIVE_INSIGHT_IDS.has(insightId)
  ) {
    const expanded = await getHydratedExpandedInsights();
    const found = expanded.find((item) => item.id === insightId);
    if (!found || found.dataSource !== 'live') {
      throw new Error(
        `Live catalog data is currently unavailable for "${base.title}".`
      );
    }
    return {
      releaseId: found.releaseId ?? '',
      computedAt: new Date().toISOString(),
      source: 'live',
      insight: found,
    };
  }

  const manifest = await getLiveManifest(force);
  const data = await computeCachedLiveInsight(insightId, manifest, force);
  return {
    releaseId: manifest.releaseId,
    computedAt: new Date().toISOString(),
    source: 'live',
    insight: data,
  };
}

export async function getAllLiveInsights(
  allowForceRefresh = false
): Promise<LiveInsightsEnvelope> {
  const now = Date.now();
  const force =
    allowForceRefresh && now - lastManualRefreshAt >= REFRESH_COOLDOWN_MS;
  if (force) lastManualRefreshAt = now;

  const [manifest, expandedGraphInsights] = await Promise.all([
    getLiveManifest(force),
    getHydratedExpandedInsights().catch(error => {
      console.warn('[live-insights] Cross-catalog dashboards unavailable', error);
      return [];
    }),
  ]);

  const liveGraphById = new Map<string, InsightDashboard>();
  for (const item of expandedGraphInsights) {
    if (item.dataSource === 'live' && !EXTENDED_LIVE_INSIGHT_IDS.has(item.id)) {
      liveGraphById.set(item.id, item);
    }
  }

  // Compute core 6 + extended 15 live Parquet insights in bounded batches of 3
  const parquetIds = [
    ...CORE_INSIGHT_IDS,
    ...Array.from(EXTENDED_LIVE_INSIGHT_IDS),
  ];

  const liveParquetById = new Map<string, InsightDashboard>();
  const failedIds: string[] = [];

  for (let i = 0; i < parquetIds.length; i += 3) {
    const batch = parquetIds.slice(i, i + 3);
    await Promise.all(
      batch.map(async (id) => {
        try {
          const data = await computeCachedLiveInsight(id, manifest, force);
          liveParquetById.set(id, data);
        } catch (err) {
          console.warn(`[live-insights] Live fetch failed for ${id}:`, err);
          failedIds.push(id);
        }
      })
    );
  }

  // Assemble all 30 insights in canonical order, including ONLY genuinely live results (zero static fallback!)
  const orderedLive: InsightDashboard[] = [];
  for (const base of DASHBOARD_DIRECTORY_30) {
    const fromParquet = liveParquetById.get(base.id);
    if (fromParquet) {
      orderedLive.push(fromParquet);
      continue;
    }
    const fromGraph = liveGraphById.get(base.id);
    if (fromGraph) {
      orderedLive.push(fromGraph);
      continue;
    }
    if (!failedIds.includes(base.id)) {
      failedIds.push(base.id);
    }
  }

  if (orderedLive.length === 0) {
    throw new Error(
      'Unable to reach the public DDK catalog to compute live insight dashboards.'
    );
  }

  return {
    releaseId: manifest.releaseId,
    computedAt: new Date().toISOString(),
    source: failedIds.length === 0 ? 'live' : 'partial',
    insights: orderedLive,
    failedIds: failedIds.length > 0 ? failedIds : undefined,
  };
}
