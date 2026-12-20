import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildFederationRecursiveCteSql,
} from './federationGraph.ts';
import {
  NAMED_CIVIC_TRAIL_SPECS,
  attachTrailsAndEnrichInsight,
  buildAllPrecomputedTrails,
  buildSpicyEntitiesSqlRecipes,
  derivePlainStepsFromHops,
  getTrailsForContext,
  resolvePrecomputedTrail,
} from './precomputedTrails.ts';
import type { FederationGraphPayload } from '../types/catalog.ts';
import type { InsightDashboard } from '../types/entities.ts';

function createMockFederationGraph(): FederationGraphPayload {
  return {
    releaseId: 'fed-2026-06-01-abc12345',
    releaseShortId: 'fed-2026-06-01',
    schemaVersion: 'ddk-federation-v1',
    graphUrl: 'https://data.spicygov.ai/ddk-catalogs/federation/test/record-graph.json',
    catalogs: [
      {
        id: 'spicyentities',
        title: 'SpicyEntities',
        url: 'https://data.spicygov.ai/spicyentities/current.json',
        nodeCount: 2,
        crossCatalogBridgeCount: 1,
      },
      {
        id: 'spicyregs',
        title: 'SpicyRegs',
        url: 'https://data.spicygov.ai/spicyregs/current.json',
        nodeCount: 1,
        crossCatalogBridgeCount: 2,
      },
      {
        id: 'refspec',
        title: 'RefSpec',
        url: 'https://data.spicygov.ai/refspec/current.json',
        nodeCount: 1,
        crossCatalogBridgeCount: 2,
      },
      {
        id: 'congressional-tech',
        title: 'Congressional Tech',
        url: 'https://data.spicygov.ai/congressional-tech/current.json',
        nodeCount: 1,
        crossCatalogBridgeCount: 1,
      },
    ],
    nodeCount: 5,
    edgeCount: 3,
    crossCatalogBridgeCount: 3,
    nodes: [
      {
        index: 0,
        key: 'spicyentities.organization-crosswalk',
        catalogId: 'spicyentities',
        catalogTitle: 'SpicyEntities',
        alias: 'organization-crosswalk',
        datasetTitle: 'Organization Crosswalk',
        location: 'https://data.spicygov.ai/spicyentities/live-rel/organization_crosswalk.parquet',
      },
      {
        index: 1,
        key: 'spicyregs.agency-stats',
        catalogId: 'spicyregs',
        catalogTitle: 'SpicyRegs',
        alias: 'agency-stats',
        datasetTitle: 'Agency Rulemaking Stats',
        location: 'https://data.spicygov.ai/spicyregs/live-rel/agency_stats.parquet',
      },
      {
        index: 2,
        key: 'refspec.agency-anchors',
        catalogId: 'refspec',
        catalogTitle: 'RefSpec',
        alias: 'agency-anchors',
        datasetTitle: 'Agency Anchors',
        location: 'https://data.spicygov.ai/refspec/live-rel/agency_anchors.parquet',
      },
      {
        index: 3,
        key: 'congressional-tech.organizations',
        catalogId: 'congressional-tech',
        catalogTitle: 'Congressional Tech',
        alias: 'organizations',
        datasetTitle: 'Hearing Witness Organizations',
        location: 'https://data.spicygov.ai/congressional-tech/live-rel/organizations.parquet',
      },
      {
        index: 4,
        key: 'spicyentities.organizations',
        catalogId: 'spicyentities',
        catalogTitle: 'SpicyEntities',
        alias: 'organizations',
        datasetTitle: 'Organizations',
        location: 'https://data.spicygov.ai/spicyentities/live-rel/organizations.parquet',
      },
    ],
    edges: [
      {
        id: 'fed-e1',
        origin: 'federation',
        nulls: 'skip',
        sourceNode: 0,
        targetNode: 1,
        sourceKey: 'spicyentities.organization-crosswalk',
        targetKey: 'spicyregs.agency-stats',
        sourceCatalogId: 'spicyentities',
        targetCatalogId: 'spicyregs',
        sourceAlias: 'organization-crosswalk',
        targetAlias: 'agency-stats',
        sourceFields: ['agency_code'],
        targetFields: ['agency_code'],
        sourceWhen: [],
        targetWhen: [],
        isCrossCatalog: true,
      },
      {
        id: 'fed-e2',
        origin: 'federation',
        nulls: 'skip',
        sourceNode: 1,
        targetNode: 2,
        sourceKey: 'spicyregs.agency-stats',
        targetKey: 'refspec.agency-anchors',
        sourceCatalogId: 'spicyregs',
        targetCatalogId: 'refspec',
        sourceAlias: 'agency-stats',
        targetAlias: 'agency-anchors',
        sourceFields: ['agency_code'],
        targetFields: ['agency_code'],
        sourceWhen: [],
        targetWhen: [],
        isCrossCatalog: true,
      },
      {
        id: 'fed-e3',
        origin: 'federation',
        nulls: 'skip',
        sourceNode: 2,
        targetNode: 3,
        sourceKey: 'refspec.agency-anchors',
        targetKey: 'congressional-tech.organizations',
        sourceCatalogId: 'refspec',
        targetCatalogId: 'congressional-tech',
        sourceAlias: 'agency-anchors',
        targetAlias: 'organizations',
        sourceFields: ['anchor_id'],
        targetFields: ['agency_anchor_id'],
        sourceWhen: [{ field: 'status', equals: 'active' }],
        targetWhen: [],
        isCrossCatalog: true,
      },
    ],
  };
}

