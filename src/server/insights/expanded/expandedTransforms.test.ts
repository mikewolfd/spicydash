import assert from 'node:assert/strict';
import test from 'node:test';
import type { GraphEdgeRecord } from '../../../types/graph.ts';
import { buildCsrGraphIndex } from '../../../utils/csrGraphIndex.ts';
import { createAtlas } from '../../../utils/graphKernel.ts';
import { committeeIndex, DirectoryNames, indexPeople } from '../../directory.ts';
import type { MultiCatalogDataCache } from '../../graph/graphTypes.ts';
import { EXPANDED_GRAPH_INSIGHT_IDS } from './expandedGraphHelpers.ts';
import { EXPANDED_INSIGHT_REGISTRY, hydrateExpandedGraphInsights } from './registry.ts';

function buildSyntheticMultiCatalogData(): MultiCatalogDataCache {
  const edges: GraphEdgeRecord[] = [
    {
      key: 'e1',
      subjectId: 'person:1',
      subjectLabel: 'Jane Director',
      subjectKind: 'person',
      objectId: 'org:1',
      objectLabel: 'Apex Holdings',
      objectKind: 'organization',
      relationshipType: 'director_of',
      validFrom: '2024-01-01',
      isCurrent: true,
      conflict: false,
      sourceCatalog: 'spicyentities',
    },
    {
      key: 'e2',
      subjectId: 'person:1',
      subjectLabel: 'Jane Director',
      subjectKind: 'person',
      objectId: 'org:2',
      objectLabel: 'Beacon Systems',
      objectKind: 'organization',
      relationshipType: 'ten_percent_owner_of',
      validFrom: '2024-02-01',
      isCurrent: true,
      conflict: true,
      sourceCatalog: 'spicyentities',
    },
    {
      key: 'e3',
      subjectId: 'org:3',
      subjectLabel: 'Victory JFC',
      subjectKind: 'organization',
      objectId: 'org:4',
      objectLabel: 'State Party Committee',
      objectKind: 'organization',
      relationshipType: 'joint_fundraising_participant',
      validFrom: '2024-03-01',
      isCurrent: true,
      conflict: false,
      sourceCatalog: 'spicyentities',
    },
  ];
  const names = new DirectoryNames();

  return {
    loadedAt: Date.now(),
    statuses: [
      {
        id: 'refspec',
        title: 'Reference Catalog',
        releaseShortId: '2026-01',
        status: 'live',
        tableCount: 10,
        totalRows: 1000,
      },
    ],
    federationGraph: {
      releaseId: '2026-01',
      releaseShortId: '2026-01',
      schemaVersion: '1',
      graphUrl: 'https://federation.example.test/graph.json',
      nodeCount: 15,
      edgeCount: 24,
      crossCatalogBridgeCount: 8,
      catalogs: [
        {
          id: 'refspec',
          title: 'Reference Catalog',
          url: 'https://refspec.example.test',
          nodeCount: 7,
          crossCatalogBridgeCount: 4,
        },
        {
          id: 'spicyentities',
          title: 'Entities Catalog',
          url: 'https://spicyentities.example.test',
          nodeCount: 8,
          crossCatalogBridgeCount: 4,
        },
      ],
      nodes: [],
      edges: [],
    },
    refspecRelease: '2026-01',
    entitiesRelease: '2026-01',
    refspecUpdatedDate: 'Jan 15, 2026',
    entitiesUpdatedDate: 'Jan 15, 2026',
    projectedAsOfDate: 'Jan 15, 2026',
    witnessAsOfDate: 'Jan 15, 2026',
    identifierDefinitions: [],
    identifierDefinitionsUrl: '',
    agencies: [
      {
        resource_iri: 'urn:ref:federal-register-agency:145',
        fr_id: '145',
        slug: 'epa',
        name: 'Environmental Protection Agency',
        short_name: 'EPA',
        parent: '',
        regulations_gov_codes: ['EPA'],
        current_successors: [],
      },
    ],
    agencyAliases: [],
    agencySuccessors: [],
    externalEntityIdMap: new Map(),
    agencyEvents: [
      {
        event_id: 'ev1',
        effective_date: '1970-12-02',
        date_basis: 'exact',
        originals: ['urn:ref:federal-register-agency:1'],
        result: 'urn:ref:federal-register-agency:145',
      },
    ],
    popularActs: [
      {
        name: 'Clean Water Act',
        name_key: 'clean water act',
        table3_key: 'Pub. L. 92-500',
        usc_title: '33',
        usc_section: '1251',
        release_point: '119-10',
        statutes_at_large_volume: '86',
        statutes_at_large_page: '816',
      },
    ],
    atlasSchemes: [{ scheme: 'urn:ref:scheme:crs', name: 'CRS Subjects' }],
    atlas: createAtlas([], [], new Map()),
    atlasConcepts: [
      {
        resource: 'urn:ref:concept:energy',
        pref_label: 'Energy',
        definition: 'Energy policy',
        scheme: 'urn:ref:scheme:crs',
        notations_json: '',
      },
    ],
    atlasRelations: [],
    edges,
    csrIndex: buildCsrGraphIndex(edges),
    relationshipCounts: {
      director_of: 1,
      ten_percent_owner_of: 1,
      joint_fundraising_participant: 1,
    },
    conflictEdgeCount: 1,
    witnessDecisions: [
      {
        decision_event_id: 'wd1',
        as_of: '2026-01-10',
        decision: 'accept',
        rule: 'exact',
        witness_key: 'wk1',
        witness_key_current: 'wk1',
        lda_lobbyist_id: '101',
        occasion: '2025-11-01',
        chamber: 'senate',
        witness_name: 'Jane Director',
        witness_org: 'Apex Holdings',
      },
    ],
    lifecycleEvents: [
      {
        event_id: 'lc1',
        entity_id: 'org:1',
        entity_kind: 'organization',
        event_kind: 'renamed',
        effective_on: '2025-05-01',
        related_entity_id: 'org:2',
        evidence: 'SEC',
      },
    ],
    entityRedirects: [
      {
        superseded_id: 'org:old',
        entity_kind: 'organization',
        current_id: 'org:1',
        reason: 'merger',
        since: '2025-05-01',
      },
    ],
    congressionalCommittees: [],
    committees: committeeIndex([], new Map()),
    congressionalChannels: [
      {
        handle: '@senatecommerce',
        channel_id: 'ch1',
        system_code: 'SSCM',
        committee_label: 'Senate Commerce',
        role: 'majority',
        title: 'Senate Commerce Committee',
      },
    ],
    congressionalRecordingCount: 42,
    people: indexPeople([], [], names),
    names,
    agencyOrg: new Map(),
    agencyByOrg: new Map(),
    orgMetaById: new Map(),
    inactiveNames: new Map(),
    orgIdByExternalId: new Map(),
    committeeOrgIdByCode: new Map(),
    edgeCountByEntityId: new Map(),
  };
}

