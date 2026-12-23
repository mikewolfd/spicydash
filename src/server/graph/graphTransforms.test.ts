import { formatRelationshipLabel } from '../../utils/formatters.ts';
import assert from 'node:assert/strict';
import test from 'node:test';
import type { GraphEdgeRecord } from '../../types/graph.ts';
import {
  humanizeRelationshipEndpointLabel,
  paginateEntityRelationships,
} from '../../utils/relationshipPages.ts';
import { buildCsrGraphIndex } from '../../utils/csrGraphIndex.ts';
import { DirectoryNames, indexPeople } from '../directory.ts';
import {
  buildFccSlice,
  buildOiraSlice,
  indexGaoReportsAndRecommendations,
  mergeAgencyActivitySlices,
  normalizeFccActivityFilings,
  normalizeOiraActivityRows,
} from './agencyActivitySlices.ts';
import { transformExecutiveOrderRows } from './eoArchive.ts';
import {
  archetypeForOrgKind,
  buildAgencyAliases,
  buildAgencyAndCommitteeNameMaps,
  buildEnrichedWitnessDecisions,
  buildProjectedGraphEdges,
} from './graphIndexBuilders.ts';
import {
  neighborhoodDestinations,
  pathDestinations,
} from './graphQueries.ts';
import {
  matchDirectExecutiveOrderSearch,
  matchPopularActSearchRows,
} from './graphSearch.ts';
import { readCongressionalTables } from './graphStore.ts';
import type { MultiCatalogDataCache, OrgEntityMeta, RefspecAgencyRow } from './graphTypes.ts';
import { readParquetFromUrl, withParquetSlot } from './parquetLoaders.ts';

test('transformExecutiveOrderRows normalizes and sorts newest first', () => {
  const rows = transformExecutiveOrderRows([
    {
      executive_order_number: '14001',
      document_number: '2021-01001',
      signing_date: '2021-01-20',
      publication_date: '2021-01-25',
      title: 'Earlier Order',
      president_name: 'Joseph R. Biden Jr.',
      body_text: 'Body A',
      offered_renditions_json: null,
      raw_metadata_json: '',
    },
    {
      executive_order_number: '14100',
      document_number: '2024-05000',
      signing_date: '2024-06-01',
      publication_date: '2024-06-05',
      title: 'Newer Order',
      president_name: 'Joseph R. Biden Jr.',
      body_text: 'Body B',
      offered_renditions_json: null,
      raw_metadata_json: '',
    },
  ]);
  assert.equal(rows.length, 2);
  assert.equal(rows[0]?.eoNumber, '14100');
  assert.equal(rows[1]?.eoNumber, '14001');
});

test('agency activity normalizers transform OIRA, GAO, and FCC slices cleanly', () => {
  const oira = normalizeOiraActivityRows([
    {
      rin: '2060-AV01',
      agency_code: '2060',
      agency_name: 'EPA',
      title: 'Air Rule',
      stage: 'Final Rule',
      review_status: 'Concluded',
      received_date: '2025-02-01',
      economically_significant: 'true',
    },
  ]);
  assert.equal(oira.length, 1);
  assert.equal(oira[0]?.econSignificant, true);

  const { gaoRecs, gaoReportsByNumber } = indexGaoReportsAndRecommendations(
    [
      {
        report_id: 'r1',
        report_number: 'GAO-25-100',
        title: 'Clean Water Oversight',
        published_date: '2025-01-10',
        url: 'https://www.gao.gov/products/gao-25-100',
      },
    ],
    [
      {
        recommendation_id: 'rec-1',
        report_id: 'r1',
        recommendation_number: '1',
        publication_number: 'GAO-25-100',
        publication_title: 'Clean Water Oversight',
        recommendation: 'Track grants consistently.',
        agency: 'Environmental Protection Agency',
        status: 'Open',
        listed_open: true,
      },
    ]
  );
  assert.equal(gaoReportsByNumber.get('GAO-25-100')?.title, 'Clean Water Oversight');
  assert.equal(gaoRecs.length, 1);
  assert.equal(gaoRecs[0]?.listedOpen, true);

  const fcc = normalizeFccActivityFilings([
    {
      id_submission: '9001',
      proceedings: [{ name: '23-108' }],
      filers: [{ name: 'Public Knowledge' }],
      bureaus: [{ name: 'Wireline Competition Bureau' }],
      date_received: '2025-03-01',
      submission_type: 'Comment',
    },
  ]);
  assert.equal(fcc.fccFilings.length, 1);
  assert.equal(fcc.fccFilings[0]?.docket, '23-108');
  assert.equal(fcc.fccProceedingCounts.get('23-108'), 1);
});

