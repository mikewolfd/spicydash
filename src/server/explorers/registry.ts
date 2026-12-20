import type { ExplorerDashboardId, ExplorerDatasetLoader } from './explorerCore.ts';
import { loadAgencyLineageExplorer } from './datasets/agencyLineageExplorer.ts';
import { loadBillDiffsExplorer } from './datasets/billDiffsExplorer.ts';
import { loadBudgetExplorer } from './datasets/budgetExplorer.ts';
import { loadCatalogIntegrityExplorer } from './datasets/catalogIntegrityExplorer.ts';
import { loadContractingAtlasExplorer } from './datasets/contractingAtlasExplorer.ts';
import { loadCorporateDistressExplorer } from './datasets/corporateDistressExplorer.ts';
import { loadCorporateShadowExplorer } from './datasets/corporateShadowExplorer.ts';
import { loadExecLegFrictionExplorer } from './datasets/execLegFrictionExplorer.ts';
import { loadFecFaraEnforcementExplorer } from './datasets/fecFaraEnforcementExplorer.ts';
import { loadForeignFootprintExplorer } from './datasets/foreignFootprintExplorer.ts';
import { loadGaoOversightExplorer } from './datasets/gaoOversightExplorer.ts';
import { loadHealthcareExplorer } from './datasets/healthcareExplorer.ts';
import { loadHearingIntelligenceExplorer } from './datasets/hearingIntelligenceExplorer.ts';
import { loadJfcCoalitionsExplorer } from './datasets/jfcCoalitionsExplorer.ts';
import { loadJudicialRecusalExplorer } from './datasets/judicialRecusalExplorer.ts';
import { loadJudiciaryPrecedentExplorer } from './datasets/judiciaryPrecedentExplorer.ts';
import { loadLoperBrightRiskExplorer } from './datasets/loperBrightRiskExplorer.ts';
import { loadMoneyInfluenceExplorer } from './datasets/moneyInfluenceExplorer.ts';
import { loadNonprofitGrantFlowExplorer } from './datasets/nonprofitGrantFlowExplorer.ts';
import { loadOfficeSpendingExplorer } from './datasets/officeSpendingExplorer.ts';
import { loadOwnershipInterlocksExplorer } from './datasets/ownershipInterlocksExplorer.ts';
import { loadPopularActChurnExplorer } from './datasets/popularActChurnExplorer.ts';
import { loadPreFlaggedConflictsExplorer } from './datasets/preFlaggedConflictsExplorer.ts';
import { loadProviderIntegrityExplorer } from './datasets/providerIntegrityExplorer.ts';
import { loadRevolvingDoorExplorer } from './datasets/revolvingDoorExplorer.ts';
import { loadRulemakingExplorer } from './datasets/rulemakingExplorer.ts';
import { loadScorecardsExplorer } from './datasets/scorecardsExplorer.ts';
import { loadTelecomIndependentExplorer } from './datasets/telecomIndependentExplorer.ts';
import { loadThreeBranchTradingExplorer } from './datasets/threeBranchTradingExplorer.ts';
import { loadTopicAtlasExplorer } from './datasets/topicAtlasExplorer.ts';

export const EXPLORER_REGISTRY: Record<ExplorerDashboardId, ExplorerDatasetLoader> = {
  'insight-budget': loadBudgetExplorer,
  'insight-contracting-atlas': loadContractingAtlasExplorer,
  'insight-office-spending': loadOfficeSpendingExplorer,
  'insight-money-influence': loadMoneyInfluenceExplorer,
  'insight-corporate-shadow-footprint': loadCorporateShadowExplorer,
  'insight-ownership-interlocks': loadOwnershipInterlocksExplorer,
  'insight-nonprofit-grant-flow': loadNonprofitGrantFlowExplorer,
  'insight-jfc-coalitions': loadJfcCoalitionsExplorer,
  'insight-fec-fara-enforcement': loadFecFaraEnforcementExplorer,
  'insight-three-branch-trading': loadThreeBranchTradingExplorer,
  'insight-judicial-recusal': loadJudicialRecusalExplorer,
  'insight-foreign-footprint': loadForeignFootprintExplorer,
  'insight-revolving-door': loadRevolvingDoorExplorer,
  'insight-pre-flagged-conflicts': loadPreFlaggedConflictsExplorer,
  'insight-bill-diffs': loadBillDiffsExplorer,
  'insight-scorecards': loadScorecardsExplorer,
  'insight-hearing-intelligence': loadHearingIntelligenceExplorer,
  'insight-exec-leg-friction': loadExecLegFrictionExplorer,
  'insight-popular-act-churn': loadPopularActChurnExplorer,
  'insight-rulemaking': loadRulemakingExplorer,
  'insight-loper-bright-risk': loadLoperBrightRiskExplorer,
  'insight-telecom-independent': loadTelecomIndependentExplorer,
  'insight-gao-oversight': loadGaoOversightExplorer,
  'insight-healthcare': loadHealthcareExplorer,
  'insight-provider-integrity': loadProviderIntegrityExplorer,
  'insight-judiciary-precedent': loadJudiciaryPrecedentExplorer,
  'insight-corporate-distress': loadCorporateDistressExplorer,
  'insight-agency-lineage': loadAgencyLineageExplorer,
  'insight-catalog-integrity': loadCatalogIntegrityExplorer,
  'insight-topic-atlas': loadTopicAtlasExplorer,
};
