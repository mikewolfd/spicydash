import assert from 'node:assert/strict';
import test from 'node:test';
import type { GraphEdgeRecord } from '../types/graph';
import { matchEntityGraphEdges, resolveEntityGraphMatch } from './entityGraphMatching';
import { createAtlas } from './graphKernel';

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

test('createAtlas.search blocks arbitrary substring hits for identifier-like queries like 24-30', () => {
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

  const hits = createAtlas(concepts, []).search('24-30', 'all', 24);
  assert.equal(hits.length, 1);
  assert.equal(hits[0].resource, 'urn:ref:fcc-proceeding:24-30');
  assert.ok(
    !hits.some((h) => h.label.includes('Texas 506th Judicial District Court'))
  );
});

function personEdge(key: string, id: string, label: string, orgId: string): GraphEdgeRecord {
  return {
    key,
    relationshipType: 'testified_representing',
    subjectId: id,
    subjectLabel: label,
    subjectKind: 'person',
    objectId: orgId,
    objectLabel: `Organization ${orgId}`,
    objectKind: 'organization',
    conflict: false,
    sourceCatalog: 'spicyentities',
  };
}

test('two people who share a name are offered as a choice, not merged', () => {
  const edges = [
    personEdge('e1', 'person:1', 'John Smith', 'org:a'),
    personEdge('e2', 'person:2', 'JOHN SMITH', 'org:b'),
    personEdge('e3', 'person:1', 'John Smith', 'org:c'),
  ];
  const byName = resolveEntityGraphMatch(edges, 'John Smith');
  assert.deepEqual(byName.edges, []);
  assert.equal(byName.total, 0);
  assert.deepEqual(byName.candidates.map((c) => c.id), ['person:1', 'person:2']);
  assert.deepEqual(matchEntityGraphEdges(edges, 'John Smith'), []);
  // The ID still selects one of them.
  assert.deepEqual(matchEntityGraphEdges(edges, 'person:1').map((e) => e.key), ['e1', 'e3']);
});

test('the total counts every matching record when the list is cut', () => {
  const edges = Array.from({ length: 620 }, (_, i) => personEdge(`e${i}`, 'person:1', 'Ann Lee', `org:${i}`));
  const match = resolveEntityGraphMatch(edges, 'Ann Lee', { maxRows: 500 });
  assert.equal(match.edges.length, 500);
  assert.equal(match.total, 620);
});
