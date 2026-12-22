import test from 'node:test';
import assert from 'node:assert/strict';
import type { GraphEdgeRecord } from '../types/graph.ts';
import { groupProfileRelationships } from './relationshipGrouping.ts';

function makeEdge(overrides: Partial<GraphEdgeRecord>): GraphEdgeRecord {
  return {
    key: `edge-${Math.random().toString(36).slice(2)}`,
    subjectId: 'person:1',
    subjectLabel: 'Michael Powell',
    subjectKind: 'person',
    objectId: 'org:fcc',
    objectLabel: 'Federal Communications Commission',
    objectKind: 'org',
    relationshipType: 'testified_representing',
    roleDetail: 'Chairman',
    validFrom: '2003-01-01',
    isCurrent: false,
    conflict: false,
    sourceCatalog: 'spicyentities',
    ...overrides,
  };
}

test('groupProfileRelationships collapses repeated person records into one row with role counts and deduplicated timeline', () => {
  const edges: GraphEdgeRecord[] = [
    makeEdge({
      key: 'mp-1',
      relationshipType: 'former_official_of',
      validFrom: '2011-07-15',
      roleDetail: 'FCC Commissioner & Chairman',
    }),
    ...Array.from({ length: 6 }, (_, i) =>
      makeEdge({
        key: `mp-2003-${i}`,
        relationshipType: 'testified_representing',
        validFrom: '2003-01-01',
        roleDetail: i === 5 ? 'chairman' : 'Chairman',
      })
    ),
    makeEdge({
      key: 'mp-2001',
      relationshipType: 'testified_representing',
      validFrom: '2001-01-01',
      roleDetail: 'Chairman',
    }),
    makeEdge({
      key: 'mp-1999',
      relationshipType: 'testified_representing',
      validFrom: '1999-01-01',
      roleDetail: 'Commissioner',
    }),
  ];

  const grouped = groupProfileRelationships(edges, {
    dossierKey: 'FCC',
    graphNodeId: 'org:fcc',
  });

  assert.equal(grouped.length, 1);
  const mp = grouped[0];
  assert.equal(mp.counterpartLabel, 'Michael Powell');
  assert.equal(mp.totalRecords, 9);
  assert.equal(mp.dateSummary, '1999; 2001; 2003; 2011');
  assert.equal(mp.detailSummary, 'FCC Commissioner & Chairman');
  assert.equal(mp.extraDetailCount, 0);
  assert.equal(mp.roles.length, 2);
  assert.equal(mp.roles[0].roleLabel, 'Testified for');
  assert.equal(mp.roles[0].count, 8);
  assert.equal(mp.roles[1].roleLabel, 'Former official');
  assert.equal(mp.roles[1].count, 1);

  // 9 raw edges collapse into 4 distinct chronological entries, with 6 identical 2003 Chairman rows folded
  assert.equal(mp.entries.length, 4);
  assert.equal(mp.entries[0].dateLabel, '2011-07-15');
  assert.equal(mp.entries[0].count, 1);
  assert.equal(mp.entries[1].dateLabel, '2003-01-01');
  assert.equal(mp.entries[1].count, 6);
  assert.equal(mp.entries[1].detail, 'Chairman');
});

test('groupProfileRelationships formats repeated identical dates cleanly and prefers mixed casing', () => {
  const edges: GraphEdgeRecord[] = [
    makeEdge({
      subjectId: 'person:wk',
      subjectLabel: 'WILLIAM E. KENNARD',
      validFrom: '1999-01-01',
      roleDetail: 'chairman',
    }),
    makeEdge({
      subjectId: 'person:wk',
      subjectLabel: 'William E. Kennard',
      validFrom: '1999-01-01',
      roleDetail: 'Chairman',
    }),
    makeEdge({
      subjectId: 'person:sw',
      subjectLabel: 'SHERYL WILKERSON',
      relationshipType: 'former_official_of',
      validFrom: '2001-07-20',
      roleDetail: 'DIR LEG AFF/FCC',
    }),
    makeEdge({
      subjectId: 'person:sw',
      subjectLabel: 'SHERYL WILKERSON',
      relationshipType: 'former_official_of',
      validFrom: '2001-07-20',
      roleDetail: 'DIR LEG AFF/FCC',
    }),
  ];

  const grouped = groupProfileRelationships(edges, {
    dossierKey: 'org:fcc',
  });

  assert.equal(grouped.length, 2);
  // Newer date first (2001-07-20 before 1999-01-01)
  assert.equal(grouped[0].counterpartLabel, 'SHERYL WILKERSON');
  assert.equal(grouped[0].dateSummary, '2001-07-20');
  assert.equal(grouped[0].entries.length, 1);
  assert.equal(grouped[0].entries[0].count, 2);

  assert.equal(grouped[1].counterpartLabel, 'William E. Kennard');
  assert.equal(grouped[1].dateSummary, '1999');
  assert.equal(grouped[1].detailSummary, 'Chairman');
});

test('groupProfileRelationships keeps distinct person IDs separate even with identical names and sorts current roles first', () => {
  const edges: GraphEdgeRecord[] = [
    makeEdge({
      subjectId: 'person:old',
      subjectLabel: 'John Smith',
      validFrom: '2024-05-01',
      isCurrent: false,
      roleDetail: 'Former Counsel',
    }),
    makeEdge({
      subjectId: 'person:curr',
      subjectLabel: 'John Smith',
      relationshipType: 'committee_member',
      validFrom: '2021-01-03',
      isCurrent: true,
      conflict: true,
      roleDetail: 'Member',
    }),
  ];

  const grouped = groupProfileRelationships(edges, {
    dossierKey: 'org:fcc',
  });

  assert.equal(grouped.length, 2);
  assert.equal(grouped[0].counterpartId, 'person:curr');
  assert.equal(grouped[0].hasCurrent, true);
  assert.equal(grouped[0].conflictCount, 1);
  assert.equal(grouped[0].dateSummary, '2021-01-03 to present');
  assert.equal(grouped[1].counterpartId, 'person:old');
});

