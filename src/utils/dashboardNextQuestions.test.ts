import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { DASHBOARD_CATALOG_26, getDashboardCatalogEntry } from '../data/dashboardCatalog.ts';
import { getDashboardNextQuestions } from './dashboardNextQuestions.ts';
import { parseAppHashRoute } from './destinationModel.ts';

const allQuestions = DASHBOARD_CATALOG_26.flatMap((entry) =>
  getDashboardNextQuestions(entry.slug).map((question) => ({ from: entry.slug, ...question }))
);

test('every dashboard has three different next questions, none about itself', () => {
  for (const { slug } of DASHBOARD_CATALOG_26) {
    const links = getDashboardNextQuestions(slug).map((q) => q.href);
    assert.equal(new Set(links).size, 3, slug);
    assert.ok(links.every((href) => !href.startsWith(`#/dashboard/${slug}`)), slug);
  }
  assert.deepEqual(getDashboardNextQuestions('insight-budget'), getDashboardNextQuestions('federal-budget'));
  assert.deepEqual(getDashboardNextQuestions('no-such-dashboard'), []);
});

test('every next question opens an existing page and an existing tab', () => {
  const datasets = join(import.meta.dirname, '../server/explorers/datasets');
  const explorerSource = readdirSync(datasets)
    .filter((name) => name.endsWith('.ts') && !name.endsWith('.test.ts'))
    .map((name) => readFileSync(join(datasets, name), 'utf8'))
    .join('\n');
  for (const { from, href } of allQuestions) {
    const route = parseAppHashRoute(href);
    assert.ok(route, `${from}: ${href}`);
    if (route.kind !== 'insight') {
      assert.match(route.kind, /^topic/, `${from}: ${href}`);
      continue;
    }
    assert.ok(getDashboardCatalogEntry(route.insightId), `${from}: ${href}`);
    const tab = route.explorer?.tab;
    if (tab) assert.ok(explorerSource.includes(`id: '${tab}'`), `${from}: no tab "${tab}"`);
  }
});

test('next questions use plain words and no typed-in counts', () => {
  for (const { from, question, hint } of allQuestions) {
    const text = `${question} ${hint}`;
    assert.doesNotMatch(text, /XBRL|OIRA|\bCRS\b|\bLDA\b|crosswalk|registry|entity|docket|\bCFR\b|principals/i, `${from}: ${text}`);
    assert.doesNotMatch(text, /\d/, `${from}: ${text}`);
  }
});
