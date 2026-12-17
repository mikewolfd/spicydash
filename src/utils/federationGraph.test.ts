import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  findDirectFederationLinks,
  findFederationRoute,
  getSuggestedFederationTargets,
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

  it('finds multi-hop bidirectional routes across 4 catalogs and emits executable DuckDB SQL', () => {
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
    assert.match(route.duckdbSql, /read_parquet\('https:\/\/congressional-data\.spicygov\.ai\/organizations\.parquet'\)/);
    assert.match(route.duckdbSql, /ON t1\."agency_code" = t2\."source_value"/);
    assert.match(route.pythonPolars, /pl\.scan_parquet/);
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

  it('suggests only conflict-free reachable targets with exact hop counts', () => {
    const graph = parseFederationRecordGraph(SAMPLE_FEDERATION, SAMPLE_RECORD_GRAPH);
    const targets = getSuggestedFederationTargets(
      graph,
      'spicyentities.organization-crosswalk',
      6
    );
    const keys = targets.map((t) => t.key);
    assert.ok(keys.includes('congressional-tech.organizations'));
    assert.ok(!keys.includes('spicygov.members')); // blocked by nulls:reject and when conflict
    const ctOrg = targets.find((t) => t.key === 'congressional-tech.organizations');
    assert.equal(ctOrg?.hops, 3);
  });
});
