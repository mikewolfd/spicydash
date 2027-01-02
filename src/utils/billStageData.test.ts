import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { buildBillLineageStages } from '../server/dossiers/archetypes/billStageData.ts';

describe('buildBillLineageStages (ss-ht23)', () => {
  it('builds a 5-stage legislative progression with exact dates and accurate current/complete/upcoming states', () => {
    const stages = buildBillLineageStages({
      matchedBill: { introduced_date: '2025-05-12', signed_date: '' },
      actions: [
        { action_date: '2025-05-12', action_type: 'IntroReferral', action_text: 'Introduced in House' },
        { action_date: '2025-06-18', action_type: 'Committee', action_text: 'Ordered to be reported by committee.' },
        { action_date: '2025-07-09', action_type: 'Floor', action_text: 'Passed House by roll call vote.' },
      ],
    });
    assert.equal(stages.length, 5);
    assert.equal(stages[0]?.date, '2025-05-12');
    assert.equal(stages[0]?.status, 'complete');
    assert.equal(stages[1]?.date, '2025-06-18');
    assert.equal(stages[1]?.status, 'complete');
    assert.equal(stages[2]?.date, '2025-07-09');
    assert.equal(stages[2]?.status, 'current');
    assert.equal(stages[3]?.status, 'upcoming');
    assert.equal(stages[4]?.status, 'upcoming');
    assert.equal(stages[4]?.date, undefined);
  });
});
