import test from 'node:test';
import assert from 'node:assert/strict';
import type { WeightedNetworkLink } from '../types/graph.ts';
import {
  assignBridgeIdentityKeys,
  formatAnchorRolePhrase,
  groupCorridorLinks,
  normalizeBridgeIdentityKey,
} from './corridorGrouping.ts';

function makeLink(
  overrides: Partial<WeightedNetworkLink>
): WeightedNetworkLink {
  return {
    target: { id: 'org:a', label: 'Navy Department', kind: 'org', degree: 12 },
    clusterId: 'cross_sector',
    clusterLabel: 'Cross-sector bridges',
    sharedBridgeCount: 1,
    adamicAdarScore: 0.32,
    relativeStrength: 20,
    isClosedTriangle: false,
    crossDomain: true,
    hasConflict: false,
    bridges: [
      {
        id: 'person:barnett',
        label: 'JAMES ARDEN BARNETT jr',
        kind: 'person',
        degree: 8,
        relToAnchor: 'Former official',
        relToTarget: 'Testified for',
        conflict: false,
      },
    ],
    ...overrides,
  };
}

test('normalizeBridgeIdentityKey collapses single-letter middle initials for people without merging orgs', () => {
  assert.equal(
    normalizeBridgeIdentityKey('JASON C. SCISM', 'person'),
    normalizeBridgeIdentityKey('JASON SCISM', 'person')
  );
  assert.equal(
    normalizeBridgeIdentityKey('JAMES ARDEN BARNETT jr', 'person'),
    'james arden barnett jr'
  );
  assert.notEqual(
    normalizeBridgeIdentityKey('U S Department of Energy', 'org'),
    normalizeBridgeIdentityKey('Department of Energy', 'org')
  );
});

test('groupCorridorLinks collapses multiple single-connector rows sharing the same person into one grouped card', () => {
  const houseMulti = makeLink({
    target: {
      id: 'org:house',
      label: 'U.S. House of Representatives',
      kind: 'org',
      degree: 100,
    },
    clusterId: 'revolving_door',
    clusterLabel: 'Revolving door & service',
    sharedBridgeCount: 3,
    adamicAdarScore: 1.8,
    relativeStrength: 100,
    bridges: [
      {
        id: 'person:1',
        label: 'JASON C. SCISM',
        kind: 'person',
        degree: 3,
        relToAnchor: 'Former official',
        relToTarget: 'Former official',
        conflict: false,
      },
      {
        id: 'person:2',
        label: 'TERRY HAINES',
        kind: 'person',
        degree: 4,
        relToAnchor: 'Former official',
        relToTarget: 'Former official',
        conflict: false,
      },
      {
        id: 'person:3',
        label: 'ROBERT SEAN STIEN',
        kind: 'person',
        degree: 5,
        relToAnchor: 'Former official',
        relToTarget: 'Former official',
        conflict: false,
      },
    ],
  });

  const navy = makeLink({
    target: { id: 'org:navy', label: 'Navy Department', kind: 'org', degree: 10 },
  });
  const energy = makeLink({
    target: {
      id: 'org:ec',
      label: 'Energy and Commerce Committee',
      kind: 'org',
      degree: 40,
    },
  });
  const state = makeLink({
    target: {
      id: 'org:state',
      label: 'State Department',
      kind: 'org',
      degree: 20,
    },
    bridges: [
      {
        id: 'person:kennard',
        label: 'William E. Kennard',
        kind: 'person',
        degree: 5,
        relToAnchor: 'Testified for',
        relToTarget: 'Former official',
        conflict: false,
      },
    ],
  });

  const items = groupCorridorLinks([houseMulti, state, navy, energy]);
  assert.equal(items.length, 3);
  assert.equal(items[0].kind, 'corridor');
  assert.equal(items[1].kind, 'corridor');
  assert.equal(items[2].kind, 'shared-connector');
  if (items[2].kind === 'shared-connector') {
    assert.equal(items[2].bridge.label, 'JAMES ARDEN BARNETT jr');
    assert.deepEqual(
      items[2].targets.map((t) => t.target.label),
      ['Navy Department', 'Energy and Commerce Committee']
    );
  }
});

