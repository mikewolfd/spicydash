import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { EXTENDED_LIVE_INSIGHT_IDS } from './insights/extended/extendedHelpers.ts';
import { isValidInsightId } from './liveInsightsService.ts';
import {
  buildAllPrecomputedTrails,
  buildSpicyEntitiesSqlRecipes,
} from '../utils/precomputedTrails.ts';
import { ALL_ARCHETYPES } from '../data/archetypeRegistry.ts';
import { DASHBOARD_CATALOG } from '../data/dashboardCatalog.ts';
import { DASHBOARD_DIRECTORY } from '../data/dashboardDirectory.ts';
import { getRequiredLegacyIdsForSlug } from './insights/mergedInsights.ts';
import { buildBudgetInsight } from './insights/core/budgetInsight.ts';

/** Names invented for an early mock-up. They must never come back as if they were records. */
const BANNED_FICTIONAL_PATTERNS = [
  /Elena Vance/i,
  /Marcus Thorne/i,
  /Apex Energy/i,
  /Meridian Health/i,
  /David Callahan/i,
  /Claire Bennett/i,
];

/**
 * Any release identifier: `seed-v67-37f6048f37d4`, or a hex hash of 12 or more digits
 * mixing letters and numbers. Exclude record IDs and the encoder's fixed PCA
 * basis checksum. A releaseId with the same sha256 prefix must still fail.
 */
const RELEASE_ID_PATTERN =
  /\bseed-v\d+-[0-9a-f]+|(?<!\b(?:org|person):|\bpcaBasisSha256:\s*['"](?:sha256:)?)\b(?=[0-9a-f]*\d)(?=[0-9a-f]*[a-f])[0-9a-f]{12,}\b/i;

const SOURCE_IDS = new Set(DASHBOARD_DIRECTORY.map((entry) => entry.id));

function listFilesRecursive(dir: string): string[] {
  const out: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      out.push(...listFilesRecursive(full));
    } else if (/\.(ts|tsx)$/.test(entry.name) && !entry.name.endsWith('.test.ts')) {
      out.push(full);
    }
  }
  return out;
}

test('every one of the 28 dashboards is reachable by its slug and by no source id', () => {
  assert.equal(DASHBOARD_CATALOG.length, 28);
  assert.equal(new Set(DASHBOARD_CATALOG.map((entry) => entry.slug)).size, 28);
  for (const { slug, legacyIds } of DASHBOARD_CATALOG) {
    assert.equal(isValidInsightId(slug), true, slug);
    for (const id of legacyIds) assert.equal(isValidInsightId(id), false, id);
    for (const id of getRequiredLegacyIdsForSlug(slug)) {
      assert.ok(SOURCE_IDS.has(id), `${slug} is built from unknown source "${id}"`);
    }
  }
  assert.equal(EXTENDED_LIVE_INSIGHT_IDS.size, 18);
  for (const id of EXTENDED_LIVE_INSIGHT_IDS) assert.equal(isValidInsightId(id), false, id);
});

test('trails without a live graph claim no matches, figures or archives', () => {
  const trails = buildAllPrecomputedTrails(null);
  assert.equal(trails.length, 15);
  for (const trail of trails) {
    assert.deepEqual(trail.topMatches, []);
    assert.deepEqual(trail.headlineMetrics, []);
    assert.equal(trail.catalogCount, 0);
  }
});

test('archetype registry has zero fictional curatedRecordId bindings', () => {
  for (const def of ALL_ARCHETYPES) {
    assert.equal(
      def.curatedRecordId,
      undefined,
      `Archetype ${def.id} must not bind to a fictional curatedRecordId`
    );
    for (const pat of BANNED_FICTIONAL_PATTERNS) {
      assert.ok(!pat.test(def.sampleKey), `Fictional sampleKey in ${def.id}: ${def.sampleKey}`);
      assert.ok(!pat.test(def.sampleLabel), `Fictional sampleLabel in ${def.id}: ${def.sampleLabel}`);
    }
  }
});

test('the release check recognises any release and leaves record IDs alone', () => {
  for (const pinned of [
    'https://data.spicygov.ai/spicyentities/releases/seed-v67-37f6048f37d4/people.parquet',
    'releases/e9cd512eb2dfd28a654322d5a780828223d0dc7a59c122a40509d54615c7832d/x',
    "releaseId: '6c8c7073d43d'",
    "releaseId: 'sha256:6c8c7073d43d'",
  ]) {
    assert.match(pinned, RELEASE_ID_PATTERN);
  }
  for (const prefix of ['', 'sha256:']) {
    const digest = prefix + 'a1'.repeat(32);
    assert.doesNotMatch(`pcaBasisSha256: '${digest}'`, RELEASE_ID_PATTERN);
    assert.match(`releaseId: '${digest}'`, RELEASE_ID_PATTERN);
  }
  for (const fine of ["'org:6c6ab6a741ef4ab8'", "'person:0000b10af274cd17'", '1234567890123', 'bg-[#1a2b3c]']) {
    assert.doesNotMatch(fine, RELEASE_ID_PATTERN);
  }
});