test('buildProjectedGraphEdges and buildEnrichedWitnessDecisions resolve labels and conflict counts', () => {
  const people = indexPeople([], [], new DirectoryNames());
  const { agencyNameByIri, committeeNameByCode } = buildAgencyAndCommitteeNameMaps(
    [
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
    []
  );
  const { edges, relationshipCounts, conflictEdgeCount } = buildProjectedGraphEdges(
    [
      {
        relationship_key: 'k1',
        relationship_type: 'former_official_of',
        subject_entity_id: 'person:a1',
        subject_kind: 'person',
        subject_identifier: 'Jane Doe',
        subject_label: 'Jane Doe',
        object_entity_id: 'org:epa',
        object_kind: 'agency',
        object_identifier: 'urn:ref:federal-register-agency:145',
        object_label: 'urn:ref:federal-register-agency:145',
        valid_from: '2024-01-01',
        is_current: false,
        conflict: true,
        as_of: '2025-01-01',
      },
    ],
    people,
    new Map(),
    agencyNameByIri,
    committeeNameByCode
  );
  assert.equal(edges.length, 1);
  assert.equal(edges[0]?.objectLabel, 'Environmental Protection Agency');
  assert.equal(relationshipCounts.former_official_of, 1);
  assert.equal(conflictEdgeCount, 1);

  const enriched = buildEnrichedWitnessDecisions(
    [
      {
        decision_event_id: 'd1',
        as_of: '2025-01-15',
        decision: 'accept',
        rule: 'exact',
        witness_key: 'wk1',
        witness_key_current: 'wk1',
        lda_lobbyist_id: '123',
        occasion: '2025-01-10',
        chamber: 'senate',
      },
    ],
    [
      {
        witness_key: 'wk1',
        name: 'Jane Doe',
        organization: 'Acme Corp',
        position: 'VP',
        package_id: 'CHRG-119shrg1',
      },
    ]
  );
  assert.equal(enriched.witnessDecisions[0]?.witness_name, 'Jane Doe');
  assert.equal(enriched.maxWitnessAsOfIso, '2025-01-15');
});

test('graphSearch pure matchers and paginateEntityRelationships filter and paginate', () => {
  const actMatches = matchPopularActSearchRows(
    [
      {
        name: 'Clean Water Act',
        name_key: 'clean water act',
        table3_key: '92-500',
        usc_title: '33',
        usc_section: '1251',
        release_point: '119-10',
        statutes_at_large_volume: '86',
        statutes_at_large_page: '816',
      },
    ],
    'Clean Water',
    false
  ).matches;
  assert.equal(actMatches.length, 1);
  assert.equal(actMatches[0]?.title, 'Clean Water Act');
  assert.equal(actMatches[0]?.archetypeLabel, 'Federal law');
  assert.match(actMatches[0]?.subtitle ?? '', /Public Law 92-500/);

  const eoHit = matchDirectExecutiveOrderSearch('EO 14008', [
    {
      eoNumber: '14008',
      documentNumber: '2021-02177',
      signingDate: '2021-01-27',
      publicationDate: '2021-02-01',
      title: 'Climate Crisis',
      president: 'Joseph R. Biden Jr.',
      bodyText: '',
      rawMetadataJson: '',
      htmlUrl: 'https://www.federalregister.gov/d/2021-02177',
    },
  ]);
  assert.equal(eoHit?.key, '14008');

  const page = paginateEntityRelationships({
    rawAllEdges: [
      {
        key: 'e1',
        subjectId: 'p1',
        subjectLabel: 'Alice Smith',
        subjectKind: 'person',
        objectId: 'o1',
        objectLabel: 'Acme Corp',
        objectKind: 'organization',
        relationshipType: 'director_of',
        isCurrent: true,
        conflict: false,
        sourceCatalog: 'spicyentities',
      },
      {
        key: 'e2',
        subjectId: 'p2',
        subjectLabel: 'Bob Jones',
        subjectKind: 'person',
        objectId: 'o1',
        objectLabel: 'Acme Corp',
        objectKind: 'organization',
        relationshipType: 'former_official_of',
        isCurrent: false,
        conflict: true,
        sourceCatalog: 'spicyentities',
      },
    ],
    canonicalId: 'o1',
    key: 'o1',
    entityTitle: 'Acme Corp',
    role: 'conflict',
    page: 1,
    pageSize: 10,
    degreeOf: () => 1,
  });
  assert.equal(page.totalRelationships, 2);
  assert.equal(page.filteredTotal, 1);
  assert.equal(page.relationships[0]?.key, 'e2');
});

test('an order and its correction are one entry, with the correction attached', () => {
  const row = (documentNumber: string, publicationDate: string) => ({
    executive_order_number: '14388',
    document_number: documentNumber,
    signing_date: '2026-02-20',
    publication_date: publicationDate,
    title: 'Adjusting Certain Tariffs',
    president_name: 'Donald J. Trump',
  });
  const orders = transformExecutiveOrderRows([row('R1-2026-03829', '2026-02-26'), row('2026-03829', '2026-02-25')]);
  assert.equal(orders.length, 1);
  assert.equal(orders[0].documentNumber, '2026-03829');
  assert.deepEqual(orders[0].corrections?.map((c) => c.documentNumber), ['R1-2026-03829']);
  assert.equal(matchDirectExecutiveOrderSearch('R1-2026-03829', orders)?.key, '14388');
});

const oiraRow = { rin: '2060-AV01', agency_code: '2060', agency_name: 'EPA', title: 'Air Rule', received_date: '2025-02-01' };

test('the FCC sample size is the number of rows read, not the number displayed', () => {
  const filings = Array.from({ length: 400 }, (_, i) => ({
    id_submission: String(i),
    proceedings: [{ name: '23-108' }],
    filers: [{ name: `Filer ${i}` }],
    date_received: '2025-03-01',
  }));
  const slice = buildFccSlice(filings, 15_041);
  assert.equal(slice.fccSampleSize, 400);
  assert.equal(slice.fccReleaseTotalRows, 15_041);
  assert.ok(slice.fccFilings.length < 400);
});

test('a table that fails once keeps its last good rows, marked with their date', () => {
  const oira = buildOiraSlice([oiraRow], 1);
  const fcc = buildFccSlice([], 0);
  const good = mergeAgencyActivitySlices({ oira, gao: null, fcc }, null, '2026-12-20T00:00:00.000Z');
  assert.equal(good.oiraRules.length, 1);
  assert.equal(good.gaoFailed, true);

  const later = mergeAgencyActivitySlices({ oira: null, gao: null, fcc }, good, '2026-12-21T00:00:00.000Z');
  assert.equal(later.oiraFailed, false);
  assert.deepEqual(later.oiraRules, good.oiraRules);
  assert.equal(later.stale, true);
  assert.equal(later.staleAsOf, '2026-12-20T00:00:00.000Z');
  // A table that never loaded stays failed. It is not shown as empty.
  assert.equal(later.gaoFailed, true);
});

test('a congressional table that cannot be read leaves the rest of the directory usable', async () => {
  const congressional = await readCongressionalTables(null, async () => {
    throw new Error('offline');
  });
  assert.equal(congressional.available, false);
  assert.deepEqual(congressional.members, []);
});

test('a stalled table read gives its download slot back', async () => {
  const stalled = Array.from({ length: 4 }, () => withParquetSlot(() => new Promise<never>(() => {}), 20));
  const waiting = withParquetSlot(async () => 'read');
  for (const result of await Promise.allSettled(stalled)) assert.equal(result.status, 'rejected');
  assert.equal(await waiting, 'read');
  await assert.rejects(readParquetFromUrl('https://example.com/table.parquet', ['a'], 'a table'), /./);
});

const agency = (id: string, name: string, shortName: string, codes: string[] = []): RefspecAgencyRow => ({
  resource_iri: `urn:ref:federal-register-agency:${id}`,
  fr_id: id,
  slug: name.toLowerCase().replaceAll(' ', '-'),
  name,
  short_name: shortName,
  parent: '',
  regulations_gov_codes: codes,
  current_successors: [],
});

test('an acronym goes to the agency that uses it as its short name, and to none when two do', () => {
  const agencies = [
    agency('1', 'Homeland Security Department', 'DHS', ['CISA']),
    agency('2', 'First Office', 'FO'),
    agency('3', 'Field Operations', 'FO'),
  ];
  const aliases = buildAgencyAliases(agencies, new Map([[agencies[0].resource_iri, 'org:dhs']]));
  assert.equal(aliases.get('dhs'), 'org:dhs');
  assert.equal(aliases.get('cisa'), 'org:dhs');
  assert.equal(aliases.has('fo'), false);
});

const org = (orgId: string, canonicalName: string, orgKind: string, committeeSystemCode?: string): OrgEntityMeta => ({
  orgId, canonicalName, orgKind, committeeSystemCode, parentOrgId: '', secCik: '', uei: '', ein: '', fecCommitteeId: '',
  ldaRegistrantId: '', ldaClientId: '', agencyCode: '', state: '', edgeCount: 0,
});

function relationshipRow(over: Record<string, unknown>) {
  return {
    relationship_key: 'k', relationship_type: 'testified_representing',
    subject_entity_id: 'person:1', subject_kind: 'person', subject_identifier: 'Ann Lee',
    object_entity_id: 'org:epa', object_kind: 'organization', object_identifier: 'EPA',
    valid_from: '2015-01-01', valid_through: '2015-01-01', is_current: false, conflict: false, ...over,
  };
}

test('a stand-in date of unknown precision is not shown as a real date', () => {
  const { edges } = buildProjectedGraphEdges(
    [relationshipRow({ date_precision: 'unknown' }), relationshipRow({ valid_from: '2015-03-04', date_precision: 'exact_day' })],
    indexPeople([], [], new DirectoryNames()), new Map(), new Map(), new Map()
  );
  assert.deepEqual(edges.map((e) => [e.validFrom, e.datePrecision]), [[undefined, 'unknown'], ['2015-03-04', 'exact_day']]);
  assert.equal(edges[0].validThrough, undefined);
});

test('an unnamed witness or official is described without its ID', () => {
  assert.equal(humanizeRelationshipEndpointLabel('a1b2c3d4e5f6', 'testified_representing', undefined, '2024-05-01'), 'Unnamed witness (2024-05-01)');
  assert.equal(humanizeRelationshipEndpointLabel('123456', 'former_official_of'), 'Unnamed former official');
  assert.equal(humanizeRelationshipEndpointLabel('9f86d081884c', 'director_of'), 'Unnamed record');
});

const directory = (): Pick<MultiCatalogDataCache, 'people' | 'orgMetaById' | 'agencyByOrg'> => ({
  people: indexPeople(
    [{ person_id: 'person:1', canonical_name: 'Ann Lee', primary_role: 'judge', audience: 'publishable', status: 'active' }],
    [], new DirectoryNames()
  ),
  orgMetaById: new Map(
    [
      org('org:epa', 'Environmental Protection Agency', 'federal_agency'),
      org('org:cisa', 'Cybersecurity and Infrastructure Security Agency', 'federal_agency'),
      org('org:finance', 'Finance Committee', 'congressional_committee', 'ssfi00'),
      org('org:acme', 'Acme Corp', 'sec_registrant'),
    ].map((o) => [o.orgId, o])
  ),
  agencyByOrg: new Map([['org:epa', agency('145', 'Environmental Protection Agency', 'EPA')]]),
});

const edgeBetween = (key: string, subjectId: string, objectId: string, over: Partial<GraphEdgeRecord> = {}): GraphEdgeRecord => ({
  key, relationshipType: 'testified_representing', subjectId, subjectLabel: `Name of ${subjectId}`, subjectKind: 'person',
  objectId, objectLabel: `Name of ${objectId}`, objectKind: 'organization', conflict: false, sourceCatalog: 'spicyentities', ...over,
});

test('path and neighborhood answers carry the right page for every record they name', () => {
  const data = directory();
  assert.deepEqual(pathDestinations(data, { edges: [edgeBetween('e1', 'person:1', 'org:epa'), edgeBetween('e2', 'person:1', 'org:finance')] }), {
    'person:1': { kind: 'archetype', archetype: 'federal-judge', key: 'person:1' },
    'org:epa': { kind: 'archetype', archetype: 'federal-agency', key: 'urn:ref:federal-register-agency:145' },
    'org:finance': { kind: 'archetype', archetype: 'congressional-committee', key: 'ssfi00' },
  });

  const analysis = buildCsrGraphIndex([
    edgeBetween('a', 'person:1', 'org:epa'),
    edgeBetween('b', 'person:1', 'org:finance'),
    edgeBetween('c', 'person:1', 'org:acme'),
    edgeBetween('d', 'person:1', 'org:unlisted'),
  ]).analyzeNeighborhood('org:epa');
  const destinations = neighborhoodDestinations(data, analysis);
  const named = [
    ...analysis.strongestLinks.flatMap((l) => [l.target.id, ...l.bridges.map((b) => b.id)]),
    ...analysis.keystoneBridges.flatMap((k) => [k.node.id, ...k.topConnections.map((c) => c.id)]),
  ];
  assert.ok(named.includes('org:acme') && named.includes('person:1'));
  for (const id of named) assert.ok(destinations[id], `no destination for ${id}`);
  assert.deepEqual(destinations['org:unlisted'], { kind: 'none' });
});

test('an agency without a Federal Register entry opens the organization profile', () => {
  assert.deepEqual(pathDestinations(directory(), { edges: [edgeBetween('e', 'person:1', 'org:cisa')] })['org:cisa'], {
    kind: 'archetype',
    archetype: 'corporate-family',
    key: 'org:cisa',
  });
  assert.equal(archetypeForOrgKind('federal_agency', true), 'federal-agency');
});

test('all records of one person stay together, and paging by connection never splits them', () => {
  // Nine people testified for one organization. The first also did so in seven other years.
  const edges = [
    ...Array.from({ length: 8 }, (_, i) => edgeBetween(`busy-${i}`, 'person:busy', 'org:x', { validFrom: `20${10 + i * 2}-05-01` })),
    ...Array.from({ length: 8 }, (_, i) => edgeBetween(`p${i}`, `person:${i}`, 'org:x', { validFrom: `20${11 + i * 2}-05-01` })),
  ];
  const pageOf = (page: number) =>
    paginateEntityRelationships({ rawAllEdges: edges, canonicalId: 'org:x', key: 'org:x', entityTitle: 'X', page, pageSize: 5, degreeOf: () => 1 });

  const pages = [pageOf(1), pageOf(2)];
  assert.equal(pages[0].totalPages, 2);
  assert.equal(pages[0].connectionTotal, 9);
  assert.equal(pages[0].filteredTotal, 16);
  const people = pages.map((p) => new Set(p.relationships.map((e) => e.subjectId)));
  assert.deepEqual(people.map((p) => p.size), [5, 4]);
  assert.equal([...people[0]].some((id) => people[1].has(id)), false);
  assert.deepEqual(pages.map((p) => [p.firstRecord, p.lastRecord]), [[1, 12], [13, 16]]);
});

test('role filters are worded for the record at the other end, unless a role runs both ways', () => {
  const link = (key: string, relationshipType: string, subjectId: string, objectId: string) =>
    edgeBetween(key, subjectId, objectId, { relationshipType });
  const { roleCounts } = paginateEntityRelationships({
    rawAllEdges: [
      link('a', 'director_of', 'person:1', 'org:x'),
      link('b', 'former_official_of', 'person:2', 'org:x'),
      link('c', 'ten_percent_owner_of', 'person:3', 'org:x'),
      link('d', 'ten_percent_owner_of', 'org:x', 'org:y'),
    ],
    canonicalId: 'org:x', key: 'org:x', entityTitle: 'X', degreeOf: () => 1,
  });
  const labels = Object.fromEntries(roleCounts.map((r) => [r.role, r.label]));
  assert.equal(labels.director_of, 'Board director');
  assert.equal(labels.former_official_of, 'Former official');
  assert.equal(labels.ten_percent_owner_of, formatRelationshipLabel('ten_percent_owner_of'));
});

test('an end date that is still ahead is a planned end, not the end of the link', () => {
  const { edges } = buildProjectedGraphEdges(
    [
      relationshipRow({ valid_from: '1987-01-01', valid_through: '9998-12-31', date_precision: 'year', is_current: true }),
      relationshipRow({ valid_from: '2001-01-01', valid_through: '2004-12-31', date_precision: 'year' }),
    ],
    indexPeople([], [], new DirectoryNames()), new Map(), new Map(), new Map()
  );
  assert.deepEqual(edges.map((e) => [e.validFrom, e.validThrough, e.scheduledEnd, e.datePrecision]), [
    ['1987-01-01', undefined, '9998-12-31', 'year'],
    ['2001-01-01', '2004-12-31', undefined, 'year'],
  ]);
});