test('groupCorridorLinks deduplicates repeated roleDetail segments and formatAnchorRolePhrase avoids double prepositions', () => {
  const linkA = makeLink({
    target: { id: 'org:navy', label: 'Navy Department', kind: 'org', degree: 10 },
    bridges: [
      {
        id: 'person:barnett',
        label: 'JAMES ARDEN BARNETT jr',
        kind: 'person',
        degree: 8,
        relToAnchor: 'Testified for',
        relToTarget: 'Former official',
        roleDetail: 'Chief · Rear Admiral, U.S. Navy',
        conflict: false,
      },
    ],
  });
  const linkB = makeLink({
    target: {
      id: 'org:ec',
      label: 'Energy and Commerce Committee',
      kind: 'org',
      degree: 40,
    },
    bridges: [
      {
        id: 'person:barnett',
        label: 'JAMES ARDEN BARNETT jr',
        kind: 'person',
        degree: 8,
        relToAnchor: 'Testified for',
        relToTarget: 'Former official',
        roleDetail: 'Chief · General Counsel, House Energy and Commerce Committee',
        conflict: false,
      },
    ],
  });

  const [grouped] = groupCorridorLinks([linkA, linkB]);
  assert.equal(grouped.kind, 'shared-connector');
  if (grouped.kind === 'shared-connector') {
    assert.equal(
      grouped.bridge.roleDetail,
      'Chief · Rear Admiral, U.S. Navy · General Counsel, House Energy and Commerce Committee'
    );
  }

  assert.equal(
    formatAnchorRolePhrase('Testified for', 'Federal Communications Commission'),
    'Testified for Federal Communications Commission'
  );
  assert.equal(
    formatAnchorRolePhrase('Former official', 'Federal Communications Commission'),
    'Former official at Federal Communications Commission'
  );
});

test('people with different middle initials keep different identities', () => {
  const keysFor = (...labels: string[]) => {
    const keys = assignBridgeIdentityKeys(labels.map((label, i) => ({ id: `person:${i}`, label, kind: 'person' })));
    return labels.map((_, i) => keys.get(`person:${i}`));
  };
  const [a, b] = keysFor('John A. Smith', 'John B. Smith');
  assert.notEqual(a, b);

  const [full, short] = keysFor('JASON C. SCISM', 'Jason Scism');
  assert.equal(full, short);

  // With two initials in use, a record without one could be either person.
  const [first, second, plain] = keysFor('John A. Smith', 'John B. Smith', 'John Smith');
  assert.equal(new Set([first, second, plain]).size, 3);
});

test('groupCorridorLinks never joins two directory records that only share a name', () => {
  const via = (id: string, label: string) => [
    { id, label, kind: 'person', degree: 2, relToAnchor: 'Former official', relToTarget: 'Former official', conflict: false },
  ];
  const items = groupCorridorLinks([
    makeLink({ target: { id: 'org:navy', label: 'Navy Department', kind: 'org', degree: 1 }, bridges: via('person:1', 'John A. Smith') }),
    makeLink({ target: { id: 'org:army', label: 'Army Department', kind: 'org', degree: 1 }, bridges: via('person:2', 'John B. Smith') }),
  ]);
  assert.deepEqual(items.map((i) => i.kind), ['corridor', 'corridor']);
});

test('a group badge appears only when it is true of every institution on the card', () => {
  const [mixed] = groupCorridorLinks([
    makeLink({ target: { id: 'org:navy', label: 'Navy Department', kind: 'org', degree: 1 }, isClosedTriangle: true, hasConflict: true }),
    makeLink({ target: { id: 'org:army', label: 'Army Department', kind: 'org', degree: 1 } }),
  ]);
  assert.equal(mixed.kind === 'shared-connector' && mixed.isClosedTriangle, false);
  assert.equal(mixed.kind === 'shared-connector' && mixed.hasConflict, false);
  const [all] = groupCorridorLinks([
    makeLink({ target: { id: 'org:navy', label: 'Navy Department', kind: 'org', degree: 1 }, isClosedTriangle: true }),
    makeLink({ target: { id: 'org:army', label: 'Army Department', kind: 'org', degree: 1 }, isClosedTriangle: true }),
  ]);
  assert.equal(all.kind === 'shared-connector' && all.isClosedTriangle, true);
});