test('buildFederationRecursiveCteSql emits valid DuckDB WITH RECURSIVE SQL with escaped literals', () => {
  const sql = buildFederationRecursiveCteSql({
    graphUrl: 'https://data.spicygov.ai/ddk-catalogs/federation/v1/record-graph.json',
    fromCatalogId: 'refspec',
    fromAlias: 'agency-anchors',
    toCatalogId: 'congressional-tech',
    toAlias: "org's-table",
    maxHops: 25,
    label: 'Agency Trail\nWith Newline',
  });

  assert.match(sql, /WITH RECURSIVE/);
  assert.match(sql, /ANTI JOIN conflicts c/);
  assert.match(sql, /QUALIFY row_number\(\) OVER/);
  assert.match(sql, /WHERE w\.depth < 8/);
  assert.match(sql, /ds\.alias = 'org''s-table'/);
  assert.match(sql, /-- Verified Trail Route Discovery: Agency Trail With Newline/);
});

test('buildAllPrecomputedTrails produces 12 clean citizen-safe trails without em dashes, schema leakage, or fictional targetRecordIds', () => {
  const mockGraph = createMockFederationGraph();
  const trails = buildAllPrecomputedTrails(mockGraph, '2026-06-01T00:00:00.000Z');
  assert.equal(trails.length, 12);
  assert.equal(NAMED_CIVIC_TRAIL_SPECS.length, 12);

  const schemaSlugPattern =
    /\b(spicygov|spicyregs|spicyentities|refspec|congressional-tech)\.|_parquet|\.parquet|\b[a-z]+_[a-z]+\b/i;

  for (const trail of trails) {
    assert.ok(trail.id.startsWith('trail-'), `Invalid trail id: ${trail.id}`);
    assert.ok(trail.duckdbRecursiveCteSql.includes('WITH RECURSIVE'));
    assert.ok(trail.duckdbTraverseSql.includes('SELECT'));
    assert.ok(trail.plainSteps.length >= 2);
    assert.equal(trail.headlineMetrics.length, trail.hops.length ? 3 : 0);
    assert.equal(trail.hopCount, trail.hops.length);
    assert.deepEqual(trail.topMatches, []);

    assert.ok(
      !trail.duckdbTraverseSql.includes('seed-v42-39c25a2dd540'),
      `Hardcoded release hash in traverse SQL for "${trail.id}"`
    );

    const userFacingTexts = [
      trail.title,
      trail.question,
      ...trail.plainSteps,
      ...trail.headlineMetrics.flatMap((m) => [m.label, m.value]),
    ];
    for (const text of userFacingTexts) {
      assert.ok(!text.includes('\u2014'), `Found em dash in trail "${trail.id}": ${text}`);
    }

    for (const step of [trail.title, trail.question, ...trail.plainSteps]) {
      assert.ok(
        !schemaSlugPattern.test(step),
        `Found schema leakage in trail "${trail.id}" copy: ${step}`
      );
    }

  }

  const orgRecipes = buildSpicyEntitiesSqlRecipes('org', mockGraph);
  const personRecipes = buildSpicyEntitiesSqlRecipes('person', mockGraph);
  const witnessRecipes = buildSpicyEntitiesSqlRecipes('witness', mockGraph);
  assert.ok(orgRecipes.length >= 2);
  assert.ok(personRecipes.length >= 2);
  assert.ok(witnessRecipes.length >= 1);
  assert.match(
    orgRecipes[0].sql,
    /https:\/\/data\.spicygov\.ai\/spicyentities\/live-rel\/organization_crosswalk\.parquet/
  );
  for (const recipe of [...orgRecipes, ...personRecipes, ...witnessRecipes]) {
    assert.ok(!recipe.sql.includes('seed-v42-39c25a2dd540'));
  }
});

