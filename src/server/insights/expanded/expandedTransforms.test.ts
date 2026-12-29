import assert from 'node:assert/strict';
import test from 'node:test';
import type { GraphEdgeRecord } from '../../../types/graph.ts';
import { buildCsrGraphIndex } from '../../../utils/csrGraphIndex.ts';
import { createAtlas } from '../../../utils/graphKernel.ts';
import { committeeIndex, DirectoryNames, indexPeople } from '../../directory.ts';
import {
  COMPANY_OWNERSHIP_TABS,
  FORMER_OFFICIALS_TABS,
  HEARINGS_AND_WITNESSES_TABS,
} from '../../explorers/canonicalExplorerRegistry.ts';
import { transformInsiderLinkRows } from '../../explorers/datasets/ownershipInterlocksExplorer.ts';
import { transformPopularActRows } from '../../explorers/datasets/popularActChurnExplorer.ts';
import { transformRevolvingDoorExplorerRows } from '../../explorers/datasets/revolvingDoorExplorer.ts';
import {
  buildCorporateRelationshipExplorerDataset,
  filterSortPaginateExplorerRows,
  type ExplorerRow,
} from '../../explorers/explorerCore.ts';
import {
  buildLifecycleExplorerDataset,
  collectAgencyChanges,
  collectEntityChanges,
} from '../../explorers/lifecycleExplorer.ts';
import type { MultiCatalogDataCache } from '../../graph/graphTypes.ts';
import type { InsightDashboard } from '../../../types/entities.ts';
import { pickStats } from '../insightStats.ts';
import { EXPANDED_GRAPH_INSIGHT_IDS } from './expandedGraphHelpers.ts';
import { HEARING_MATCH_TABLE_ID } from './hearingIntelligenceExpandedInsight.ts';
import { EXPANDED_INSIGHT_REGISTRY, hydrateExpandedGraphInsights } from './registry.ts';

type EdgeKind = GraphEdgeRecord['subjectKind'];

let edgeCount = 0;
function link(
  type: GraphEdgeRecord['relationshipType'],
  [subjectId, subjectLabel, subjectKind]: [string, string, EdgeKind],
  [objectId, objectLabel, objectKind]: [string, string, EdgeKind],
  options: Partial<GraphEdgeRecord> = {}
): GraphEdgeRecord {
  edgeCount += 1;
  return {
    key: `e${edgeCount}`,
    subjectId,
    subjectLabel,
    subjectKind,
    objectId,
    objectLabel,
    objectKind,
    relationshipType: type,
    validFrom: '2024-01-01',
    isCurrent: true,
    conflict: false,
    sourceCatalog: 'spicyentities',
    ...options,
  };
}

const RAYTHEON: [string, string, EdgeKind] = ['org:rtx', 'RTX CORPORATION', 'organization'];
const HOUSE: [string, string, EdgeKind] = ['org:house', 'U.S. House of Representatives', 'organization'];
const DEFENSE: [string, string, EdgeKind] = ['org:dod', 'Defense Department', 'organization'];

