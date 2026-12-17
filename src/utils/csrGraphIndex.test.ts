import test from 'node:test';
import assert from 'node:assert/strict';
import { GraphEdgeRecord } from '../types/civic';
import {
  buildCsrGraphIndex,
  isOpaqueIdentifierLabel,
} from './csrGraphIndex';

function makeEdge(
  key: string,
  subjectId: string,
  subjectLabel: string,
  objectId: string,
  objectLabel: string,
  relationshipType = 'former_official_of',
  conflict = false
): GraphEdgeRecord {
  return {
    key,
    relationshipType,
    subjectId,
    subjectLabel,
    subjectKind: 'person',
    objectId,
    objectLabel,
    objectKind: 'organization',
    conflict,
    sourceCatalog: 'spicyentities',
  };
}

test('isOpaqueIdentifierLabel separates machine IDs and SAM UEIs from readable names', () => {
  assert.equal(isOpaqueIdentifierLabel('RGUXEPAQY1D9'), true);
  assert.equal(isOpaqueIdentifierLabel('org:8a64e8c266e0b864'), true);
  assert.equal(isOpaqueIdentifierLabel('K7NSLGM22EE3'), true);
  assert.equal(isOpaqueIdentifierLabel('Environmental Protection Agency'), false);
  assert.equal(isOpaqueIdentifierLabel('Eli Lilly and Company'), false);
});

test('CSR bidirectional BFS finds multi-hop shortest paths and respects hop caps', () => {
  const edges: GraphEdgeRecord[] = [
    makeEdge('e1', 'p1', 'Alice Smith', 'org1', 'FERC', 'former_official_of', true),
    makeEdge('e2', 'pac1', 'Grid Alliance PAC', 'org1', 'FERC', 'connected_organization'),
    makeEdge('e3', 'pac1', 'Grid Alliance PAC', 'sen1', 'Sen. Jordan Lee', 'joint_fundraising_participant'),
    makeEdge('e4', 'sen1', 'Sen. Jordan Lee', 'cmte1', 'Senate Energy Committee', 'committee_member'),
  ];

  const index = buildCsrGraphIndex(edges);
  assert.equal(index.nodeCount, 5);
  assert.equal(index.edgeCount, 4);

  const path3 = index.findBidirectionalShortestPath('Alice Smith', 'Sen. Jordan Lee', 4);
  assert.equal(path3.found, true);
  assert.equal(path3.hopCount, 3);
  assert.deepEqual(
    path3.edges.map((e) => e.key),
    ['e1', 'e2', 'e3']
  );

  const path4 = index.findBidirectionalShortestPath('Alice Smith', 'Senate Energy Committee', 4);
  assert.equal(path4.found, true);
  assert.equal(path4.hopCount, 4);

  const capped = index.findBidirectionalShortestPath('Alice Smith', 'Senate Energy Committee', 2);
  assert.equal(capped.found, false);
});

test('resolveNode and searchNodes reject opaque UEI substring false-positives like EPA -> RGUXEPAQY1D9', () => {
  const edges: GraphEdgeRecord[] = [
    makeEdge('e1', 'org:uei1', 'RGUXEPAQY1D9', 'org:uei2', 'N5KEKMFCWUR1', 'ultimate_parent'),
    makeEdge(
      'e2',
      'p1',
      'Jane Doe',
      'urn:ref:federal-register-agency:145',
      'Environmental Protection Agency',
      'former_official_of'
    ),
  ];

  const aliases = new Map<string, string>([
    ['epa', 'urn:ref:federal-register-agency:145'],
  ]);
  const index = buildCsrGraphIndex(edges, { aliases });

  const resolvedEpa = index.resolveNode('EPA');
  assert.ok(resolvedEpa);
  assert.equal(resolvedEpa.label, 'Environmental Protection Agency');

  // Without alias, searching a short word should NEVER resolve to an opaque UEI containing that substring
  const indexNoAlias = buildCsrGraphIndex([edges[0]]);
  assert.equal(indexNoAlias.resolveNode('EPA'), null);
  assert.equal(indexNoAlias.searchNodes('EPA', 5).length, 0);

  // Laws not in the graph resolve cleanly to null
  assert.equal(
    index.resolveNode('Beaches Environmental Assessment and Coastal Health Act of 2000'),
    null
  );
});

test('getNotableTwoHopConnections suppresses super-hubs and ranks conflict + high-signal bridges first', () => {
  const edges: GraphEdgeRecord[] = [
    // Create a low-degree conflict bridge: anchor -> bridge_conflict -> target_conflict
    makeEdge('c1', 'anchor', 'Anchor Agency', 'bridge_c', 'Alex Mercer', 'former_official_of', true),
    makeEdge('c2', 'bridge_c', 'Alex Mercer', 'target_c', 'Apex Pharma Corp', 'director_of', false),
    // Create a super-hub bridge with degree > threshold (threshold = 5 in this test)
    makeEdge('h0', 'anchor', 'Anchor Agency', 'mega_hub', 'Generic Congress Hub', 'testified_representing'),
    makeEdge('h1', 'mega_hub', 'Generic Congress Hub', 'hub_target_1', 'Random Org 1', 'testified_representing'),
    makeEdge('h2', 'mega_hub', 'Generic Congress Hub', 'hub_target_2', 'Random Org 2', 'testified_representing'),
    makeEdge('h3', 'mega_hub', 'Generic Congress Hub', 'hub_target_3', 'Random Org 3', 'testified_representing'),
    makeEdge('h4', 'mega_hub', 'Generic Congress Hub', 'hub_target_4', 'Random Org 4', 'testified_representing'),
    makeEdge('h5', 'mega_hub', 'Generic Congress Hub', 'hub_target_5', 'Random Org 5', 'testified_representing'),
  ];

  const index = buildCsrGraphIndex(edges, { hubDegreeThreshold: 4 });
  const notable = index.getNotableTwoHopConnections('anchor', 6);

  // Only the specific non-hub bridge should appear; the super-hub's 5 targets must be filtered out
  assert.equal(notable.length, 1);
  assert.equal(notable[0].via.label, 'Alex Mercer');
  assert.equal(notable[0].target.label, 'Apex Pharma Corp');
  assert.equal(notable[0].hasConflict, true);
});

test('Use person names for nodes while retaining the nomination on its relationship', () => {
  const edge = makeEdge('e1', 'p1', 'Presidential Nomination PN873 (111th Congress)', 'org', 'State Department');
  const index = buildCsrGraphIndex([edge], {
    identity: id => id === 'p1' ? { label: 'William E. Kennard', kind: 'person' } : undefined,
  });
  assert.equal(index.getNodeById('p1')?.label, 'William E. Kennard');
  assert.equal(index.getNodeById('org')?.label, 'State Department');
  assert.match(edge.subjectLabel, /PN873/);
});
