import assert from 'node:assert/strict';
import test from 'node:test';
import { DASHBOARD_DIRECTORY_30 } from '../data/dashboardDirectory.ts';
import type { InsightDashboard } from '../types/entities.ts';
import { measuredCounts } from './dashboardSources.ts';
import { assembleDashboard, loadGraphParts, tryAssembleDashboard } from './liveInsightsService.ts';

function livePart(id: string, label: string, count: number): InsightDashboard {
  const base = DASHBOARD_DIRECTORY_30.find((entry) => entry.id === id);
  assert.ok(base, `Unknown source ${id}`);
  return {
    ...base,
    ...measuredCounts(label, label, 'source_table', [[label, count, label]]),
    dataSource: 'live',
    updatedDate: 'Dec 22, 2026',
    releaseId: 'e9cd512eb2df',
  };
}

const lobbying = livePart('insight-money-influence', 'Lobbying filings', 18331);
const fecMatters = livePart('insight-fec-fara-enforcement', 'FEC matters', 128);

test('a merged dashboard names the source that could not be loaded', () => {
  const partial = assembleDashboard(
    'lobbying-and-outside-spending',
    new Map([[lobbying.id, lobbying]])
  );
  assert.deepEqual(partial?.missingParts, ['FEC legal matters and lobbying disclosures']);
  // The page subtitle is the card summary, so readers see it there.
  assert.match(
    partial?.insight.cardSummary ?? '',
    /“FEC legal matters and lobbying disclosures” could not be loaded right now, so its figures and tables are missing/
  );

  const complete = assembleDashboard(
    'lobbying-and-outside-spending',
    new Map([lobbying, fecMatters].map((part) => [part.id, part]))
  );
  assert.deepEqual(complete?.missingParts, []);
  assert.doesNotMatch(complete?.insight.cardSummary ?? '', /could not be loaded/);
  assert.ok(complete?.insight.stats.some((stat) => stat.label === 'FEC matters'));
});

test('the lobbying chart stays in dollars and never mixes in counts of FEC matters', () => {
  const dollars = {
    ...lobbying,
    comparisonChart: {
      ...lobbying.comparisonChart,
      unit: 'usd' as const,
      points: [{ label: 'Taxation', primaryValue: 2079.4, primaryLabel: '$2.08B' }],
    },
  };
  const merged = assembleDashboard(
    'lobbying-and-outside-spending',
    new Map([dollars, fecMatters].map((part) => [part.id, part]))
  );
  assert.deepEqual(merged?.insight.comparisonChart, dollars.comparisonChart);
});

test('a graph outage leaves the file-backed half of a mixed dashboard on the page', async () => {
  const parts = await loadGraphParts(async () => {
    throw new Error('record graph unreachable');
  });
  assert.equal(parts.size, 0);

  const politicalOrgs = livePart('insight-nonprofit-grant-flow', 'Periodic reports', 40210);
  parts.set(politicalOrgs.id, politicalOrgs);
  const dashboard = assembleDashboard('campaign-committees-and-groups', parts);
  assert.deepEqual(dashboard?.missingParts, ['Joint fundraising and leadership PACs']);
  assert.equal(dashboard?.insight.stats[0].value, '40,210');
});

test('a dashboard with nothing loaded is unavailable, not empty', () => {
  assert.equal(assembleDashboard('federal-budget', new Map()), null);
  assert.equal(assembleDashboard('no-such-dashboard', new Map()), null);
});

test('a dashboard whose source has no usable figures is skipped instead of failing the whole list', () => {
  // The bankruptcy chart needs a raw count; formatted text alone leaves it without points.
  const distress = livePart('insight-corporate-distress', 'Bankruptcy dockets', 34653306);
  const textOnly = { ...distress, stats: distress.stats.map(({ numericValue: _raw, ...stat }) => stat) };
  const parts = new Map([[textOnly.id, textOnly]]);
  assert.throws(() => assembleDashboard('bankruptcy-filings', parts), /Missing dashboard measures/);
  assert.equal(tryAssembleDashboard('bankruptcy-filings', parts), null);
  assert.equal(
    tryAssembleDashboard('bankruptcy-filings', new Map([[distress.id, distress]]))?.insight.stats[0].value,
    '34,653,306'
  );
});
