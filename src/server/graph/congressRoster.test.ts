import assert from 'node:assert/strict';
import test from 'node:test';
import { DirectoryNames, indexPeople, isServingInCongress, personMatch, personPageKey } from '../directory.ts';
import { createSeatStatus } from './committeeSeats.ts';
import { readCommitteeTitles } from './committeeTitles.ts';
import { buildProjectedGraphEdges } from './graphIndexBuilders.ts';
import { mergeRoster, readRoster } from './congressRoster.ts';

const TODAY = '2026-12-23';
const roster = readRoster([
  { id: { bioguide: 'A000001' }, name: { official_full: 'Al Moved' }, terms: [
    { type: 'rep', start: '2025-01-03', end: '2026-11-30', state: 'OK', district: 1, party: 'Republican' },
    { type: 'sen', start: '2026-11-30', end: '2027-01-03', state: 'OK', party: 'Republican' },
  ] },
  { id: { bioguide: 'B000002' }, name: { first: 'Bea', last: 'New' }, terms: [
    { type: 'rep', start: '2026-11-30', end: '2027-01-03', state: 'OK', district: 1, party: 'Republican' },
  ] },
]);
const members = mergeRoster(
  [{ bioguide_id: 'A000001', name: 'Al Moved', terms: [{ chamber: 'house', state: 'OK', district: 1, start: '2025-01-03', end: '2027-01-03' }] }],
  roster
);
const crosswalk = ['A000001', 'B000002'].map((id, i) => ({
  audience: 'publishable', status: 'active', primary_role: 'legislator', as_of: '2026-11-22',
  person_id: `person:${i}`, bioguide_id: id, canonical_name: id,
}));
const people = indexPeople(crosswalk, members, new DirectoryNames(), [], TODAY);

test('the newer directory decides who serves, and in which chamber', () => {
  const moved = people.byExternal.get('a000001')!;
  assert.match(personMatch(moved).subtitle, /^U\.S\. Senate · OK/);
  assert.equal(isServingInCongress(moved, 'Senate'), true);
  assert.equal(isServingInCongress(moved, 'House'), false);
  assert.equal(isServingInCongress(people.byExternal.get('b000002')!, 'House'), true);
});

test('a member has one page, under the number that other sources use', () => {
  assert.equal(personMatch(people.byId.get('person:0')!).key, 'A000001');
  assert.equal(personPageKey({ id: 'person:9', role: 'legislator', bioguide: '' }), 'person:9');
  assert.equal(personPageKey({ id: 'person:9', role: 'judge', bioguide: 'A000001' }), 'person:9');
});

const seat = (over: Record<string, unknown> = {}) => ({
  relationship_type: 'committee_member', subject_entity_id: 'person:0', object_identifier: 'ssaf13',
  valid_through: '2026-11-04', is_current: false, asserted_by: ['congress-legislators:membership'], ...over,
});

test('a seat on the newest roster is held, and an older end stays an end', () => {
  const rows = [...Array.from({ length: 100 }, () => seat()), seat({ valid_through: '2025-01-02' })];
  const statusOf = createSeatStatus(rows, people, TODAY);
  assert.deepEqual(statusOf(rows[0]), { isCurrent: true, lastConfirmed: '2026-11-04' });
  assert.deepEqual(statusOf(rows[100]), { isCurrent: false });
  // Without a roster behind it, the last day on file is a real end.
  assert.deepEqual(createSeatStatus([seat()], people, TODAY)(seat()), { isCurrent: false });
});

test('a seat ends when its member leaves the chamber', () => {
  const statusOf = createSeatStatus([], people, TODAY);
  assert.deepEqual(statusOf(seat({ object_identifier: 'hswm04', is_current: true })), { isCurrent: false, endedOn: '2026-11-30' });
  assert.deepEqual(statusOf(seat({ is_current: true })), { isCurrent: true });
});

test('a witness is not linked to an organization on the strength of a former job', () => {
  const witness = (role_detail: string) => ({
    relationship_type: 'testified_representing', relationship_key: role_detail, role_detail,
    subject_entity_id: 'person:0', object_entity_id: 'org:energy', object_identifier: 'Department of Energy',
  });
  const { edges, relationshipCounts, unlinkedWitnessIds } = buildProjectedGraphEdges(
    [witness('President, Example Institute; Former Assistant Secretary'), witness('Assistant Secretary')],
    people, new Map(), new Map(), new Map()
  );
  assert.deepEqual(edges.map((edge) => edge.roleDetail), ['Assistant Secretary']);
  assert.equal(relationshipCounts.testified_representing, 1);
  assert.deepEqual(unlinkedWitnessIds, ['person:0']);
});

test('a current seat takes its title from the committee roster, never from an earlier Congress', () => {
  const titles = readCommitteeTitles({
    SSCM: [{ bioguide: 'A000001', title: 'Chairman' }],
    SSCM33: [{ bioguide: 'A000001' }],
  });
  const held = (object_identifier: string, over: Record<string, unknown> = {}) =>
    seat({ object_identifier, is_current: true, valid_through: null, role_detail: 'Title Ranking; rank 1', ...over });
  const { edges } = buildProjectedGraphEdges(
    [
      held('sscm00'),
      held('sscm33'),
      held('sscm34', { is_current: false, valid_through: '2025-01-02', role_detail: 'Title (inferred) Ranking Member' }),
      held('sscm35', { is_current: false, valid_through: '2025-01-02', role_detail: 'rank 4' }),
    ],
    people, new Map(), new Map(), new Map(), new Map(), titles
  );
  assert.deepEqual(edges.map((edge) => edge.roleDetail), ['Chair', undefined, 'Former ranking member', undefined]);
});
