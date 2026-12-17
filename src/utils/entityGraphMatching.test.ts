import assert from 'node:assert/strict';
import test from 'node:test';
import type { GraphEdgeRecord } from '../types/civic';
import { matchEntityGraphEdges } from './entityGraphMatching';
import { queryAtlasVocabularyBridge } from './graphKernel';

const SAMPLE_EDGES: GraphEdgeRecord[] = [
  {
    key: 'edge-1',
    relationshipType: 'conflict_interest',
    subjectId: 'person:p-001',
    subjectLabel: 'Jordan Blake',
    subjectKind: 'person',
    objectId: 'org:acme-holdings',
    objectLabel: 'Acme Holdings Corp',
    objectKind: 'organization',
    roleDetail: 'Board Member',
    conflict: true,
    sourceCatalog: 'spicyentities',
  },
  {
    key: 'edge-2',
    relationshipType: 'committee_member',
    subjectId: 'person:p-002',
    subjectLabel: 'Sen. Taylor Reed',
    subjectKind: 'person',
    objectId: 'org:senate-finance',
    objectLabel: 'Senate Finance Committee',
    objectKind: 'organization',
    roleDetail: 'Member',
    conflict: false,
    sourceCatalog: 'spicyentities',
  },
  {
    key: 'edge-3',
    relationshipType: 'lobbyist_for',
    subjectId: 'person:p-003',
    subjectLabel: 'Alex Morgan',
    subjectKind: 'person',
    objectId: 'org:chamber-us',
    objectLabel: 'Chamber of Commerce of the U.S.A.',
    objectKind: 'organization',
    roleDetail: 'Registered Lobbyist',
    conflict: false,
    sourceCatalog: 'spicyentities',
  },
];

test('matchEntityGraphEdges returns empty array on no-match for Eli Lilly and Company and Senate Commerce (no fallback)', () => {
  assert.deepEqual(
    matchEntityGraphEdges(SAMPLE_EDGES, 'Eli Lilly and Company'),
    []
  );
  assert.deepEqual(
    matchEntityGraphEdges(SAMPLE_EDGES, 'org:eli-lilly'),
    []
  );
  assert.deepEqual(
    matchEntityGraphEdges(SAMPLE_EDGES, 'Senate Commerce'),
    []
  );
  assert.deepEqual(
    matchEntityGraphEdges(
      SAMPLE_EDGES,
      'Senate Committee on Commerce, Science, and Transportation'
    ),
    []
  );
});

test('matchEntityGraphEdges matches exact IDs, colon-suffixes, and normalized labels without substring false positives', () => {
  // Exact ID match
  assert.equal(
    matchEntityGraphEdges(SAMPLE_EDGES, 'org:chamber-us').length,
    1
  );
  // Colon-suffix exact match
  assert.equal(
    matchEntityGraphEdges(SAMPLE_EDGES, 'p-003').length,
    1
  );
  // Exact normalized label match
  assert.equal(
    matchEntityGraphEdges(SAMPLE_EDGES, 'Chamber of Commerce of the U S A').length,
    1
  );
  // Substring-only must NOT match
  assert.deepEqual(matchEntityGraphEdges(SAMPLE_EDGES, 'Chamber'), []);
  assert.deepEqual(matchEntityGraphEdges(SAMPLE_EDGES, 'Senate'), []);
});

test('queryAtlasVocabularyBridge blocks arbitrary substring hits for identifier-like queries like 24-30', () => {
  const concepts = [
    {
      resource: 'urn:ref:court:tx-506-24-300',
      scheme: 'urn:ref:atlas-resource-scheme:courts',
      pref_label: 'Texas 506th Judicial District Court',
      definition: 'District court handling 24-30 series cases',
    },
    {
      resource: 'urn:ref:fcc-proceeding:24-30',
      scheme: 'urn:ref:atlas-resource-scheme:fcc-proceedings',
      pref_label: 'FCC Proceeding 24-30',
      definition: 'Telecommunications proceeding',
    },
  ];

  const hits = queryAtlasVocabularyBridge('24-30', 'all', concepts, []);
  assert.equal(hits.length, 1);
  assert.equal(hits[0].resource, 'urn:ref:fcc-proceeding:24-30');
  assert.ok(
    !hits.some((h) => h.label.includes('Texas 506th Judicial District Court'))
  );
});
