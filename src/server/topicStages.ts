/** Plain words for the stages the bill records use. */
const STAGE_LABELS: Readonly<Record<string, string>> = {
  introduced: 'Introduced',
  committee: 'In committee',
  calendared: 'Waiting for a floor vote',
  passed_chamber: 'Passed one chamber',
  other_chamber: 'Before the second chamber',
  passed_both: 'Passed both chambers',
  conference: 'In conference',
  cleared: 'Finished in Congress',
  presented: 'Sent to the President',
  law: 'Became law',
  vetoed: 'Vetoed',
  failed: 'Failed a vote',
};

export function formatBillStage(stage: string): string {
  return STAGE_LABELS[stage] ?? 'Stage not reported';
}