test('resolvePrecomputedTrail upgrades trail to live route with read_parquet SQL and dynamic plainSteps when graph connects endpoints', () => {
  const mockGraph = createMockFederationGraph();
  const flagshipSpec = NAMED_CIVIC_TRAIL_SPECS.find(
    (s) => s.id === 'trail-agency-to-hearing-witnesses'
  );
  assert.ok(flagshipSpec);

  const resolved = resolvePrecomputedTrail(
    flagshipSpec,
    mockGraph,
    '2026-06-01T12:00:00.000Z'
  );

  assert.equal(resolved.source, 'live');
  assert.equal(resolved.releaseId, 'fed-2026-06-01');
  assert.equal(resolved.hopCount, 3);
  assert.equal(resolved.hops.length, 3);
  assert.deepEqual(resolved.catalogsTouched, [
    'spicyentities',
    'spicyregs',
    'refspec',
    'congressional-tech',
  ]);
  assert.deepEqual(resolved.plainSteps, derivePlainStepsFromHops(resolved.hops, flagshipSpec.plainSteps));
  assert.match(
    resolved.duckdbTraverseSql,
    /read_parquet\('https:\/\/data\.spicygov\.ai\/spicyentities\/live-rel\/organization_crosswalk\.parquet'\)/
  );
  assert.match(resolved.duckdbRecursiveCteSql, /record-graph\.json/);
  assert.deepEqual(resolved.headlineMetrics, [
    { label: 'Datasets', value: '4' },
    { label: 'Joins', value: '3' },
    { label: 'Cross-catalog joins', value: '3' },
  ]);
  assert.deepEqual(resolved.topMatches, []);
});

test('Dashboards only offer matching live paths, while records can use template recipes', () => {
  const trails = buildAllPrecomputedTrails(null);

  const ctx = { insightId: 'insight-rulemaking', tables: [{ tableName: 'oira_reviews', plainRole: '', filterHint: '' }] };
  assert.deepEqual(getTrailsForContext(trails, ctx), []);
  const live = { ...trails[0], insightIds: [ctx.insightId], source: 'live' as const,
    hops: [{ fromKey: 'spicygov.oira-reviews', toKey: 'refspec.agency-registry-organizations' }] as typeof trails[0]['hops'] };
  assert.deepEqual(getTrailsForContext([live], ctx), [live]);
  assert.deepEqual(getTrailsForContext([live], { ...ctx, tables: [] }), []);

  const agency = { archetype: 'federal-agency' as const };
  assert.deepEqual(getTrailsForContext(trails, agency), []);
  assert.deepEqual(getTrailsForContext([live], agency), [live]);
  assert.deepEqual(getTrailsForContext([live], { recordTemplate: 'agency' }), [live]);
  assert.deepEqual(getTrailsForContext([live], { recordTemplate: 'bill' }), []);
  const bundled = { ...live, source: 'bundle' as const };
  assert.deepEqual(getTrailsForContext([bundled], ctx), [bundled]);

  const fallback = getTrailsForContext(trails, { insightId: 'nonexistent-insight' });
  assert.deepEqual(fallback, []);
});

test('Unverified paths leave dashboard measures and table columns unchanged', () => {
  const trails = buildAllPrecomputedTrails(null);
  const sampleInsight: InsightDashboard = {
    id: 'insight-rulemaking',
    taskId: 'rulemaking-pipeline',
    pillar: 'rulemaking',
    kicker: 'Agencies & Rules',
    accentClass: 'text-forest',
    title: 'Rulemaking Pipeline & Regulatory Bottlenecks',
    cardHeadline: 'Active federal rulemaking volume',
    cardSummary: 'EPA and DOT lead current OIRA reviews.',
    cardStats: [{ label: 'Pending Rules', value: '120' }],
    updatedDate: '2026-06-01',
    plainSummary: 'EPA and DOT lead current OIRA reviews.',
    whyItMatters: 'Federal rules shape clean water, transport, and health standards.',
    takeaways: ['EPA leads active reviews.'],
    stafferBrief: 'Join agency codes against OIRA review queues.',
    stats: [
      {
        label: 'Pending Rules',
        value: '120',
        plainNote: 'Active OIRA queue',
        stafferNote: 'Count of active OIRA reviews',
      },
    ],
    comparisonChart: {
      id: 'rule-volume-chart',
      title: 'Rule Volume by Agency',
      subtitle: 'Active federal rules',
      primarySeriesName: 'Active Rules',
      unit: 'count',
      points: [],
    },
    tables: [
      {
        id: 'agency-rulemaking-queue',
        title: 'Agency Rulemaking Queue',
        subtitle: 'Active federal agency rule counts',
        columns: [
          { key: 'agency', label: 'Agency' },
          { key: 'rules', label: 'Active Rules' },
          { key: 'status', label: 'Review Stage' },
        ],
        rows: [
          {
            id: 'r1',
            cells: {
              agency: 'Environmental Protection Agency (EPA)',
              rules: '42',
              status: 'OIRA Review',
            },
          },
          {
            id: 'r2',
            cells: {
              agency: 'Department of Transportation (DOT)',
              rules: '31',
              status: 'Proposed Rule',
            },
          },
        ],
      },
    ],
    relatedRecordIds: [],
    ddkTables: [],
    searchKeywords: ['rulemaking'],
  };

  const enriched = attachTrailsAndEnrichInsight(sampleInsight, trails);

  assert.equal(enriched.precomputedTrails, undefined);
  const primaryTable = enriched.tables[0];
  assert.equal(primaryTable.columns.length, 3);
  assert.equal(
    primaryTable.columns.some((c) => c.key === 'crossBranchTrail'),
    false
  );

  const enrichedAgain = attachTrailsAndEnrichInsight(enriched, trails);
  assert.equal(enrichedAgain.tables[0].columns.length, 3);
});
