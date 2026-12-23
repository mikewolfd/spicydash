import test from 'node:test';
import assert from 'node:assert/strict';
import type { GraphEdgeRecord } from '../types/graph.ts';
import { groupProfileRelationships } from './relationshipGrouping.ts';
import { paginateEntityRelationships } from './relationshipPages.ts';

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
  assert.equal(mp.dateSummary, '1999; 2001; 2003; filed 2011');
  assert.equal(mp.detailSummary, 'FCC Commissioner & Chairman');
  assert.equal(mp.extraDetailCount, 0);
  assert.equal(mp.roles.length, 2);
  assert.equal(mp.roles[0].roleLabel, 'Hearing witness');
  assert.equal(mp.roles[0].count, 8);
  assert.equal(mp.roles[1].roleLabel, 'Former official');
  assert.equal(mp.roles[1].count, 1);

  // 9 raw edges collapse into 4 distinct chronological entries, with 6 identical 2003 Chairman rows folded
  assert.equal(mp.entries.length, 4);
  assert.equal(mp.entries[0].dateLabel, 'Filed Jul 15, 2011');
  assert.equal(mp.entries[0].count, 1);
  assert.equal(mp.entries[1].dateLabel, '2003');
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
  assert.equal(grouped[0].dateSummary, 'Filed Jul 20, 2001');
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
  assert.equal(grouped[0].dateSummary, 'Jan 3, 2021 to present');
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

const GROUPING_SELF = { dossierKey: 'org:4d85ec915cdd5494' };

test('a parent company page lists its subsidiaries, and the subsidiary page lists its parent', () => {
  const edge = makeEdge({
    relationshipType: 'ultimate_parent',
    subjectId: 'org:4f9d0aca688daf1b',
    subjectLabel: 'Motion Industries, Inc.',
    subjectKind: 'organization',
    objectId: 'org:4d85ec915cdd5494',
    objectLabel: 'Genuine Parts Company',
    objectKind: 'organization',
    roleDetail: undefined,
    validFrom: '2026-04-30',
    validThrough: '2026-12-05',
  });

  const [child] = groupProfileRelationships([edge], GROUPING_SELF);
  assert.equal(child.counterpartLabel, 'Motion Industries, Inc.');
  assert.equal(child.roles[0].roleLabel, 'Subsidiary');
  assert.equal(child.dateSummary, 'Listed Apr 30, 2026 to Dec 5, 2026');

  const [parent] = groupProfileRelationships([edge], { dossierKey: 'org:4f9d0aca688daf1b' });
  assert.equal(parent.counterpartLabel, 'Genuine Parts Company');
  assert.equal(parent.roles[0].roleLabel, 'Parent company');
});

test('a president’s page lists the judges he appointed, not his own appointer', () => {
  const edge = makeEdge({
    relationshipType: 'appointed_by',
    subjectId: 'person:reeves',
    subjectLabel: 'Albert L. Reeves',
    objectId: 'person:harding',
    objectLabel: 'Warren Gamaliel Harding',
    validFrom: '1923-06-24',
  });
  const [judge] = groupProfileRelationships([edge], { dossierKey: 'person:harding' });
  assert.equal(judge.counterpartLabel, 'Albert L. Reeves');
  assert.equal(judge.roles[0].roleLabel, 'Appointed judge');
  const [president] = groupProfileRelationships([edge], { dossierKey: 'person:reeves' });
  assert.equal(president.roles[0].roleLabel, 'Appointing president');
});

function summarize(...edges: Array<Partial<GraphEdgeRecord>>): string {
  const [group] = groupProfileRelationships(
    edges.map((e) => makeEdge({ relationshipType: 'committee_member', ...e })),
    { dossierKey: 'org:fcc' }
  );
  return group.dateSummary;
}

test('an ended role never becomes the start of a present one', () => {
  const ended = { validFrom: '1995-03-01', validThrough: '1999-06-30' };
  const current = { validFrom: '2021-02-01', isCurrent: true };
  assert.equal(summarize(ended, current), '1995–1999; 2021 to present');
  // Still two spans when the first ended the year before the second began.
  assert.equal(
    summarize({ ...ended, validThrough: '2020-12-31' }, current),
    '1995–2020; 2021 to present'
  );
});

test('yearly events are listed, not turned into a term of office', () => {
  const hearing = (year: number) => ({
    relationshipType: 'testified_representing',
    validFrom: `${year}-01-01`,
    validThrough: `${year}-01-01`,
  });
  assert.equal(summarize(hearing(2001), hearing(2002), hearing(2003)), '2001; 2002; 2003');
  assert.equal(
    summarize(...[2001, 2002, 2004, 2006, 2011].map(hearing)),
    '5 periods between 2001 and 2011'
  );
});

test('a nomination the source still flags as current is not shown as a post held today', () => {
  // John Roberts' 2003 D.C. Circuit nomination: the source sets is_current although he left in 2005.
  const [group] = groupProfileRelationships(
    [
      makeEdge({
        relationshipType: 'appointed_to',
        subjectLabel: 'John Roberts',
        objectId: 'org:2e0b2f2746b867a2',
        objectLabel: 'Court of Appeals for the D.C. Circuit',
        validFrom: '2003-05-08',
        isCurrent: true,
      }),
    ],
    { dossierKey: 'person:1' }
  );
  assert.equal(group.dateSummary, 'May 8, 2003');
  assert.equal(group.hasCurrent, false);
});

