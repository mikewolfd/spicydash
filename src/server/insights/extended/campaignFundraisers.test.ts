import assert from 'node:assert/strict';
import test from 'node:test';
import { DASHBOARD_DIRECTORY_BY_ID } from '../../../data/dashboardDirectory.ts';
import { transformCampaignFundraisers } from './campaignFundraisers.ts';

const profile = (overrides: Record<string, unknown>) => ({
  entity_id: 'S6TX00001', entity_kind: 'candidate', entity_name: 'TALARICO, JAMES', source_cycle: 2026,
  receipts: 100, disbursements: 60, cash_on_hand: 40, period_end: '2026-09-30', ...overrides,
});

test('ranks candidates of the newest cycle once each, and leaves committees out', () => {
  const base = DASHBOARD_DIRECTORY_BY_ID.get('insight-campaign-fundraisers');
  assert.ok(base);
  const out = transformCampaignFundraisers(
    base, 'r1', 'Dec 22, 2026',
    [
      profile({ receipts: 90, period_end: '2026-06-30' }),
      profile({ period_end: '2026-12-31' }),
      profile({ entity_id: 'S4GA00001', entity_name: 'OSSOFF, JON', receipts: 70, disbursements: null }),
      profile({ entity_id: 'H0AA00001', entity_name: 'NOBODY, ANN', receipts: 0 }),
      profile({ entity_id: 'S0OLD0001', entity_name: 'OLD, CYCLE', receipts: 900, source_cycle: 2024 }),
      profile({ entity_id: 'C00401224', entity_kind: 'committee', entity_name: 'ACTBLUE', receipts: 5000 }),
    ],
    { races: new Map([['S6TX00001', 'U.S. Senate, TX, 2026']]), nameOf: () => undefined, destinationOf: () => ({ kind: 'none' }) },
    '2026-12-23'
  );
  assert.equal(out.cardHeadline, 'James Talarico (U.S. Senate, TX, 2026) raised $100, the most of any federal candidate in the 2026 election cycle');
  assert.deepEqual(out.stats.map((s) => s.numericValue), [170, 2]);
  assert.deepEqual(
    out.tables[0].rows.map((r) => [r.cells.candidate, r.cells.raised, r.cells.spent, r.cells.through]),
    [
      ['James Talarico', '$100', '$60', '2026-12-23'],
      ['Jon Ossoff', '$70', 'Not reported', '2026-09-30'],
      ['Ann Nobody', '$0', '$60', '2026-09-30'],
    ]
  );
});
