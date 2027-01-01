import { loadProviderOwnership } from '../providerOwnership.ts';
import type { DashboardExplorerTab } from '../../types/entities.ts';
import type {
  ExplorerDataset,
  ExplorerDatasetLoader,
  ExplorerLoaderContext,
} from './explorerCore.ts';
import { loadAgencyLineageExplorer } from './datasets/agencyLineageExplorer.ts';
import { loadBillDiffsExplorer } from './datasets/billDiffsExplorer.ts';
import { loadBudgetExplorer } from './datasets/budgetExplorer.ts';
import { loadCatalogIntegrityExplorer } from './datasets/catalogIntegrityExplorer.ts';
import { loadContractingAtlasExplorer } from './datasets/contractingAtlasExplorer.ts';
import { loadCorporateDistressExplorer } from './datasets/corporateDistressExplorer.ts';
import { INSIDER_TRADES_TAB, loadInsiderTradesExplorer } from './datasets/insiderTradesExplorer.ts';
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
import { loadSecEnforcementExplorer } from './datasets/secEnforcementExplorer.ts';
import { loadTelecomIndependentExplorer } from './datasets/telecomIndependentExplorer.ts';
import { loadThreeBranchTradingExplorer } from './datasets/threeBranchTradingExplorer.ts';
import { loadTopicAtlasExplorer } from './datasets/topicAtlasExplorer.ts';
import { loadUsdaFarmFoodExplorer } from './datasets/usdaFarmFoodExplorer.ts';
import { loadUsdaFoodHousingExplorer } from './datasets/usdaFoodHousingExplorer.ts';

function pickTab(
  tabs: DashboardExplorerTab[],
  requested: string | undefined,
  fallback: string
): string {
  return requested && tabs.some((t) => t.id === requested) ? requested : fallback;
}

function withMergedTabs(
  dataset: ExplorerDataset,
  tabs: DashboardExplorerTab[],
  activeTab: string,
  title: string
): ExplorerDataset {
  return {
    ...dataset,
    title,
    tabs: tabs.length > 1 ? tabs : undefined,
    activeTab,
  };
}

export const LOBBYING_AND_OUTSIDE_SPENDING_TABS: DashboardExplorerTab[] = [
  { id: 'issues', label: 'Lobbying by policy issue', sourceTable: 'lobbying_issue_financial_observations' },
  { id: 'spenders', label: 'FEC outside spenders', sourceTable: 'fec_independent_expenditures' },
  { id: 'fec', label: 'FEC legal matters', sourceTable: 'fec_legal_matters' },
  { id: 'ld203', label: 'Lobbyist convictions', sourceTable: 'lobbying_conviction_disclosures' },
];

async function loadLobbyingAndOutsideSpendingExplorer(
  ctx: ExplorerLoaderContext
): Promise<ExplorerDataset> {
  const activeTab = pickTab(LOBBYING_AND_OUTSIDE_SPENDING_TABS, ctx.requestedTab, 'issues');
  const dataset =
    activeTab === 'fec' || activeTab === 'ld203'
      ? await loadFecFaraEnforcementExplorer({ ...ctx, requestedTab: activeTab })
      : await loadMoneyInfluenceExplorer({ ...ctx, requestedTab: activeTab });
  return withMergedTabs(
    dataset,
    LOBBYING_AND_OUTSIDE_SPENDING_TABS,
    activeTab,
    'Lobbying, outside spending and election law cases'
  );
}

const CAMPAIGN_COMMITTEES_TABS: DashboardExplorerTab[] = [
  { id: 'committees', label: 'FEC committees', sourceTable: 'fec_committees' },
  { id: 'orgs', label: 'IRS 527 organizations', sourceTable: 'irs527_form8871' },
  { id: 'contributions', label: 'Donations to 527 groups', sourceTable: 'irs527_contributions' },
  { id: 'expenditures', label: 'Spending by 527 groups', sourceTable: 'irs527_expenditures' },
];