function buildSyntheticMultiCatalogData(): MultiCatalogDataCache {
  const edges: GraphEdgeRecord[] = [
    link('ten_percent_owner_of', ['org:fund', 'RA CAPITAL FUND', 'organization'], ['org:1', 'Apex Holdings', 'organization']),
    link('ten_percent_owner_of', ['org:fund2', 'RA CAPITAL NEXUS', 'organization'], ['org:1', 'Apex Holdings', 'organization']),
    // The same subsidiary listed twice must count once.
    link('ultimate_parent', ['org:s1', 'Collins Aerospace', 'organization'], RAYTHEON),
    link('ultimate_parent', ['org:s1', 'Collins Aerospace', 'organization'], RAYTHEON, { validFrom: '2020-01-01', isCurrent: false }),
    link('ultimate_parent', ['org:s2', 'Pratt & Whitney', 'organization'], RAYTHEON, { conflict: true }),
    link('connected_organization', ['cmte:1', 'RTX PAC', 'committee'], RAYTHEON),
    link('joint_fundraising_participant', ['person:s', 'Jeanne Shaheen', 'person'], ['cmte:2', 'SHAHEEN VICTORY FUND', 'committee']),
    link('joint_fundraising_participant', ['person:s', 'Jeanne Shaheen', 'person'], ['cmte:3', 'NEW HAMPSHIRE SENATE 2020', 'committee'], { isCurrent: false }),
    link('joint_fundraising_participant', ['person:h', 'Heidi Heitkamp', 'person'], ['cmte:2', 'SHAHEEN VICTORY FUND', 'committee']),
    link('former_official_of', ['person:1', 'Sara Sendek', 'person'], HOUSE, { validFrom: '2026-12-04' }),
    link('former_official_of', ['person:2', 'Noah Pollak', 'person'], HOUSE, { validFrom: '2026-12-03' }),
    link('former_official_of', ['person:2', 'Noah Pollak', 'person'], ['org:tr', 'Treasury Department', 'organization'], { validFrom: '2026-12-03' }),
    link('testified_representing', ['person:3', 'Lloyd Austin', 'person'], DEFENSE),
    link('testified_representing', ['person:3', 'Lloyd Austin', 'person'], DEFENSE, { validFrom: '2023-01-01' }),
    link('testified_representing', ['person:4', 'Mark Milley', 'person'], DEFENSE),
  ];
  // One fund reported as a director of two companies.
  const boardEdges = [
    link('director_of', ['org:fund', 'RA CAPITAL FUND', 'organization'], ['org:1', 'Apex Holdings', 'organization']),
    link('director_of', ['org:fund', 'RA CAPITAL FUND', 'organization'], ['org:2', 'Beacon Systems', 'organization']),
    // Two people on the same two boards.
    ...['1', '2'].flatMap((n) => [
      link('director_of', [`person:d${n}`, `Doe Jane ${n}`, 'person'], ['org:1', 'Apex Holdings', 'organization']),
      link('director_of', [`person:d${n}`, `Doe Jane ${n}`, 'person'], ['org:3', 'Cedar Foods', 'organization']),
    ]),
  ];
  const names = new DirectoryNames();

  return {
    boardEdges,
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
        date_basis: 'Reorganization Plan No. 3 of 1970; the EPA site refused the fetch (HTTP 403) and was not read',
        originals: ['urn:ref:federal-register-agency:1'],
        result: 'urn:ref:federal-register-agency:145',
        records: [],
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
    topicSlugFor: () => undefined,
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
    relationshipCounts: {},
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
        occasion: 'CHRG-118shrg50001',
        chamber: 'senate',
        witness_name: 'Older Witness',
        witness_org: 'Apex Holdings',
      },
      {
        decision_event_id: 'wd2',
        as_of: '2026-01-10',
        decision: 'accept',
        rule: 'exact',
        witness_key: 'wk2',
        witness_key_current: 'wk2',
        lda_lobbyist_id: '101',
        occasion: 'CHRG-119shrg60001',
        chamber: 'senate',
        witness_name: 'Newer Witness',
        witness_org: 'Beacon Systems',
      },
    ],
    lifecycleEvents: [
      {
        event_id: 'lc1',
        entity_id: 'org:1',
        entity_kind: 'organization',
        event_kind: 'merged',
        effective_on: '2025-05-01',
        related_entity_id: 'org:2',
        evidence: 'ss-uwj0 (lda-lobbyists@v1, reconciler:ss-uwj0): Wave 3B merged person:0156a9cc',
      },
      {
        event_id: 'lc2',
        entity_id: 'person:0156a9cc40726595',
        entity_kind: 'person',
        event_kind: 'merged',
        effective_on: '2025-06-01',
        related_entity_id: 'person:77',
        evidence: 'ss-uwj0',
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
    inactiveNames: new Map([
      ['org:1', 'Apex Holdings'],
      ['org:2', 'Beacon Systems'],
    ]),
    orgIdByExternalId: new Map(),
    committeeOrgIdByCode: new Map(),
    edgeCountByEntityId: new Map(),
  };
}

test('EXPANDED_INSIGHT_REGISTRY covers all 9 expanded graph insight IDs', () => {
  const keys = Object.keys(EXPANDED_INSIGHT_REGISTRY).sort();
  assert.deepEqual(keys, [...EXPANDED_GRAPH_INSIGHT_IDS].sort());
});

const catalog = buildSyntheticMultiCatalogData();
const dashboards = new Map(hydrateExpandedGraphInsights(catalog).map((d) => [d.id, d]));

