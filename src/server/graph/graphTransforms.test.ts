import assert from 'node:assert/strict';
import test from 'node:test';
import { DirectoryNames, indexPeople } from '../directory.ts';
import {
  indexGaoReportsAndRecommendations,
  normalizeFccActivityFilings,
  normalizeOiraActivityRows,
} from './agencyActivitySlices.ts';
import { transformExecutiveOrderRows } from './eoArchive.ts';
import {
  buildAgencyAndCommitteeNameMaps,
  buildEnrichedWitnessDecisions,
  buildProjectedGraphEdges,
} from './graphIndexBuilders.ts';
import { paginateEntityRelationships } from './graphQueries.ts';
import {
  matchDirectExecutiveOrderSearch,
  matchPopularActSearchRows,
} from './graphSearch.ts';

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
        table3_key: 'Pub. L. 92-500',
        usc_title: '33',
        usc_section: '1251',
        release_point: '119-10',
        statutes_at_large_volume: '86',
        statutes_at_large_page: '816',
      },
    ],
    'Clean Water',
    'clean water',
    false
  );
  assert.equal(actMatches.length, 1);
  assert.equal(actMatches[0]?.title, 'Clean Water Act');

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
        subjectLabel: '123456',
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
  assert.equal(page.relationships[0]?.subjectLabel, 'Former official (LDA #123456)');
});
