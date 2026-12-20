import { loadBudgetInsight } from './budgetInsight.ts';
import type { CoreInsightId, CoreInsightLoader } from './coreTypes.ts';
import { loadHealthcareInsight } from './healthcareInsight.ts';
import { loadMoneyInsight } from './moneyInsight.ts';
import { loadRevolvingDoorInsight } from './revolvingDoorInsight.ts';
import { loadRulemakingInsight } from './rulemakingInsight.ts';
import { loadScorecardsInsight } from './scorecardsInsight.ts';

/**
 * Exhaustive compile-time registry of all 6 core live insights.
 * Adding a CoreInsightId without a loader is a type error.
 */
export const CORE_INSIGHT_REGISTRY: Record<CoreInsightId, CoreInsightLoader> = {
  'insight-budget': loadBudgetInsight,
  'insight-money-influence': loadMoneyInsight,
  'insight-rulemaking': loadRulemakingInsight,
  'insight-healthcare': loadHealthcareInsight,
  'insight-revolving-door': loadRevolvingDoorInsight,
  'insight-scorecards': loadScorecardsInsight,
};
