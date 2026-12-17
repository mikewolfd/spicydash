import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { EXTENDED_LIVE_INSIGHT_IDS } from './extendedLiveInsights.ts';
import { isValidInsightId } from './liveInsightsService.ts';
import {
  buildAllPrecomputedTrails,
  buildSpicyEntitiesSqlRecipes,
} from '../utils/precomputedTrails.ts';
import { ALL_22_ARCHETYPES } from '../data/archetypeRegistry.ts';
import { INSIGHT_DASHBOARDS } from '../data/insightsAndTopics.ts';
import { buildBudgetInsight } from './insightBuilders.ts';

const BANNED_FICTIONAL_PATTERNS = [
  /Elena Vance/i,
  /Marcus Thorne/i,
  /Apex Energy/i,
  /Meridian Health/i,
  /David Callahan/i,
  /Claire Bennett/i,
  /H\.R\. 4182/i,
  /seed-v42-39c25a2dd540/i,
];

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

test('all 15 extended live insight IDs are registered as valid live dashboard IDs', () => {
  assert.equal(EXTENDED_LIVE_INSIGHT_IDS.size, 15);
  for (const id of EXTENDED_LIVE_INSIGHT_IDS) {
    assert.equal(isValidInsightId(id), true, `Expected ${id} to be valid in liveInsightsService`);
  }
});

test('all 12 precomputed civic trails map across all 30 dashboards without fictional records', () => {
  const trails = buildAllPrecomputedTrails(null);
  assert.equal(trails.length, 12);
  const coveredInsights = new Set<string>();
  for (const trail of trails) {
    for (const id of trail.insightIds) {
      coveredInsights.add(id);
    }
    for (const match of trail.topMatches) {
      assert.equal(
        match.targetRecordId,
        undefined,
        `Trail ${trail.id} match "${match.label}" must not reference a fictional targetRecordId`
      );
      assert.ok(match.targetArchetype && match.targetKey);
    }
  }

  for (const extendedId of EXTENDED_LIVE_INSIGHT_IDS) {
    assert.ok(
      coveredInsights.has(extendedId),
      `Expected extended live dashboard ${extendedId} to be mapped to at least one precomputed trail`
    );
  }
});

test('archetype registry has zero fictional curatedRecordId bindings', () => {
  for (const def of ALL_22_ARCHETYPES) {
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

test('active UI, server, and trail modules contain zero fictional showcase records or pinned release hashes', () => {
  const roots = [
    path.resolve('src/App.tsx'),
    ...listFilesRecursive(path.resolve('src/components')),
    ...listFilesRecursive(path.resolve('src/server')),
    path.resolve('src/utils/precomputedTrails.ts'),
    path.resolve('src/data/archetypeRegistry.ts'),
  ];

  for (const filePath of roots) {
    const content = fs.readFileSync(filePath, 'utf-8');
    for (const pat of BANNED_FICTIONAL_PATTERNS) {
      assert.ok(
        !pat.test(content),
        `Found banned fictional/hardcoded token ${pat} in ${path.relative(process.cwd(), filePath)}`
      );
    }
  }
});

test('buildSpicyEntitiesSqlRecipes resolves manifest fallback cleanly when federation graph is null', () => {
  for (const kind of ['org', 'person', 'witness'] as const) {
    const recipes = buildSpicyEntitiesSqlRecipes(kind, null);
    assert.ok(recipes.length >= 1);
    for (const r of recipes) {
      assert.ok(!r.sql.includes('seed-v42-39c25a2dd540'));
      assert.match(r.sql, /spicyentities\/current\.json/);
    }
  }
});

test('buildBudgetInsight splits spending into 6 transparent funding/governance rows with payroll-tax and annual-vote clarity', () => {
  const base = INSIGHT_DASHBOARDS.find((d) => d.id === 'insight-budget');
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
  assert.match(built.plainSummary, /FY 2025/i);
  assert.match(built.cardSummary, /CBO historical actuals/i);
  assert.ok(!built.plainSummary.includes('\u2014'));
  assert.ok(!built.cardSummary.includes('\u2014'));
});

