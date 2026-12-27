import type { InsightDashboard } from '../../../types/entities.ts';
import {
  describeCoverage,
  readBoundedParquetSlice,
  type ExtendedManifestView,
} from '../../core/parquetSlice.ts';
import { DashboardSources } from '../../dashboardSources.ts';
import { logDegradedRead } from '../../logger.ts';
import { buildBillDiffsInsight } from './billDiffs.ts';
import { buildCampaignFundraisersInsight } from './campaignFundraisers.ts';
import { buildContractingAtlasInsight } from './contractingAtlas.ts';
import { buildCorporateDistressInsight } from './corporateDistress.ts';
import { buildExecLegFrictionInsight } from './execLegFriction.ts';
import type {
  ExtendedInsightBuilder,
  ExtendedInsightContext,
  ExtendedLiveInsightId,
} from './extendedHelpers.ts';
import { buildFecFaraEnforcementInsight } from './fecFaraEnforcement.ts';
import { buildForeignFootprintInsight } from './foreignFootprint.ts';
import { buildGaoOversightInsight } from './gaoOversight.ts';
import { buildJudicialRecusalInsight } from './judicialRecusal.ts';
import { buildJudiciaryPrecedentInsight } from './judiciaryPrecedent.ts';
import { buildLoperBrightRiskInsight } from './loperBrightRisk.ts';
import { buildNonprofitGrantFlowInsight } from './nonprofitGrantFlow.ts';
import { buildOfficeSpendingInsight } from './officeSpending.ts';
import { buildProviderIntegrityInsight } from './providerIntegrity.ts';
import { buildSecEnforcementInsight } from './secEnforcement.ts';
import { buildTelecomIndependentInsight } from './telecomIndependent.ts';
import { buildThreeBranchTradingInsight } from './threeBranchTrading.ts';

/**
 * Exhaustive compile-time registry of all extended live insights.
 * Adding an ExtendedLiveInsightId without registering a builder is a compile error.
 */
export const EXTENDED_INSIGHT_REGISTRY: Record<
  ExtendedLiveInsightId,
  ExtendedInsightBuilder
> = {
  'insight-contracting-atlas': buildContractingAtlasInsight,
  'insight-office-spending': buildOfficeSpendingInsight,
  'insight-foreign-footprint': buildForeignFootprintInsight,
  'insight-campaign-fundraisers': buildCampaignFundraisersInsight,
  'insight-nonprofit-grant-flow': buildNonprofitGrantFlowInsight,
  'insight-fec-fara-enforcement': buildFecFaraEnforcementInsight,
  'insight-three-branch-trading': buildThreeBranchTradingInsight,
  'insight-judicial-recusal': buildJudicialRecusalInsight,
  'insight-bill-diffs': buildBillDiffsInsight,
  'insight-exec-leg-friction': buildExecLegFrictionInsight,
  'insight-loper-bright-risk': buildLoperBrightRiskInsight,
  'insight-telecom-independent': buildTelecomIndependentInsight,
  'insight-gao-oversight': buildGaoOversightInsight,
  'insight-provider-integrity': buildProviderIntegrityInsight,
  'insight-judiciary-precedent': buildJudiciaryPrecedentInsight,
  'insight-corporate-distress': buildCorporateDistressInsight,
  'insight-sec-enforcement': buildSecEnforcementInsight,
};

const CEILING_WARNING_SHARE = 0.8;

/**
 * Logs a table that is close to its limit, so that the limit can be raised before the
 * table outgrows it and the dashboard stops loading. Returns whether it warned.
 */
export function warnNearCeiling(table: string, rows: number, ceiling: number): boolean {
  if (rows <= ceiling * CEILING_WARNING_SHARE) return false;
  logDegradedRead(
    'extended-insights',
    table,
    new Error(
      `${table} has ${rows} rows, ${Math.round((rows / ceiling) * 100)}% of its ${ceiling}-row limit`
    )
  );
  return true;
}

/**
 * Builds any of the extended live insight dashboards directly from live DDK Parquet tables.
 * Throws cleanly on upstream failure so the server returns an explicit error with zero fallback data.
 */
export async function buildExtendedLiveInsight(
  base: InsightDashboard,
  manifest: ExtendedManifestView,
  sources = new DashboardSources()
): Promise<InsightDashboard> {
  const builder =
    EXTENDED_INSIGHT_REGISTRY[base.id as ExtendedLiveInsightId];
  if (!builder) {
    throw new Error(`No extended live builder registered for ${base.id}`);
  }

  // A count, a complete ranking and a file preview are different operations.
  // Keep an explicit ceiling for each scan. A larger release must never turn a
  // ranking into an unlabelled sample or a count into a file download.
  const countedTables: string[] = [];
  const ctx: ExtendedInsightContext = {
    base,
    manifest,
    sources,
    releaseId: manifest.releaseId,
    updatedDate: manifest.updatedDate,
    count: (table: string) => {
      const totalRows = manifest.tableRowCounts[table];
      if (totalRows == null) throw new Error(`Missing catalog count for ${table}`);
      countedTables.push(table);
      return { totalRows };
    },
    read: async (table: string, columns: string[], ceiling: number) => {
      const size = manifest.tableRowCounts[table];
      if (size > ceiling) {
        throw new Error(
          `${table} exceeds the full-table limit of ${ceiling} rows`
        );
      }
      warnNearCeiling(table, size, ceiling);
      sources.reserve(table);
      const result = await readBoundedParquetSlice(
        manifest,
        table,
        columns,
        ceiling,
        ceiling
      );
      sources.add(table, describeCoverage(table, result, size));
      return result;
    },
  };

  const insight = await builder(ctx);
  // Listed after the tables that were read, which are the page's main sources.
  for (const table of countedTables) sources.count(table, manifest.tableRowCounts);
  return insight;
}
