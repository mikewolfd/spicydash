import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildFederationRecursiveCteSql,
  findDirectFederationLinks,
  findFederationRoute,
  hasWhenConflict,
  parseFederationRecordGraph,
  resolveFederationNode,
} from './federationGraph';

const SAMPLE_FEDERATION = {
  schema_version: 'ddk-federation-v1',
  catalogs: {
    spicyentities: { title: 'SpicyEntities', url: 'https://data.spicygov.ai/spicyentities' },
    spicygov: { title: 'SpicyGov Core', url: 'https://data.spicygov.ai/spicy-regs' },
    refspec: { title: 'RefSpec', url: 'https://data.spicygov.ai/refspec' },
    'congressional-tech': { title: 'Congressional Tech', url: 'https://congressional-data.spicygov.ai' },
  },
  graph: { url: 'https://data.spicygov.ai/ddk-catalogs/federation/record-graph.json' },
  example: {
    description: 'Trace EPA across 4 catalogs.',
    routes: { url: 'https://data.spicygov.ai/routes.sql' },
    duckdb: { url: 'https://data.spicygov.ai/traverse.sql' },
  },
};

const SAMPLE_RECORD_GRAPH = {
  schema_version: 'ddk-record-graph-v1',
  nodes: [
    {
      alias: 'organization-crosswalk',
      catalogId: 'spicyentities',
      catalogTitle: 'SpicyEntities',
      datasetTitle: 'Organization crosswalk',
      location: 'https://data.spicygov.ai/org_crosswalk.parquet',
    },
    {
      alias: 'agency-stats',
      catalogId: 'spicygov',
      catalogTitle: 'SpicyGov Core',
      datasetTitle: 'Agency stats',
      location: 'https://data.spicygov.ai/agency_stats.parquet',
    },
    {
      alias: 'agency-anchors',
      catalogId: 'refspec',
      catalogTitle: 'RefSpec',
      datasetTitle: 'Agency anchors',
      location: 'https://data.spicygov.ai/agency_anchors.parquet',
    },
    {
      alias: 'organizations',
      catalogId: 'congressional-tech',
      catalogTitle: 'Congressional Tech',
      datasetTitle: 'Witness organizations',
      location: 'https://congressional-data.spicygov.ai/organizations.parquet',
    },
    {
      alias: 'entity-identifiers',
      catalogId: 'spicyentities',
      catalogTitle: 'SpicyEntities',
      datasetTitle: 'Entity identifiers',
      location: 'https://data.spicygov.ai/entity_identifiers.parquet',
    },
    {
      alias: 'members',
      catalogId: 'spicygov',
      catalogTitle: 'SpicyGov Core',
      datasetTitle: 'Members',
      location: 'https://data.spicygov.ai/members.parquet',
    },
  ],
  edges: [
    {
      id: 'e-1',
      origin: 'federation',
      nulls: 'skip',
      source: { node: 0, fields: ['agency_code'] },
      target: { node: 1, fields: ['agency_code'] },
    },
    {
      id: 'e-2',
      origin: 'federation',
      nulls: 'skip',
      source: { node: 2, fields: ['source_value'] },
      target: { node: 1, fields: ['agency_code'] },
    },
    {
      id: 'e-3',
      origin: 'federation',
      nulls: 'skip',
      source: { node: 2, fields: ['anchor'] },
      target: { node: 3, fields: ['anchor'] },
    },
    // Conditional edges that conflict on entity_kind at node 4
    {
      id: 'e-conflict-org',
      origin: 'federation',
      nulls: 'skip',
      source: { node: 3, fields: ['org_id'] },
      target: {
        node: 4,
        fields: ['source_identifier'],
        when: { field: 'entity_kind', equals: 'organization' },
      },
    },
    {
      id: 'e-conflict-person',
      origin: 'federation',
      nulls: 'skip',
      source: {
        node: 4,
        fields: ['source_identifier'],
        when: { field: 'entity_kind', equals: 'person' },
      },
      target: { node: 5, fields: ['bioguide_id'] },
    },
    // Reject-nulls edge that routes.sql skips
    {
      id: 'e-reject',
      origin: 'catalog',
      nulls: 'reject',
      source: { node: 0, fields: ['id'] },
      target: { node: 5, fields: ['id'] },
    },
  ],
};