test('resolveRelationshipEndpointDisplay prioritizes canonical person names over Senate nomination IDs', async () => {
  const { resolveRelationshipEndpointDisplay } = await import('./federalAgencyProfile.ts');
  const { cleanRoleDetail } = await import('./displayNormalization.ts');

  const resolved = resolveRelationshipEndpointDisplay({
    canonicalName: 'Olivia Trusty',
    identifier: 'senate_nomination:119-pn-24-7',
    entityId: 'person:63b4d1064454da8d',
    rawKind: 'person',
    fallbackLabel: 'person:63b4d1064454da8d',
  });
  assert.equal(resolved.label, 'Olivia Trusty');
  assert.equal(resolved.kind, 'person');
  assert.equal(resolved.nominationCitation, 'PN24-7 (119th Congress)');

  const unresolved = resolveRelationshipEndpointDisplay({
    canonicalName: undefined,
    identifier: 'senate_nomination:119-pn-24-7',
    entityId: 'senate_nomination:119-pn-24-7',
    rawKind: 'person',
    fallbackLabel: 'senate_nomination:119-pn-24-7',
  });
  assert.equal(unresolved.label, 'Presidential Nomination PN24-7 (119th Congress)');
  assert.equal(unresolved.kind, 'nomination');

  assert.equal(
    cleanRoleDetail('a Member of the Federal Communications Commission for a term of five years'),
    'Member of the Federal Communications Commission for a term of five years'
  );
  assert.equal(
    cleanRoleDetail('an Assistant Administrator of the Environmental Protection Agency'),
    'Assistant Administrator of the Environmental Protection Agency'
  );
  assert.equal(cleanRoleDetail('ccl candidate_committee_link'), 'Candidate committee link');
  assert.equal(cleanRoleDetail('designation U'), 'Unauthorized committee');
});

test('groupProfileRelationships prefers real person names over nomination placeholders and matches canonicalId/selfTitle', () => {
  const edges: GraphEdgeRecord[] = [
    makeEdge({
      key: 'nom-1',
      subjectId: 'person:olivia',
      subjectLabel: 'Presidential Nomination PN24-7 (119th Congress)',
      subjectKind: 'nomination',
      objectId: 'org:fcc',
      objectLabel: 'Federal Communications Commission',
      relationshipType: 'appointed_to',
      validFrom: '2025-01-20',
      roleDetail: 'Member of the FCC · PN24-7 (119th Congress)',
    }),
    makeEdge({
      key: 'test-1',
      subjectId: 'person:olivia',
      subjectLabel: 'Olivia Trusty',
      subjectKind: 'person',
      objectId: 'org:fcc',
      objectLabel: 'Federal Communications Commission',
      relationshipType: 'testified_representing',
      validFrom: '2025-05-01',
      roleDetail: 'Commissioner',
    }),
  ];

  const grouped = groupProfileRelationships(edges, {
    dossierKey: 'urn:ref:federal-register-agency:161',
    canonicalId: 'org:fcc',
    selfTitle: 'Federal Communications Commission',
  });

  assert.equal(grouped.length, 1);
  assert.equal(grouped[0].counterpartId, 'person:olivia');
  assert.equal(grouped[0].counterpartLabel, 'Olivia Trusty');
  assert.equal(grouped[0].counterpartKind, 'person');
  assert.equal(grouped[0].totalRecords, 2);
  assert.equal(grouped[0].roles[0].sourceLabel, 'Senate nomination');
  assert.equal(grouped[0].roles[1].sourceLabel, 'Congressional hearing');
});

test('getRelationshipProvenance maps all known relationship enums deterministically and returns null for unknown types', async () => {
  const { getRelationshipProvenance } = await import('./formatters.ts');

  const expectedTypes: Array<[string, string]> = [
    ['appointed_to', 'Senate nomination'],
    ['former_official_of', 'Lobbying disclosure'],
    ['testified_representing', 'Congressional hearing'],
    ['committee_member', 'Congressional roster'],
    ['committee_member:current', 'Congressional roster'],
    ['principal_campaign_committee', 'FEC campaign filing'],
    ['authorized_committee', 'FEC campaign filing'],
    ['linked_candidate_committee', 'FEC campaign filing'],
    ['joint_fundraising_participant', 'FEC campaign filing'],
    ['leadership_pac_sponsor', 'FEC campaign filing'],
    ['connected_organization', 'FEC PAC filing'],
    ['ten_percent_owner_of', 'SEC ownership filing'],
    ['director_of', 'SEC insider filing'],
    ['officer_of', 'SEC insider filing'],
    ['ultimate_parent', 'Corporate registry'],
  ];

  for (const [relType, expectedSource] of expectedTypes) {
    const prov = getRelationshipProvenance(relType);
    assert.ok(prov, `Expected provenance for ${relType}`);
    assert.equal(prov.sourceLabel, expectedSource);
    assert.ok(prov.reason.length > 10);
  }

  assert.equal(getRelationshipProvenance('unknown_custom_edge'), null);
  assert.equal(getRelationshipProvenance(null), null);
});
