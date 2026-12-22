import test from 'node:test';
import assert from 'node:assert/strict';
import type { GraphEdgeRecord } from '../types/graph';
import { buildCsrGraphIndex } from './csrGraphIndex.ts';
import { isOpaqueIdentifierLabel } from './csrGraphState.ts';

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

test('getNotableTwoHopConnections suppresses super-hubs and keeps the specific bridge', () => {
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

test('analyzeNeighborhood computes Adamic-Adar weighted corridors, closed triangles, clusters, and keystone bridges', () => {
  const edges: GraphEdgeRecord[] = [
    // Corridor 1: FCC <-> Senate Commerce via 2 distinct former officials (plus a duplicate-name record that must NOT inflate count)
    makeEdge('r1', 'p_a', 'Alice Monroe', 'org_fcc', 'FCC', 'former_official_of'),
    makeEdge('r2', 'p_a', 'Alice Monroe', 'org_com', 'Senate Commerce', 'former_official_of'),
    makeEdge('r3', 'p_b', 'Ben Carter', 'org_fcc', 'FCC', 'former_official_of'),
    makeEdge('r4', 'p_b', 'Ben Carter', 'org_com', 'Senate Commerce', 'former_official_of'),
    makeEdge('r5', 'p_b_dup', 'Ben Carter', 'org_fcc', 'FCC', 'former_official_of'),
    makeEdge('r6', 'p_b_dup', 'Ben Carter', 'org_com', 'Senate Commerce', 'former_official_of'),

    // Cross-sector + closed triangle: FCC <-> Telecom Corp via Alice (former_official -> director_of) AND direct edge
    makeEdge('c1', 'p_a', 'Alice Monroe', 'org_tel', 'Telecom Corp', 'director_of', true),
    makeEdge('c2', 'org_fcc', 'FCC', 'org_tel', 'Telecom Corp', 'testified_representing'),

    // Alice also bridges to 2 more outside orgs so she is the top keystone connector
    makeEdge('k1', 'p_a', 'Alice Monroe', 'org_out1', 'Broadband Coalition', 'testified_representing'),
    makeEdge('k2', 'p_a', 'Alice Monroe', 'org_out2', 'Spectrum Forum', 'testified_representing'),
  ];

  const index = buildCsrGraphIndex(edges);
  const analysis = index.analyzeNeighborhood('org_fcc');

  assert.equal(analysis.found, true);
  assert.equal(analysis.summary.multiBridgePartnersCount, 1);
  assert.equal(analysis.summary.closedTrianglesCount, 2);

  // Senate Commerce should be #1 with exactly 2 unique shared connectors (Ben Carter deduplicated!)
  const top = analysis.strongestLinks[0];
  assert.equal(top.target.label, 'Senate Commerce');
  assert.equal(top.sharedBridgeCount, 2);
  assert.equal(top.clusterId, 'revolving_door');
  assert.equal(top.relativeStrength, 100);
  assert.ok(top.adamicAdarScore > 0);

  // Telecom Corp should be flagged as closed triangle + cross_sector + conflict
  const telecom = analysis.strongestLinks.find((l) => l.target.label === 'Telecom Corp');
  assert.ok(telecom);
  assert.equal(telecom.isClosedTriangle, true);
  assert.equal(telecom.clusterId, 'cross_sector');
  assert.equal(telecom.hasConflict, true);

  // Alice Monroe should be the top keystone connector bridging to 3 non-direct outside orgs
  assert.ok(analysis.keystoneBridges.length >= 1);
  assert.equal(analysis.keystoneBridges[0].node.label, 'Alice Monroe');
  assert.equal(analysis.keystoneBridges[0].outsideReachCount, 3);
  assert.equal(analysis.keystoneBridges[0].crossDomain, true);
});

test('analyzeNeighborhood collapses middle-initial variants like JASON C. SCISM and JASON SCISM into one connector', () => {
  const edges: GraphEdgeRecord[] = [
    makeEdge('j1', 'p_jason_full', 'JASON C. SCISM', 'org_fcc', 'FCC', 'former_official_of'),
    makeEdge('j2', 'p_jason_full', 'JASON C. SCISM', 'org_house', 'U.S. House of Representatives', 'former_official_of'),
    makeEdge('j3', 'p_jason_short', 'JASON SCISM', 'org_fcc', 'FCC', 'former_official_of'),
    makeEdge('j4', 'p_jason_short', 'JASON SCISM', 'org_house', 'U.S. House of Representatives', 'former_official_of'),
    makeEdge('t1', 'p_terry', 'TERRY HAINES', 'org_fcc', 'FCC', 'former_official_of'),
    makeEdge('t2', 'p_terry', 'TERRY HAINES', 'org_house', 'U.S. House of Representatives', 'former_official_of'),
  ];

  const index = buildCsrGraphIndex(edges);
  const analysis = index.analyzeNeighborhood('org_fcc');
  const house = analysis.strongestLinks.find(
    (l) => l.target.label === 'U.S. House of Representatives'
  );
  assert.ok(house);
  assert.equal(house.sharedBridgeCount, 2);
  assert.equal(house.bridges.length, 2);
  const labels = house.bridges.map((b) => b.label).sort();
  assert.deepEqual(labels, ['JASON C. SCISM', 'TERRY HAINES']);
});

test('names with digits stay readable while published ID formats are hidden', () => {
  for (const name of ['23ANDME', '7-ELEVEN', '1-800-FLOWERS', '4IMPRINT', 'YVETTE4CONGRESS', 'OMAR2020', 'BENDAVID2020']) {
    assert.equal(isOpaqueIdentifierLabel(name), false, name);
  }
  for (const id of ['0001978024', 'C00123456', 'H8NY15148', 'S000148', 'ssfi00', '2060-AV09', '9f86d081884c7d659a2f']) {
    assert.equal(isOpaqueIdentifierLabel(id), true, id);
  }
  const index = buildCsrGraphIndex([makeEdge('e1', 'p1', 'Anne Wojcicki', 'org:1', '23ANDME', 'director_of')]);
  assert.deepEqual(index.searchNodes('23and', 5).map((n) => n.label), ['23ANDME']);
});

test('a loose name never resolves to a different record that merely starts the same way', () => {
  const index = buildCsrGraphIndex([
    makeEdge('e1', 'p1', 'Ann Lee', 'org:fordham', 'Fordham University'),
    makeEdge('e2', 'p2', 'Bo Diaz', 'org:tx27', 'Tx27 Recount Fund'),
    makeEdge('e3', 'p3', 'Cy Poe', 'org:va', 'Veterans Affairs Department'),
  ]);
  for (const key of ['Ford', 'TX', 'Texas', 'VA', 'Veterans']) {
    assert.equal(index.resolveNode(key), null, key);
    assert.equal(index.analyzeNeighborhood(key).found, false, key);
  }
  assert.equal(index.findBidirectionalShortestPath('Ford', 'Ann Lee').found, false);
});

test('suggestions put whole-word matches before partial words, and score every record', () => {
  const edges = [
    makeEdge('f1', 'p1', 'Ann Lee', 'org:fordham', 'Fordham University'),
    makeEdge('f2', 'p2', 'Bo Diaz', 'org:fordham', 'Fordham University'),
    makeEdge('f3', 'p3', 'Cy Poe', 'org:health', 'Henry Ford Health'),
    makeEdge('f4', 'p4', 'Di Orr', 'org:motor', 'Ford Motor Company'),
  ];
  // Many well-connected partial matches come first in link order.
  for (let i = 0; i < 60; i++) {
    for (const n of [1, 2, 3]) edges.push(makeEdge(`x${i}-${n}`, `px${i}-${n}`, `Person ${i} ${n}`, `org:x${i}`, `Ashford Trust ${i}`));
  }
  const labels = buildCsrGraphIndex(edges).searchNodes('ford', 3).map((n) => n.label);
  assert.deepEqual(labels, ['Ford Motor Company', 'Henry Ford Health', 'Fordham University']);
});

test('a name shared by two records is not resolved, and the reader is told to pick one', () => {
  const index = buildCsrGraphIndex([
    makeEdge('e1', 'person:1', 'John Smith', 'org:a', 'Acme Corp'),
    makeEdge('e2', 'person:2', 'John Smith', 'org:b', 'Beta Corp'),
  ]);
  assert.equal(index.resolveNode('John Smith'), null);
  const path = index.findBidirectionalShortestPath('John Smith', 'Beta Corp');
  assert.equal(path.found, false);
  assert.match(path.note, /^2 records are named "John Smith"/);
});

test('path search goes around a very large organization, and says so when it cannot', () => {
  const hubEdges = Array.from({ length: 6 }, (_, i) =>
    makeEdge(`h${i}`, `ph${i}`, `Member ${i}`, 'org:hub', 'Hub Agency', 'committee_member')
  );
  const viaHub = [
    makeEdge('a1', 'p:ann', 'Ann Lee', 'org:hub', 'Hub Agency'),
    makeEdge('b1', 'p:bo', 'Bo Diaz', 'org:hub', 'Hub Agency'),
  ];
  const specific = [
    makeEdge('a2', 'p:ann', 'Ann Lee', 'org:small', 'Small Firm'),
    makeEdge('c1', 'p:cy', 'Cy Poe', 'org:small', 'Small Firm'),
    makeEdge('c2', 'p:cy', 'Cy Poe', 'org:other', 'Other Firm'),
    makeEdge('b2', 'p:bo', 'Bo Diaz', 'org:other', 'Other Firm'),
  ];

  const both = buildCsrGraphIndex([...hubEdges, ...viaHub, ...specific], { hubDegreeThreshold: 4 });
  const around = both.findBidirectionalShortestPath('Ann Lee', 'Bo Diaz', 4);
  assert.deepEqual(around.edges.map((e) => e.key), ['a2', 'c1', 'c2', 'b2']);
  assert.match(around.note, /across linked public records/);

  const hubOnly = buildCsrGraphIndex([...hubEdges, ...viaHub], { hubDegreeThreshold: 4 });
  const through = hubOnly.findBidirectionalShortestPath('Ann Lee', 'Bo Diaz', 4);
  assert.deepEqual(through.edges.map((e) => e.key), ['a1', 'b1']);
  assert.match(through.note, /through a large shared organization/);

  // The hub itself can still be a start or a target.
  assert.equal(both.findBidirectionalShortestPath('Ann Lee', 'Hub Agency', 4).hopCount, 1);
});

test('notable links consider every neighbour, not the first rows of the file', () => {
  const edges: GraphEdgeRecord[] = [];
  for (let i = 0; i < 200; i++) {
    edges.push(makeEdge(`w${i}`, `pw${i}`, `Witness ${i}`, 'org:hhs', 'HHS', 'testified_representing'));
    edges.push(makeEdge(`v${i}`, `pw${i}`, `Witness ${i}`, `org:w${i}`, `Group ${i}`, 'testified_representing'));
  }
  edges.push(makeEdge('last1', 'p:last', 'Dana Cole', 'org:hhs', 'HHS', 'former_official_of'));
  edges.push(makeEdge('last2', 'p:last', 'Dana Cole', 'org:pharma', 'Pharma Corp', 'director_of'));
  const top = buildCsrGraphIndex(edges, { hubDegreeThreshold: 300 }).getNotableTwoHopConnections('org:hhs', 3)[0];
  assert.equal(top.target.label, 'Pharma Corp');
});

test('a source disagreement does not outrank a stronger relationship', () => {
  const index = buildCsrGraphIndex([
    makeEdge('d1', 'p:doubt', 'Doubtful Person', 'org:a', 'Anchor', 'committee_member', true),
    makeEdge('d2', 'p:doubt', 'Doubtful Person', 'org:d', 'Doubtful Target', 'committee_member', true),
    makeEdge('s1', 'p:solid', 'Solid Person', 'org:a', 'Anchor', 'former_official_of'),
    makeEdge('s2', 'p:solid', 'Solid Person', 'org:s', 'Solid Target', 'director_of'),
  ]);
  const notable = index.getNotableTwoHopConnections('org:a', 5);
  assert.deepEqual(notable.map((n) => n.target.label), ['Solid Target', 'Doubtful Target']);
  assert.equal(notable[1].hasConflict, true);
});

test('repeat filings about the same pair count as one tie, and the strongest relationship is shown', () => {
  const index = buildCsrGraphIndex([
    makeEdge('t1', 'p:ann', 'Ann Lee', 'org:a', 'Anchor', 'testified_representing'),
    makeEdge('t2', 'p:ann', 'Ann Lee', 'org:a', 'Anchor', 'testified_representing'),
    makeEdge('t3', 'p:ann', 'Ann Lee', 'org:a', 'Anchor', 'testified_representing'),
    makeEdge('t4', 'p:ann', 'Ann Lee', 'org:b', 'Beta Corp', 'testified_representing'),
    makeEdge('t5', 'p:ann', 'Ann Lee', 'org:b', 'Beta Corp', 'director_of'),
  ]);
  assert.equal(index.getNodeById('p:ann')?.degree, 2);
  assert.equal(index.getNodeById('org:a')?.degree, 1);
  const link = index.analyzeNeighborhood('org:a').strongestLinks[0];
  assert.equal(link.bridges[0].degree, 2);
  assert.equal(link.bridges[0].relToTarget, 'Board director');
  assert.equal(link.crossDomain, true);
  assert.deepEqual(index.findBidirectionalShortestPath('org:a', 'org:b').edges.map((e) => e.key), ['t1', 't5']);
});

test('people whose middle initials differ count as separate connectors', () => {
  const link = (firstLabel: string, secondLabel: string) =>
    buildCsrGraphIndex([
      makeEdge('a1', 'person:a', firstLabel, 'org:x', 'Anchor'),
      makeEdge('a2', 'person:a', firstLabel, 'org:y', 'Target'),
      makeEdge('b1', 'person:b', secondLabel, 'org:x', 'Anchor'),
      makeEdge('b2', 'person:b', secondLabel, 'org:y', 'Target'),
    ]).analyzeNeighborhood('org:x').strongestLinks[0];
  const apart = link('John A. Smith', 'John B. Smith');
  assert.equal(apart.sharedBridgeCount, 2);
  assert.deepEqual(apart.bridges.map((b) => b.label).sort(), ['John A. Smith', 'John B. Smith']);
  assert.equal(link('John A. Smith', 'John Smith').sharedBridgeCount, 1);
});

test("a connector's own campaign committees do not count as outside contacts", () => {
  const index = buildCsrGraphIndex([
    makeEdge('z1', 'p:zeldin', 'Lee M. Zeldin', 'org:epa', 'EPA', 'appointed_to'),
    makeEdge('z2', 'p:zeldin', 'Lee M. Zeldin', 'org:z1', 'Zeldin for Congress', 'principal_campaign_committee'),
    makeEdge('z3', 'p:zeldin', 'Lee M. Zeldin', 'org:z2', 'Zeldin Recount Fund', 'authorized_committee'),
    makeEdge('z4', 'p:zeldin', 'Lee M. Zeldin', 'org:fs', 'Financial Services Committee', 'committee_member'),
    makeEdge('z5', 'p:zeldin', 'Lee M. Zeldin', 'org:fa', 'Foreign Affairs Committee', 'committee_member'),
  ]);
  const { keystoneBridges, narrativeHighlight } = index.analyzeNeighborhood('org:epa');
  assert.equal(keystoneBridges[0].outsideReachCount, 2);
  assert.deepEqual(keystoneBridges[0].topConnections.map((c) => c.id).sort(), ['org:fa', 'org:fs']);
  // The list is ordered by a score, so the sentence must not claim the widest reach.
  assert.match(narrativeHighlight, /also links EPA to 2 other people and organizations/);
  assert.doesNotMatch(narrativeHighlight, /widest/i);
});