test('EXPANDED_INSIGHT_REGISTRY covers all 9 expanded graph insight IDs', () => {
  const keys = Object.keys(EXPANDED_INSIGHT_REGISTRY).sort();
  assert.deepEqual(keys, [...EXPANDED_GRAPH_INSIGHT_IDS].sort());
});

test('hydrateExpandedGraphInsights hydrates all 9 graph dashboards from synthetic catalog data', () => {
  const dashboards = hydrateExpandedGraphInsights(buildSyntheticMultiCatalogData());
  assert.equal(dashboards.length, EXPANDED_GRAPH_INSIGHT_IDS.length);
  const ids = dashboards.map((d) => d.id).sort();
  assert.deepEqual(ids, [...EXPANDED_GRAPH_INSIGHT_IDS].sort());
  for (const dashboard of dashboards) {
    assert.ok(dashboard.cardStats.length > 0, `Expected cardStats on ${dashboard.id}`);
    assert.ok(dashboard.tables.length > 0, `Expected tables on ${dashboard.id}`);
  }
});

test('relationship dashboards rank named entities instead of charting record counts', () => {
  const byId = new Map(
    hydrateExpandedGraphInsights(buildSyntheticMultiCatalogData()).map((d) => [d.id, d])
  );
  const jfc = byId.get('insight-jfc-coalitions');
  assert.equal(jfc?.comparisonChart.id, 'joint-fundraising-ranking');
  assert.equal(jfc?.comparisonChart.points[0].primaryValue, 1);
  assert.match(jfc?.takeaways[0] ?? '', /most joint fundraising links: 1/);

  const owners = byId.get('insight-ownership-interlocks');
  assert.equal(owners?.comparisonChart.id, 'ownership-board-ranking');
  assert.equal(owners?.comparisonChart.points[0].label, 'Jane Director');

  // This release has no parent links, so the measured counts stand in for the ranking.
  const parents = byId.get('insight-corporate-shadow-footprint');
  assert.notEqual(parents?.comparisonChart.id, 'corporate-parent-ranking');
  assert.ok((parents?.comparisonChart.points.length ?? 0) > 0);
});
