import assert from 'node:assert/strict';
import test from 'node:test';
import { DASHBOARD_DIRECTORY_BY_ID } from '../../../data/dashboardDirectory.ts';
import { pickStats } from '../insightStats.ts';
import { rankAwardRecipients } from './awardRecipients.ts';
import { transformContractingAtlas } from './contractingAtlas.ts';

const table = (rows: Record<string, unknown>[]) => ({ rows, totalRows: rows.length, sampled: false });

const RECIPIENTS = [
  { recipient_id: 'b97d-P', uei: 'ZFN2JJXBLZT3', name: 'LOCKHEED MARTIN CORP', recipient_level: 'P', total_award_amount: 50_595_762_148.03 },
  { recipient_id: 'c111-C', uei: 'CHILD0000001', name: 'SIKORSKY AIRCRAFT', recipient_level: 'C', total_award_amount: 9_000_000_000 },
  { recipient_id: '7fe0-R', uei: 'JE73CDQUAPA7', name: 'HEALTH CARE SERVICES, CALIFORNIA DEPARTMENT OF', recipient_level: 'R', total_award_amount: 119_145_576_445.83 },
  { recipient_id: 'd047-P', uei: 'U2H7U6AVDAM8', name: null, recipient_level: 'P', total_award_amount: 18_292_757_778.62 },
];

test('award totals never add a subsidiary to the parent that already includes it', () => {
  const ranking = rankAwardRecipients(RECIPIENTS);
  assert.equal(ranking.recipients.length, 3);
  assert.equal(Math.round(ranking.total), 188_034_096_372);
  assert.deepEqual(
    ranking.recipients.map((r) => r.name),
    ['California Department of Health Care Services', 'Lockheed Martin Corp.', 'Name not reported']
  );
});

test('the awards page leads with all agencies and labels the one-agency detail', () => {
  const base = DASHBOARD_DIRECTORY_BY_ID.get('insight-contracting-atlas');
  assert.ok(base);
  const awards = table([
    {
      recipient_name: 'Alaska Energy Authority',
      recipient_uei: 'F3N8ZSHJXUH8',
      awarding_agency_code: '513',
      raw_cells_json: JSON.stringify({ awarding_agency_name: 'Denali Commission' }),
      fiscal_year: 2025,
      federal_action_obligation: 15_430_000,
      award_key: 'A1',
    },
  ]);
  const leases = table([{ snapshot_date: '2026-11-06', state: 'CA', lease_expiration_date: '2030-01-01' }]);
  const out = transformContractingAtlas(base, 'r1', 'Dec 22, 2026', awards, leases, table(RECIPIENTS));

  assert.match(out.cardHeadline, /^California Department of Health Care Services was awarded \$119\.15B in federal money over the past 12 months/);
  assert.equal(out.stats[0].value, '$188.03B');
  assert.equal(out.stats[0].periodLabel, 'Past 12 months');
  assert.match(out.comparisonChart.subtitle, /catalog dated Dec 22, 2026/);
  assert.equal(out.comparisonChart.points[0].primaryValue, 119_145_576_445.83);
  assert.equal(out.comparisonChart.unit, 'usd');
  const [agency] = pickStats(out, ['net-awards']);
  assert.match(agency.label, /Denali Commission/);
  assert.match(agency.scopeNote ?? '', /One agency/);
  assert.match(out.tables.at(-1)?.title ?? '', /^One agency in detail/);
});