function dashboard(id: string): InsightDashboard {
  const found = dashboards.get(id);
  assert.ok(found, `${id} was not built`);
  return found;
}

function figure(id: string, key: string): string {
  const [stat] = pickStats(dashboard(id), [key]);
  assert.ok(stat, `${id} has no figure "${key}"`);
  return stat.value;
}

test('all 9 graph dashboards are built from the catalog data', () => {
  assert.deepEqual([...dashboards.keys()].sort(), [...EXPANDED_GRAPH_INSIGHT_IDS].sort());
});

test('company figures count companies, not repeated source rows', () => {
  assert.equal(figure('insight-corporate-shadow-footprint', 'subsidiaries'), '2');
  assert.equal(figure('insight-corporate-shadow-footprint', 'sponsored-pacs'), '1');
  const { cardHeadline, plainSummary } = dashboard('insight-corporate-shadow-footprint');
  assert.match(cardHeadline, /^Federal records link 2 subsidiaries to \d+ parent compan/);
  assert.doesNotMatch(plainSummary, /more subsidiaries/);
});

test('the joint fundraising finding says only that the source names a candidate', () => {
  const page = dashboard('insight-jfc-coalitions');
  assert.match(page.cardHeadline, /^Jeanne Shaheen is named on \d+ joint fundraising committees/);
  const text = JSON.stringify(page);
  assert.doesNotMatch(text, /taken part in \d|[Ss]hared by \d+ candidates/);
  // One of the test committees names two candidates; every other names one.
  assert.match(page.comparisonChart.subtitle, /names only one candidate for \d+ of the \d+ joint committees/);
});

test('shared directors are found as pairs of companies, and identical filers share a row', () => {
  assert.equal(figure('insight-ownership-interlocks', 'owners'), '2');
  assert.equal(figure('insight-ownership-interlocks', 'shared-director-companies'), '3');
  const [owners, directors] = dashboard('insight-ownership-interlocks').tables;
  assert.equal(owners.rows.length, 1);
  assert.match(owners.rows[0].cells.investor, /and 1 affiliate with the same list$/);
  assert.ok(directors.rows.some((row) => /^Doe Jane 1 and 1 other on the same boards$/.test(row.cells.investor)));
  assert.match(dashboard('insight-ownership-interlocks').cardHeadline, /^.+ reported stakes above 10% in 1 compan.+ no other investor reported more$/);
});

test('joint fundraising ranks candidates and labels the committee by its own role', () => {
  const jfc = dashboard('insight-jfc-coalitions');
  assert.equal(figure('insight-jfc-coalitions', 'joint-committees'), '2');
  assert.equal(jfc.comparisonChart.points[0].label, 'Jeanne Shaheen');
  assert.equal(jfc.comparisonChart.points[0].primaryValue, 2);
  const [current, past] = jfc.tables[1].rows;
  assert.deepEqual([current.cells.role, current.cells.members, current.cells.status], ['Joint fundraising committee', '2', 'Yes']);
  assert.equal(past.cells.status, 'No');
});

test('former officials are counted as people and listed apart from source disagreements', () => {
  const conflicts = dashboard('insight-pre-flagged-conflicts');
  assert.equal(figure('insight-pre-flagged-conflicts', 'former-officials'), '2');
  assert.equal(figure('insight-pre-flagged-conflicts', 'top-former-employer'), '2');
  assert.equal(figure('insight-pre-flagged-conflicts', 'disagreements'), '1');
  const [officials, disagreements] = conflicts.tables;
  assert.deepEqual(officials.rows.map((r) => r.cells.person), ['Sara Sendek', 'Noah Pollak', 'Noah Pollak']);
  assert.deepEqual(disagreements.rows.map((r) => r.cells.subject), ['Pratt & Whitney']);
});

test('hearing figures count people once and list the newest Congress first', () => {
  const hearings = dashboard('insight-hearing-intelligence');
  assert.equal(figure('insight-hearing-intelligence', 'witnesses'), '2');
  assert.equal(figure('insight-hearing-intelligence', 'witness-appearances'), '2');
  assert.equal(figure('insight-hearing-intelligence', 'videos'), '42');
  const matches = hearings.tables.find((t) => t.id === HEARING_MATCH_TABLE_ID);
  assert.deepEqual(matches?.rows.map((r) => r.cells.witness), ['Newer Witness', 'Older Witness']);
  assert.match(matches?.subtitle ?? '', /most recent Congress/);
});

