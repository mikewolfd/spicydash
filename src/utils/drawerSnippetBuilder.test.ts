import assert from 'node:assert/strict';
import test from 'node:test';
import type {
  CatalogRelationship,
  FederationGraphPayload,
  FederationNodeSummary,
} from '../types/catalog.ts';
import type { DirectFederationLink } from './federationGraph.ts';
import {
  buildCatalogDatasetUrl,
  buildDrawerSnippets,
  buildUnifiedDrawerJoins,
  copyLabelForTab,
  partitionPreviewColumns,
  resolveDrawerTabState,
} from './drawerSnippetBuilder.ts';

function node(alias: string, index: number, catalogId = 'spicygov'): FederationNodeSummary {
  return {
    index,
    key: `${catalogId}.${alias}`,
    alias,
    catalogId,
    catalogTitle: 'SpicyGov Core',
    datasetTitle: alias,
    location: `https://data.spicygov.ai/${alias}.parquet`,
  };
}

function link(local: FederationNodeSummary, peer: FederationNodeSummary, localFields: string[], peerFields: string[]): DirectFederationLink {
  return {
    edge: {
      id: `${local.alias}-${peer.alias}`,
      origin: 'catalog',
      nulls: 'skip',
      isCrossCatalog: false,
      sourceNode: peer.index,
      targetNode: local.index,
      sourceKey: peer.key,
      targetKey: local.key,
      sourceCatalogId: peer.catalogId,
      targetCatalogId: local.catalogId,
      sourceAlias: peer.alias,
      targetAlias: local.alias,
      sourceFields: peerFields,
      targetFields: localFields,
      sourceWhen: [],
      targetWhen: [],
    },
    direction: 'reverse',
    localNode: local,
    peerNode: peer,
    localFields,
    peerFields,
  };
}

function relationship(sourceTable: string, sourceFields: string[], targetTable: string, targetFields: string[]): CatalogRelationship {
  return {
    id: `${sourceTable}-${targetTable}-${sourceFields.join('-')}`,
    sourceTable,
    sourceFields,
    targetTable,
    targetFields,
    resolution: 'optional',
    meaning: '',
  };
}

test('a join is listed once when the selected table is the target and the field names differ', () => {
  const joins = buildUnifiedDrawerJoins(
    [link(node('members', 0), node('member-terms', 1), ['bioguide_id'], ['member_id'])],
    [relationship('member_terms', ['member_id'], 'members', ['bioguide_id'])],
    'members'
  );
  assert.equal(joins.length, 1);
  assert.equal(joins[0].joinKeysLabel, 'bioguide_id = member_id');

  const catalogOnly = buildUnifiedDrawerJoins(
    [],
    [relationship('member_terms', ['member_id'], 'members', ['bioguide_id'])],
    'members'
  );
  assert.equal(catalogOnly[0].joinKeysLabel, 'bioguide_id = member_id');
});

test('every join is listed, however many there are', () => {
  const relationships = Array.from({ length: 30 }, (_, i) =>
    relationship('fec_committees', ['committee_id'], `fec_table_${i}`, ['committee_id'])
  );
  assert.equal(buildUnifiedDrawerJoins([], relationships, 'fec_committees').length, 30);
});

test('SQL and Python for a linked catalog file keep the same record filter', () => {
  const events = node('agency-registry-events', 0, 'refspec');
  const graph: FederationGraphPayload = {
    releaseId: 'r1', releaseShortId: 'r1', schemaVersion: 'ddk-federation-v1',
    graphUrl: 'https://data.spicygov.ai/record-graph.json', catalogs: [], nodes: [events], edges: [], nodeCount: 1, edgeCount: 0, crossCatalogBridgeCount: 0,
  };
  const build = (whereSql?: string) =>
    buildDrawerSnippets({
      queryMode: 'single',
      activeTrail: null,
      activeRecipe: null,
      activeJoin: null,
      federationLinks: [],
      catalogRelationships: [],
      effectiveTables: [
        { tableName: 'oira_reviews', plainRole: '', filterHint: '', whereSql: "agency_code = 'EPA'" },
        { tableName: events.key, plainRole: '', filterHint: '', whereSql },
      ],
      selectedTable: events.key,
      liveDdkIndex: null,
      federationGraph: graph,
    });

  const filtered = build("event_kind = 'merged'");
  assert.match(filtered.duckdb, /WHERE event_kind = 'merged'\nLIMIT 100;/);
  assert.match(filtered.python, /WHERE event_kind = 'merged'\nLIMIT 500/);

  const unfiltered = build();
  assert.doesNotMatch(unfiltered.duckdb + unfiltered.python, /WHERE|EPA/);
});