async function loadCampaignCommitteesExplorer(
  ctx: ExplorerLoaderContext
): Promise<ExplorerDataset> {
  const activeTab = pickTab(CAMPAIGN_COMMITTEES_TABS, ctx.requestedTab, 'committees');
  const dataset =
    activeTab === 'committees'
      ? await loadJfcCoalitionsExplorer({ ...ctx, requestedTab: undefined })
      : await loadNonprofitGrantFlowExplorer({ ...ctx, requestedTab: activeTab });
  return withMergedTabs(
    dataset,
    CAMPAIGN_COMMITTEES_TABS,
    activeTab,
    'Campaign committees, PACs and Section 527 groups'
  );
}

export const COMPANY_OWNERSHIP_TABS: DashboardExplorerTab[] = [
  { id: 'ownership', label: 'Parent companies & PACs', sourceTable: 'spicyentities.projected_relationships' },
  { id: 'interlocks', label: '10% owners & board seats', sourceTable: 'spicyentities.projected_relationships' },
];

async function loadCompanyOwnershipExplorer(
  ctx: ExplorerLoaderContext
): Promise<ExplorerDataset> {
  const activeTab = pickTab(COMPANY_OWNERSHIP_TABS, ctx.requestedTab, 'ownership');
  const dataset =
    activeTab === 'interlocks'
      ? await loadOwnershipInterlocksExplorer()
      : await loadCorporateShadowExplorer();
  return withMergedTabs(
    dataset,
    COMPANY_OWNERSHIP_TABS,
    activeTab,
    'Company owners, boards and connected PACs'
  );
}

export const SEC_CORPORATE_TABS: DashboardExplorerTab[] = [
  { id: 'sec', label: 'Newest reports', sourceTable: 'sec_filings' },
  { id: 'facts', label: 'Yearly results', sourceTable: 'sec_reported_facts' },
  INSIDER_TRADES_TAB,
];

async function loadSecCorporateReportsExplorer(
  ctx: ExplorerLoaderContext
): Promise<ExplorerDataset> {
  const activeTab = pickTab(SEC_CORPORATE_TABS, ctx.requestedTab, 'sec');
  const dataset =
    activeTab === INSIDER_TRADES_TAB.id
      ? await loadInsiderTradesExplorer(ctx)
      : await loadCorporateDistressExplorer({ ...ctx, requestedTab: activeTab });
  return withMergedTabs(
    dataset,
    SEC_CORPORATE_TABS,
    activeTab,
    'Company reports to the SEC and insider trades'
  );
}

async function loadBankruptcyFilingsExplorer(
  ctx: ExplorerLoaderContext
): Promise<ExplorerDataset> {
  const dataset = await loadCorporateDistressExplorer({ ...ctx, requestedTab: 'bankruptcy' });
  return { ...dataset, tabs: undefined };
}

export const OFFICIAL_DISCLOSURES_TABS: DashboardExplorerTab[] = [
  { id: 'senate', label: 'Senate stock trades', sourceTable: 'senate_disclosure_transactions' },
  { id: 'house', label: 'House stock trades', sourceTable: 'house_disclosure_transactions' },
  { id: 'executive', label: 'Executive branch trades', sourceTable: 'executive_disclosure_transactions' },
  { id: 'reimbursements', label: 'Judge travel reimbursements', sourceTable: 'court_financial_disclosure_reimbursements' },
  { id: 'gifts', label: 'Gifts to judges', sourceTable: 'court_financial_disclosure_gifts' },
];

async function loadOfficialFinancialDisclosuresExplorer(
  ctx: ExplorerLoaderContext
): Promise<ExplorerDataset> {
  const activeTab = pickTab(OFFICIAL_DISCLOSURES_TABS, ctx.requestedTab, 'senate');
  const dataset =
    activeTab === 'reimbursements' || activeTab === 'gifts'
      ? await loadJudicialRecusalExplorer({ ...ctx, requestedTab: activeTab })
      : await loadThreeBranchTradingExplorer({ ...ctx, requestedTab: activeTab });
  return withMergedTabs(
    dataset,
    OFFICIAL_DISCLOSURES_TABS,
    activeTab,
    'Trades, gifts and trips officials reported'
  );
}

export const FORMER_OFFICIALS_TABS: DashboardExplorerTab[] = [
  { id: 'former', label: 'Former officials', sourceTable: 'spicyentities.projected_relationships' },
  { id: 'relationship-conflict', label: 'Records that disagree', sourceTable: 'spicyentities.projected_relationships' },
];