describe('federationGraph', () => {
  it('parses catalogs, nodes, and cross-catalog bridge counts accurately', () => {
    const graph = parseFederationRecordGraph(SAMPLE_FEDERATION, SAMPLE_RECORD_GRAPH, 'rel-abc123456789');
    assert.equal(graph.catalogs.length, 4);
    assert.equal(graph.nodeCount, 6);
    assert.equal(graph.edgeCount, 6);
    assert.equal(graph.crossCatalogBridgeCount, 6);
    assert.equal(graph.releaseShortId, 'rel-abc12345');
  });

  it('resolves dataset selectors with snake_case or catalog prefixes', () => {
    const graph = parseFederationRecordGraph(SAMPLE_FEDERATION, SAMPLE_RECORD_GRAPH);
    const n1 = resolveFederationNode(graph, 'organization_crosswalk');
    assert.equal(n1?.key, 'spicyentities.organization-crosswalk');
    const n2 = resolveFederationNode(graph, 'congressional-tech.organizations');
    assert.equal(n2?.alias, 'organizations');
  });

  it('finds multi-hop bidirectional routes across 4 catalogs and emits the full DuckDB SQL and Python for it', () => {
    const graph = parseFederationRecordGraph(SAMPLE_FEDERATION, SAMPLE_RECORD_GRAPH);
    const route = findFederationRoute(
      graph,
      'spicyentities.organization-crosswalk',
      'congressional-tech.organizations',
      6
    );
    assert.equal(route.found, true);
    assert.equal(route.hopCount, 3);
    assert.deepEqual(route.catalogsTouched, [
      'spicyentities',
      'spicygov',
      'refspec',
      'congressional-tech',
    ]);
    // Hop 2 traverses e-2 in reverse (spicygov.agency-stats -> refspec.agency-anchors)
    assert.equal(route.hops[1].direction, 'reverse');
    assert.deepEqual(route.hops[1].fromFields, ['agency_code']);
    assert.deepEqual(route.hops[1].toFields, ['source_value']);
    assert.equal(
      route.duckdbSql,
      `-- Multi-hop DDK Federation Route (3 hops)
-- spicyentities.organization-crosswalk -> spicygov.agency-stats -> refspec.agency-anchors -> congressional-tech.organizations
INSTALL httpfs; LOAD httpfs;
SELECT
  t0."agency_code" AS hop_1_from_1,
  t1."agency_code" AS hop_1_to_1,
  t1."agency_code" AS hop_2_from_1,
  t2."source_value" AS hop_2_to_1,
  t2."anchor" AS hop_3_from_1,
  t3."anchor" AS hop_3_to_1,
  count(*) AS matching_rows
FROM read_parquet('https://data.spicygov.ai/org_crosswalk.parquet') AS t0
JOIN read_parquet('https://data.spicygov.ai/agency_stats.parquet') AS t1
  ON t0."agency_code" = t1."agency_code"
JOIN read_parquet('https://data.spicygov.ai/agency_anchors.parquet') AS t2
  ON t1."agency_code" = t2."source_value"
JOIN read_parquet('https://congressional-data.spicygov.ai/organizations.parquet') AS t3
  ON t2."anchor" = t3."anchor"
GROUP BY ALL
ORDER BY matching_rows DESC
LIMIT 25;`
    );
    // Hop 2 starts from the right-hand key of hop 1, which a plain Polars join would have dropped.
    assert.equal(
      route.pythonPolars,
      `import polars as pl

# Start: spicyentities.organization-crosswalk
t0 = pl.scan_parquet("https://data.spicygov.ai/org_crosswalk.parquet").select(pl.all().name.prefix("t0."))
df = t0

# Hop 1: spicyentities.organization-crosswalk -> spicygov.agency-stats
t1 = pl.scan_parquet("https://data.spicygov.ai/agency_stats.parquet").select(pl.all().name.prefix("t1."))
df = df.join(t1, left_on=["t0.agency_code"], right_on=["t1.agency_code"], how="inner", coalesce=False)

# Hop 2: spicygov.agency-stats -> refspec.agency-anchors
t2 = pl.scan_parquet("https://data.spicygov.ai/agency_anchors.parquet").select(pl.all().name.prefix("t2."))
df = df.join(t2, left_on=["t1.agency_code"], right_on=["t2.source_value"], how="inner", coalesce=False)

# Hop 3: refspec.agency-anchors -> congressional-tech.organizations
t3 = pl.scan_parquet("https://congressional-data.spicygov.ai/organizations.parquet").select(pl.all().name.prefix("t3."))
df = df.join(t3, left_on=["t2.anchor"], right_on=["t3.anchor"], how="inner", coalesce=False)

result = df.head(25).collect()
print(result)`
    );
    // The shell sees one quoted argument: every quote inside the SQL is escaped.
    const [, argument] = route.cliCommand.match(/^duckdb -c "(.*)"$/) ?? [];
    assert.ok(argument && !/(?<!\\)"/.test(argument), route.cliCommand);
  });

  it('rejects routes that violate intermediate `when` condition conflicts or `nulls: reject`', () => {
    const graph = parseFederationRecordGraph(SAMPLE_FEDERATION, SAMPLE_RECORD_GRAPH);
    assert.equal(
      hasWhenConflict(
        [{ field: 'entity_kind', equals: 'organization' }],
        [{ field: 'entity_kind', equals: 'person' }]
      ),
      true
    );
    // Going from congressional-tech.organizations -> entity-identifiers (org) -> members (person) must fail!
    const blocked = findFederationRoute(
      graph,
      'congressional-tech.organizations',
      'spicygov.members',
      6
    );
    assert.equal(blocked.found, false);
  });

  it('finds direct 1-hop links for a table across catalogs', () => {
    const graph = parseFederationRecordGraph(SAMPLE_FEDERATION, SAMPLE_RECORD_GRAPH);
    const links = findDirectFederationLinks(graph, 'agency_stats');
    assert.equal(links.length, 2);
    assert.equal(links.every((l) => l.edge.isCrossCatalog), true);
  });

  it('filters the table that a condition belongs to', () => {
    const graph = parseFederationRecordGraph(SAMPLE_FEDERATION, SAMPLE_RECORD_GRAPH);
    const route = findFederationRoute(graph, 'spicyentities.entity-identifiers', 'spicygov.members', 2);
    assert.match(route.pythonPolars, /^df = df\.filter\(pl\.col\("t0\.entity_kind"\) == "person"\)$/m);
    assert.match(route.duckdbSql, /^WHERE t0\."entity_kind" = 'person'$/m);
  });

  it('gives no route query when the address of the record graph is unknown', () => {
    const ends = { fromCatalogId: 'refspec', fromAlias: 'agency-anchors', toCatalogId: 'spicygov', toAlias: 'members' };
    assert.equal(buildFederationRecursiveCteSql(ends), '');
    const sql = buildFederationRecursiveCteSql({ ...ends, graphUrl: 'https://data.spicygov.ai/record-graph.json' });
    assert.match(sql, /'https:\/\/data\.spicygov\.ai\/record-graph\.json'/);
    assert.doesNotMatch(sql, /all \d+ catalogs/);
  });
});