test('the Python tab does not promise one library and R tab is always available', () => {
  const snippets = { duckdb: 'sql', cte: 'cte', python: 'py', r: 'r code', cli: 'curl' };
  for (const mode of ['trails', 'single', 'join'] as const) {
    const { availableTabs } = resolveDrawerTabState(mode, 'python', snippets);
    assert.equal(availableTabs.find((tab) => tab.id === 'python')?.label, 'Python');
    assert.equal(availableTabs.find((tab) => tab.id === 'r')?.label, 'R');
  }
  assert.equal(copyLabelForTab('duckdb'), 'Copy SQL');
  assert.equal(copyLabelForTab('python'), 'Copy Python');
  assert.equal(copyLabelForTab('r'), 'Copy R');
  assert.equal(copyLabelForTab('cli'), 'Copy command');
  assert.equal(copyLabelForTab('chart'), 'Copy chart SQL');
});

test('chartSql hook exposes Chart SQL tab with sqlNote preserved as leading SQL comments', () => {
  const built = buildDrawerSnippets({
    queryMode: 'single',
    activeTrail: null,
    activeRecipe: null,
    activeJoin: null,
    federationLinks: [],
    catalogRelationships: [],
    effectiveTables: [{ tableName: 'cms_part_d_drug_spending', plainRole: 'Part D', filterHint: '' }],
    selectedTable: 'cms_part_d_drug_spending',
    liveDdkIndex: null,
    federationGraph: null,
    chartSql: {
      title: 'Top Part D drugs',
      sql: "SELECT brand_name, SUM(total_spending) FROM part_d WHERE aggregation_level = 'all_manufacturers' GROUP BY 1;",
      note: "Filter aggregation_level = 'all_manufacturers' to avoid 2x double counting.",
    },
  });
  assert.match(built.chart ?? '', /^-- Reproduce: Top Part D drugs\n-- Filter aggregation_level = 'all_manufacturers'/);
  assert.match(built.chart ?? '', /SELECT brand_name/);
  assert.match(built.r, /arrow::read_parquet|read_parquet/);
  const { effectiveToolTab, activeCode, availableTabs } = resolveDrawerTabState('single', 'chart', built);
  assert.equal(effectiveToolTab, 'chart');
  assert.equal(availableTabs[0]?.id, 'chart');
  assert.equal(activeCode, built.chart);
});

test('buildCatalogDatasetUrl deep-links directly to catalog dataset page', () => {
  const partD = node('cms-part-d-drug-spending', 0, 'spicygov');
  const graph: FederationGraphPayload = {
    releaseId: 'r1',
    releaseShortId: 'r1',
    schemaVersion: 'ddk-federation-v1',
    graphUrl: 'https://data.govdataatlas.com/record-graph.json',
    catalogs: [],
    nodes: [partD],
    edges: [],
    nodeCount: 1,
    edgeCount: 0,
    crossCatalogBridgeCount: 0,
  };
  assert.equal(
    buildCatalogDatasetUrl({ catalogId: 'spicygov', selectedTable: 'cms_part_d_drug_spending', federationGraph: graph }),
    'https://catalog.govdataatlas.com/dataset?catalog=spicygov&dataset=cms-part-d-drug-spending'
  );
  assert.equal(
    buildCatalogDatasetUrl({ catalogId: 'spicyentities', selectedTable: 'spicyentities.entity_labels', federationGraph: null }),
    'https://catalog.govdataatlas.com/dataset?catalog=spicyentities&dataset=entity-labels'
  );
});

test('internal columns stay behind the technical toggle', () => {
  const columns = ['drug_name', 'observation_id', '_row', 'source_locator', 'ingested_on', 'raw_json', 'total_spending'];
  const row = Object.fromEntries(columns.map((c) => [c, '1']));
  assert.deepEqual(partitionPreviewColumns(columns, [row]), {
    readableColumns: ['drug_name', 'total_spending'],
    technicalColumns: ['observation_id', '_row', 'source_locator', 'ingested_on', 'raw_json'],
  });
});