test('changes to records show names and plain reasons, never IDs or pipeline logs', () => {
  const changes = dashboard('insight-catalog-integrity');
  assert.equal(figure('insight-catalog-integrity', 'record-changes'), '2');
  const table = changes.tables.at(-1);
  assert.deepEqual(table?.rows.map((r) => [r.cells.entity, r.cells.evidence]), [
    ['Apex Holdings', 'Combined with Beacon Systems'],
  ]);
  assert.match(table?.scopeNote ?? '', /^1 of 2 changes/);
});

test('an agency change does not show the research notes behind its date, or guess from them', () => {
  assert.doesNotMatch(JSON.stringify(dashboard('insight-agency-lineage').tables), /HTTP 403|Reorganization Plan|Federal Register notice/);
  assert.match(dashboard('insight-agency-lineage').plainSummary, /1 recorded reorganizations since 1970, among 1 current and former agencies/);
});

test('vocabularies are all listed, by name and without internal identifiers', () => {
  const table = dashboard('insight-topic-atlas').tables[0];
  assert.deepEqual(table.columns.map((c) => c.key), ['scheme', 'concepts']);
  assert.match(table.subtitle, /^All 1 /);
  assert.doesNotMatch(JSON.stringify(table), /urn:ref/);
});

test('the "Filter table" button of a bar opens the records that the bar counts', () => {
  const { edges, popularActs } = catalog;
  const recordTables: Record<string, [tab: string | undefined, rows: ExplorerRow[], recordsPerBar: number[]]> = {
    // Two subsidiaries, one of them on two source rows
    'insight-corporate-shadow-footprint': ['ownership', buildCorporateRelationshipExplorerDataset(edges).rows, [3]],
    'insight-ownership-interlocks': ['interlocks', transformInsiderLinkRows(edges), [1]],
    'insight-hearing-intelligence': ['witnesses', transformRevolvingDoorExplorerRows(edges, 'witnesses'), [3]],
    'insight-pre-flagged-conflicts': ['former', transformRevolvingDoorExplorerRows(edges, 'former'), [2, 1]],
    'insight-popular-act-churn': [undefined, transformPopularActRows(popularActs), [1]],
    'insight-agency-lineage': [undefined, buildLifecycleExplorerDataset(collectAgencyChanges(catalog), 'agencies').rows, [1]],
    'insight-catalog-integrity': [undefined, buildLifecycleExplorerDataset(collectEntityChanges(catalog), 'entities').rows, [2]],
  };
  for (const [id, [tab, rows, expected]] of Object.entries(recordTables)) {
    const filters = dashboard(id).comparisonChart.points.map((p) => p.tableFilter);
    assert.deepEqual(filters.map((f) => f?.tab), expected.map(() => tab), id);
    assert.deepEqual(filters.map((f) => filterSortPaginateExplorerRows(rows, f ?? {}).totalRows), expected, id);
  }
  // An unknown tab would silently open the first one
  const tabIds = [COMPANY_OWNERSHIP_TABS, FORMER_OFFICIALS_TABS, HEARINGS_AND_WITNESSES_TABS].flat().map((t) => t.id);
  for (const [tab] of Object.values(recordTables)) assert.ok(!tab || tabIds.includes(tab), tab);
});

test('two parents with one name get no button, because it would open the records of both', () => {
  const parentOf = (parentId: string, name: string, child: string) =>
    link('ultimate_parent', [`org:${child}`, child, 'organization'], [parentId, name, 'organization']);
  const edges = [
    parentOf('org:a', 'SUMMIT HOLDINGS', 'one'),
    parentOf('org:b', 'Summit Holdings', 'two'),
    parentOf('org:c', 'APEX CORPORATION', 'three'),
  ];
  const insights = hydrateExpandedGraphInsights({ ...catalog, edges });
  const parents = insights.find((d) => d.id === 'insight-corporate-shadow-footprint');
  assert.deepEqual(
    parents?.comparisonChart.points.map((p) => [p.label, Boolean(p.tableFilter)]).sort(),
    [['Apex Corporation', true], ['Summit Holdings', false], ['Summit Holdings', false]]
  );
});
