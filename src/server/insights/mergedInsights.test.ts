import assert from 'node:assert/strict';
import test from 'node:test';
import { DASHBOARD_DIRECTORY_BY_ID, DASHBOARD_DIRECTORY_BY_SLUG } from '../../data/dashboardDirectory.ts';
import type { InsightDashboard } from '../../types/entities.ts';
import type { ComparisonChartSection, DataTableSection } from '../../types/visualizations.ts';
import { partOf, rankingOr, takeawayList } from './findings.ts';
import { buildCanonicalDashboardFromParts } from './mergedInsights.ts';

function chart(id: string, values: number[]): ComparisonChartSection {
  return {
    id,
    title: id,
    subtitle: '',
    primarySeriesName: 'Links',
    unit: 'count',
    points: values.map((value, i) => ({
      label: `${id} ${i}`,
      primaryValue: value,
      primaryLabel: String(value),
    })),
  };
}

function table(id: string): DataTableSection {
  return { id, title: id, subtitle: '', columns: [{ key: 'name', label: 'Name' }], rows: [{ id: '1', cells: { name: id } }] };
}

function part(id: string, overrides: Partial<InsightDashboard>): [string, InsightDashboard] {
  const base = DASHBOARD_DIRECTORY_BY_ID.get(id);
  assert.ok(base, `Expected directory entry ${id}`);
  return [id, { ...base, dataSource: 'live', releaseId: 'rel-1', ...overrides }];
}

function merge(slug: string, parts: Array<[string, InsightDashboard]>): InsightDashboard {
  const base = DASHBOARD_DIRECTORY_BY_SLUG.get(slug);
  assert.ok(base, `Expected directory entry ${slug}`);
  const merged = buildCanonicalDashboardFromParts(slug, base, new Map(parts));
  assert.ok(merged, `Expected merged dashboard ${slug}`);
  return merged;
}

test('merged dashboards keep the real chart and findings of every source', () => {
  const merged = merge('campaign-committees-and-groups', [
    part('insight-jfc-coalitions', {
      comparisonChart: chart('joint', [9, 4]),
      takeaways: ['Victory Fund has the most links.'],
    }),
    part('insight-nonprofit-grant-flow', {
      comparisonChart: chart('irs', [200, 100]),
      takeaways: ['Original Org spent the most.'],
    }),
  ]);
  assert.equal(merged.comparisonChart.id, 'joint');
  assert.deepEqual(merged.supportingCharts?.map((c) => c.id), ['irs']);
  assert.deepEqual(merged.takeaways, ['Victory Fund has the most links.', 'Original Org spent the most.']);
});

test('a source without bars does not lead the page', () => {
  const merged = merge('lobbying-and-outside-spending', [
    part('insight-money-influence', { comparisonChart: chart('issues', []) }),
    part('insight-fec-fara-enforcement', { comparisonChart: chart('matters', [3]) }),
  ]);
  assert.equal(merged.comparisonChart.id, 'matters');
  assert.deepEqual(merged.supportingCharts, []);
});

test('the hearings page lists accepted witness matches once', () => {
  const revolving = part('insight-revolving-door', {
    comparisonChart: chart('orgs', [2]),
    tables: [table('live-revolving-matches')],
  });
  const withMatches = merge('hearings-and-witnesses', [
    part('insight-hearing-intelligence', {
      comparisonChart: chart('testimony', [5]),
      tables: [table('hearing-witness-lobbyist-decisions'), table('ct-committee-channels')],
    }),
    revolving,
  ]);
  assert.deepEqual(withMatches.tables.map((t) => t.id), [
    'hearing-witness-lobbyist-decisions',
    'ct-committee-channels',
  ]);

  const withoutMatches = merge('hearings-and-witnesses', [
    part('insight-hearing-intelligence', {
      comparisonChart: chart('testimony', [5]),
      tables: [table('ct-committee-channels')],
    }),
    revolving,
  ]);
  assert.deepEqual(withoutMatches.tables.map((t) => t.id), [
    'ct-committee-channels',
    'live-revolving-matches',
  ]);
});

test('finding helpers size a part, fall back to counts, and drop missing sentences', () => {
  assert.equal(partOf(1204, 5000, 'filings'), '1,204 of 5,000 filings (24%)');
  assert.equal(partOf(1, 5000, 'filings'), '1 of 5,000 filings (less than 1%)');
  assert.equal(partOf(4999, 5000, 'filings'), '4,999 of 5,000 filings (more than 99%)');
  assert.equal(partOf(0, 0, 'filings'), '0 of 0 filings');
  assert.equal(rankingOr(chart('ranking', []), chart('counts', [1])).id, 'counts');
  assert.equal(rankingOr(chart('ranking', [2]), chart('counts', [1])).id, 'ranking');
  assert.deepEqual(takeawayList('Kept.', false, null, undefined, ''), ['Kept.']);
});

test('a merged dashboard names every source it could not load', () => {
  const complete = merge('campaign-committees-and-groups', [
    part('insight-jfc-coalitions', { comparisonChart: chart('joint', [9]) }),
    part('insight-nonprofit-grant-flow', { comparisonChart: chart('irs', [200]) }),
  ]);
  assert.equal(complete.missingSources, undefined);

  const partial = merge('campaign-committees-and-groups', [
    part('insight-jfc-coalitions', {
      comparisonChart: chart('joint', [9]),
      missingSources: ['Committee names'],
    }),
  ]);
  assert.equal(partial.comparisonChart.id, 'joint');
  assert.deepEqual(partial.missingSources, [
    'Committee names',
    DASHBOARD_DIRECTORY_BY_ID.get('insight-nonprofit-grant-flow')?.title,
  ]);
});