test('lobbying filing dates are not shown as years of government service', () => {
  const [group] = groupProfileRelationships(
    [
      makeEdge({
        relationshipType: 'former_official_of',
        subjectLabel: 'Nick Goldstein',
        roleDetail: 'Intern, U.S. Environmental Protection Agency',
        validFrom: '2008-07-21',
        validThrough: '2023-07-19',
      }),
    ],
    { dossierKey: 'org:fcc' }
  );
  assert.equal(group.dateSummary, 'Filed Jul 21, 2008 to Jul 19, 2023');
});

test('every relationship type in the public records names its source', () => {
  // Types present in the live relationship table on 22 December 2026.
  const typesInData = [
    'appointed_by', 'appointed_to', 'authorized_committee', 'committee_member',
    'connected_organization', 'director_of', 'former_official_of',
    'joint_fundraising_participant', 'judge_of', 'leadership_pac_sponsor',
    'linked_candidate_committee', 'officer_of', 'principal_campaign_committee',
    'ten_percent_owner_of', 'testified_representing', 'ultimate_parent',
  ];
  const unsourced = typesInData.filter((relationshipType) => {
    const [group] = groupProfileRelationships([makeEdge({ relationshipType })], { dossierKey: 'org:fcc' });
    return !group.roles[0].sourceLabel || !group.roles[0].reason;
  });
  assert.deepEqual(unsourced, []);
});

test('an unknown relationship type claims no source', () => {
  const [group] = groupProfileRelationships(
    [makeEdge({ relationshipType: 'unknown_custom_edge' })],
    { dossierKey: 'org:fcc' }
  );
  assert.equal(group.roles[0].sourceLabel, undefined);
});

test('a record with no role detail says nothing, not a placeholder word', () => {
  const edge: GraphEdgeRecord = {
    key: 'r1', relationshipType: 'judge_of', subjectId: 'person:a', subjectLabel: 'Ann Lee', subjectKind: 'person',
    objectId: 'org:court', objectLabel: 'District Court, D. Idaho', objectKind: 'court', isCurrent: true,
    conflict: false, sourceCatalog: 'spicyentities', validFrom: '2020-02-03',
  };
  const [group] = groupProfileRelationships([edge], { dossierKey: 'org:court' });
  assert.equal(group.detailSummary, '');
  assert.equal(group.entries[0].detail, '');
});

test('a real name wins over the stand-in for an unnamed person', () => {
  const [group] = groupProfileRelationships(
    [
      makeEdge({ key: 'n1', subjectId: 'person:x', subjectLabel: 'Unnamed witness (record 12)' }),
      makeEdge({ key: 'n2', subjectId: 'person:x', subjectLabel: 'Ann Lee' }),
    ],
    { dossierKey: 'org:fcc' }
  );
  assert.equal(group.counterpartLabel, 'Ann Lee');
});

test('dates show no more than the source knows', () => {
  const dates = (edge: Partial<GraphEdgeRecord>) =>
    groupProfileRelationships([makeEdge(edge)], { dossierKey: 'org:fcc' })[0].dateSummary;
  // Nancy Pelosi for Congress: the FEC lists election cycles, so the source knows years only.
  assert.equal(
    dates({ relationshipType: 'principal_campaign_committee', validFrom: '1987-01-01', validThrough: '2026-12-31', datePrecision: 'year' }),
    '1987–2026'
  );
  // A lobbying filing whose record says "year" although it stores a day.
  assert.equal(
    dates({ relationshipType: 'former_official_of', validFrom: '2009-01-22', validThrough: '2009-01-22', datePrecision: 'year' }),
    'Filed 2009'
  );
  // January 1 is a real day when the source says so.
  assert.equal(
    dates({ relationshipType: 'appointed_to', validFrom: '2013-01-01', validThrough: undefined, datePrecision: 'exact_day' }),
    'Jan 1, 2013'
  );
});

test('a committee page lists its current chair and ranking member first, and a member page keeps its order', () => {
  const seat = (name: string, roleDetail: string, validFrom: string, isCurrent = true, committee = 'org:senate') =>
    makeEdge({
      relationshipType: 'committee_member', subjectId: `person:${name}`, subjectLabel: name,
      objectId: committee, objectLabel: committee, roleDetail, validFrom, isCurrent,
    });
  const listed = (edges: GraphEdgeRecord[], selfId: string) => {
    const { relationships } = paginateEntityRelationships({
      rawAllEdges: edges, canonicalId: selfId, key: selfId, entityTitle: 'X', degreeOf: () => 1,
    });
    return {
      paged: relationships.map((edge) => edge.roleDetail),
      shown: groupProfileRelationships(relationships, { dossierKey: selfId, graphNodeId: selfId }).map((g) => g.detailSummary),
    };
  };
  const committee = listed([
    seat('New Member', 'Republican, UT', '2026-01-03'),
    seat('Vice', 'Vice Chair · Republican, FL', '2025-01-03'),
    seat('Ranking', 'Ranking Member · Democrat, WA', '2021-01-03'),
    seat('Leader', 'Chair · Republican, TX', '2013-01-03'),
    seat('Past', 'Former chair · Democrat, WA', '2021-01-03', false),
  ], 'org:senate');
  const order = ['Chair · Republican, TX', 'Ranking Member · Democrat, WA', 'Republican, UT', 'Vice Chair · Republican, FL', 'Former chair · Democrat, WA'];
  assert.deepEqual(committee, { paged: order, shown: order });

  const member = listed([
    seat('Ted', 'Chair', '2013-01-03', true, 'org:commerce'),
    seat('Ted', 'Member', '2025-01-03', true, 'org:rules'),
  ], 'person:Ted');
  assert.deepEqual(member, { paged: ['Member', 'Chair'], shown: ['Member', 'Chair'] });
});