test('no source file pins a catalog release or uses a mock-up name', () => {
  for (const filePath of listFilesRecursive(path.resolve('src'))) {
    const content = fs.readFileSync(filePath, 'utf-8');
    const relPath = path.relative(process.cwd(), filePath);
    assert.equal(content.match(RELEASE_ID_PATTERN)?.[0], undefined, `Pinned release in ${relPath}`);
    for (const pat of BANNED_FICTIONAL_PATTERNS) {
      assert.ok(!pat.test(content), `Mock-up name ${pat} in ${relPath}`);
    }
  }
});

test('buildSpicyEntitiesSqlRecipes resolves manifest fallback cleanly when federation graph is null', () => {
  for (const kind of ['org', 'person', 'witness'] as const) {
    const recipes = buildSpicyEntitiesSqlRecipes(kind, null);
    assert.ok(recipes.length >= 1);
    for (const r of recipes) {
      assert.doesNotMatch(r.sql, RELEASE_ID_PATTERN);
      assert.match(r.sql, /spicyentities\/current\.json/);
    }
  }
});

test('buildBudgetInsight splits spending into 6 transparent funding/governance rows with payroll-tax and annual-vote clarity', () => {
  const base = DASHBOARD_DIRECTORY.find((d) => d.id === 'insight-budget');
  assert.ok(base);
  const sampleActuals = [
    { fiscal_year: 2025, component: 'outlay', category: 'Total', subcategory: 'Total', actual_value_billions: 7020, gdp_billions: 30000 },
    { fiscal_year: 2025, component: 'outlay', category: 'Mandatory', subcategory: 'Total Mandatory', actual_value_billions: 4174, gdp_billions: 30000 },
    { fiscal_year: 2025, component: 'outlay', category: 'Mandatory', subcategory: 'Social Security', actual_value_billions: 1580, gdp_billions: 30000 },
    { fiscal_year: 2025, component: 'outlay', category: 'Mandatory', subcategory: 'Medicare', actual_value_billions: 988, gdp_billions: 30000 },
    { fiscal_year: 2025, component: 'outlay', category: 'Mandatory', subcategory: 'Medicaid', actual_value_billions: 668, gdp_billions: 30000 },
    { fiscal_year: 2025, component: 'outlay', category: 'Discretionary', subcategory: 'Total Discretionary', actual_value_billions: 1872, gdp_billions: 30000 },
    { fiscal_year: 2025, component: 'outlay', category: 'Discretionary', subcategory: 'Defense Discretionary', actual_value_billions: 892, gdp_billions: 30000 },
    { fiscal_year: 2025, component: 'outlay', category: 'Discretionary', subcategory: 'Nondefense Discretionary', actual_value_billions: 980, gdp_billions: 30000 },
    { fiscal_year: 2025, component: 'outlay', category: 'Net Interest', subcategory: 'Net Interest', actual_value_billions: 970, gdp_billions: 30000 },
    { fiscal_year: 2025, component: 'revenue', category: 'Total', subcategory: 'Total', actual_value_billions: 5230, gdp_billions: 30000 },
    { fiscal_year: 2025, component: 'revenue', category: 'Payroll Taxes', subcategory: 'Payroll Taxes', actual_value_billions: 1730, gdp_billions: 30000 },
    { fiscal_year: 2025, component: 'revenue', category: 'Individual Income Taxes', subcategory: 'Individual Income Taxes', actual_value_billions: 2660, gdp_billions: 30000 },
    { fiscal_year: 2025, component: 'revenue', category: 'Corporate Income Taxes', subcategory: 'Corporate Income Taxes', actual_value_billions: 470, gdp_billions: 30000 },
    { fiscal_year: 2025, component: 'deficit', category: 'Total', subcategory: 'Total', actual_value_billions: 1790, gdp_billions: 30000 },
  ];

  const built = buildBudgetInsight(
    base,
    sampleActuals,
    [{ record_date: '2026-12-14', total_debt_usd: 40_810_000_000_000, public_debt_usd: 33_000_000_000_000 }],
    [],
    { releaseId: 'rel-test', releaseShortId: 'rel-test', updatedDate: 'Dec 16, 2026', tableRowCounts: {} }
  );

  assert.equal(built.moneyItems?.length, 6);
  assert.match(built.moneyItems![0].label, /Social Security \(mandatory\)/i);
  assert.match(built.moneyItems![0].sourceLabel, /payroll taxes/i);
  assert.match(built.moneyItems![0].filingRef, /Social Security/);
  assert.match(built.moneyItems![3].label, /National defense \(discretionary\)/i);
  assert.match(built.moneyItems![3].sourceLabel, /annually appropriated/i);
  assert.match(built.moneyItems![3].filingRef, /Defense/);
  assert.match(built.plainSummary, /fiscal year 2025/i);
  assert.match(built.cardSummary, /^Congressional Budget Office figures for fiscal year 2025/);
  assert.ok(!built.plainSummary.includes('\u2014'));
  assert.ok(!built.cardSummary.includes('\u2014'));
});