async function loadFormerOfficialsExplorer(
  ctx: ExplorerLoaderContext
): Promise<ExplorerDataset> {
  const activeTab = pickTab(FORMER_OFFICIALS_TABS, ctx.requestedTab, 'former');
  const dataset =
    activeTab === 'former'
      ? await loadRevolvingDoorExplorer({ ...ctx, requestedTab: 'former' })
      : await loadPreFlaggedConflictsExplorer();
  return withMergedTabs(
    dataset,
    FORMER_OFFICIALS_TABS,
    activeTab,
    'Former officials, and facts sources disagree on'
  );
}

export const HEARINGS_AND_WITNESSES_TABS: DashboardExplorerTab[] = [
  { id: 'hearings', label: 'Committee hearings', sourceTable: 'hearing_transcripts' },
  { id: 'witnesses', label: 'Congressional witnesses', sourceTable: 'spicyentities.projected_relationships' },
];

async function loadHearingsAndWitnessesExplorer(
  ctx: ExplorerLoaderContext
): Promise<ExplorerDataset> {
  const activeTab = pickTab(HEARINGS_AND_WITNESSES_TABS, ctx.requestedTab, 'hearings');
  const dataset =
    activeTab === 'witnesses'
      ? await loadRevolvingDoorExplorer({ ...ctx, requestedTab: 'witnesses' })
      : await loadHearingIntelligenceExplorer({ ...ctx, requestedTab: undefined });
  return withMergedTabs(
    dataset,
    HEARINGS_AND_WITNESSES_TABS,
    activeTab,
    'Hearings and the witnesses who spoke'
  );
}

export const CANONICAL_EXPLORER_REGISTRY: Record<string, ExplorerDatasetLoader> = {
  // 1. Budget & spending (4)
  'federal-budget': loadBudgetExplorer,
  'awards-and-leases': loadContractingAtlasExplorer,
  'house-office-spending': loadOfficeSpendingExplorer,
  'farm-subsidies-and-food-access': loadUsdaFarmFoodExplorer,
  // 2. Elections & lobbying (3)
  'lobbying-and-outside-spending': loadLobbyingAndOutsideSpendingExplorer,
  'campaign-committees-and-groups': loadCampaignCommitteesExplorer,
  'foreign-agent-registrations': loadForeignFootprintExplorer,
  // 3. Companies & ownership (6)
  'healthcare-provider-ownership': loadProviderOwnership,
  'company-ownership-and-boards': loadCompanyOwnershipExplorer,
  'sec-corporate-reports': loadSecCorporateReportsExplorer,
  'sec-enforcement-actions': loadSecEnforcementExplorer,
  'bankruptcy-filings': loadBankruptcyFilingsExplorer,
  'food-chain-and-rural-housing': loadUsdaFoodHousingExplorer,
  // 4. Ethics & disclosures (2)
  'official-financial-disclosures': loadOfficialFinancialDisclosuresExplorer,
  'former-officials-and-data-flags': loadFormerOfficialsExplorer,
  // 5. Congress & laws (5)
  'hearings-and-witnesses': loadHearingsAndWitnessesExplorer,
  'scorecards-and-votes': loadScorecardsExplorer,
  'bill-version-changes': loadBillDiffsExplorer,
  'popular-acts-and-us-code': loadPopularActChurnExplorer,
  'executive-orders-and-statements': loadExecLegFrictionExplorer,
  // 6. Agencies, rules & health care (6)
  'federal-rulemaking': loadRulemakingExplorer,
  'fcc-filings': loadTelecomIndependentExplorer,
  'gao-recommendations': loadGaoOversightExplorer,
  'medicare-medicaid-drugs': loadHealthcareExplorer,
  'clinician-industry-payments': loadProviderIntegrityExplorer,
  'agency-history': loadAgencyLineageExplorer,
  // 7. Courts & reference (4)
  'supreme-court-cases': loadJudiciaryPrecedentExplorer,
  'agency-court-challenges': loadLoperBrightRiskExplorer,
  'policy-topic-vocabularies': loadTopicAtlasExplorer,
  'identifier-verification': loadCatalogIntegrityExplorer,
};
