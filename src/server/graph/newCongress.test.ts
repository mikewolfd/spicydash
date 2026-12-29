import assert from 'node:assert/strict';
import test from 'node:test';
import { DirectoryNames, indexPeople, isServingInCongress, personMatch, personSummary } from '../directory.ts';
import { findSeatsCongress } from '../dossiers/archetypes/entityGraphResolver.ts';
import type { GraphEdgeRecord } from '../../types/graph.ts';
import { createSeatStatus } from './committeeSeats.ts';
import { currentCommitteeTitle, readCommitteeTitles, requireChairs } from './committeeTitles.ts';
import { readRoster, rosterDay } from './congressRoster.ts';

const LAST_DAY = '2027-01-02';
const id = (i: number): string => `A${String(i).padStart(6, '0')}`;

/** 470 members whose terms end with the 119th Congress, and 67 senators whose terms go on. */
const listOf = (returning = 0) =>
  readRoster(
    Array.from({ length: 537 }, (_, i) => ({
      id: { bioguide: id(i) },
      name: { official_full: `Member ${i}` },
      terms: [
        i < 470
          ? { type: 'rep', start: '2025-01-03', end: '2027-01-03', state: 'OK', district: 1, party: 'Republican' }
          : { type: 'sen', start: '2023-01-03', end: '2029-01-03', state: 'OK', party: 'Democrat' },
        ...(i < returning ? [{ type: 'rep', start: '2027-01-03', end: '2029-01-03', state: 'OK', district: 1, party: 'Republican' }] : []),
      ],
    }))
  );

const peopleOn = (roster: ReturnType<typeof listOf>, day: string) =>
  indexPeople(
    roster.map((row, i) => ({
      audience: 'publishable', status: 'active', primary_role: 'legislator', as_of: LAST_DAY,
      person_id: `person:${i}`, bioguide_id: row.bioguide_id, canonical_name: row.name,
    })),
    roster, new DirectoryNames(), [], day
  );

test('until the new list of members arrives, the old one counts as of the last Congress', () => {
  assert.equal(rosterDay(listOf(), LAST_DAY), LAST_DAY);
  assert.equal(rosterDay(listOf(), '2027-01-10'), LAST_DAY);
  assert.equal(rosterDay(listOf(400), '2027-01-10'), '2027-01-10');
  assert.throws(() => rosterDay(listOf(), '2027-06-01'), /names only/);
  assert.throws(() => rosterDay(listOf().slice(0, 300), '2027-01-10'), /names only/);

  const serving = (roster: ReturnType<typeof listOf>) =>
    [...peopleOn(roster, rosterDay(roster, '2027-01-10')).byId.values()].filter((person) => isServingInCongress(person)).length;
  assert.equal(serving(listOf()), 537);
  assert.equal(serving(listOf(400)), 467);
});

test('few chairs stop the build, except while a new Congress chooses them', () => {
  assert.throws(() => requireChairs({}, '2026-12-29'), /only 0 chairs/);
  assert.deepEqual(requireChairs({}, '2027-01-10'), {});
  assert.throws(() => requireChairs({}, '2027-06-01'), /only 0 chairs/);
});

test('a title from the last Congress says so, for each chamber by itself', () => {
  const roster = {
    HSAG: [{ bioguide: id(0), title: 'Chairman' }, { bioguide: id(401) }, { bioguide: id(402) }, { bioguide: id(403) }],
    SSAF: [{ bioguide: id(500), title: 'Chairwoman' }],
    JSEC: [{ bioguide: id(500), title: 'Chairman' }],
  };
  const titlesOn = (day: string, members = listOf(400)) => {
    const titles = readCommitteeTitles(roster, members, day);
    return [
      currentCommitteeTitle(titles, 'hsag00', id(0)),
      currentCommitteeTitle(titles, 'ssaf00', id(500)),
      currentCommitteeTitle(titles, 'jsec00', id(500)),
    ];
  };
  assert.deepEqual(titlesOn(LAST_DAY), ['Chair', 'Chair', 'Chair']);
  assert.deepEqual(titlesOn('2027-01-20'), ['Chair in the 119th Congress', 'Chair', 'Chair in the 119th Congress']);
  // A new list seats only people who serve.
  assert.deepEqual(titlesOn('2027-01-20', listOf(470)), ['Chair', 'Chair', 'Chair']);
});

test('seats of the last Congress stay until the new one sets the committee', () => {
  const seat = (over: Record<string, unknown> = {}) => ({
    relationship_type: 'committee_member', subject_entity_id: 'person:0', object_identifier: 'hsag00', valid_from: '2025-01-15',
    valid_through: '2026-12-20', is_current: false, asserted_by: ['congress-legislators:membership'], ...over,
  });
  const day = '2027-01-20';
  const people = peopleOn(listOf(400), day);
  const oldList = Array.from({ length: 100 }, () => seat());
  const open = seat({ is_current: true, valid_through: null });
  const newSeat = seat({ is_current: true, valid_from: '2027-01-15', valid_through: null });

  const before = createSeatStatus(oldList, people, day);
  assert.deepEqual(before(seat()), { isCurrent: true, lastConfirmed: '2026-12-20' });
  assert.deepEqual(before(open), { isCurrent: true, lastConfirmed: LAST_DAY });

  const after = createSeatStatus([...oldList, newSeat], people, day);
  const staleOpen = seat({ is_current: true, as_of: '2027-01-15', valid_through: null });
  assert.deepEqual(after(seat()), { isCurrent: false, endedOn: '2027-01-03' });
  assert.deepEqual(after(open), { isCurrent: false, endedOn: '2027-01-03' });
  // Release publication date (as_of) must not disguise a stale prior-Congress open seat as refreshed.
  assert.deepEqual(after(staleOpen), { isCurrent: false, endedOn: '2027-01-03' });
  assert.deepEqual(after(newSeat), { isCurrent: true });
  assert.deepEqual(after(seat({ object_identifier: 'hsas00' })), { isCurrent: true, lastConfirmed: '2026-12-20' });
  assert.deepEqual(createSeatStatus(oldList, people, '2027-06-01')(seat()), { isCurrent: false, endedOn: '2027-01-03' });
  assert.deepEqual(createSeatStatus(oldList, people, '2027-06-01')(open), { isCurrent: false, endedOn: '2027-01-03' });
  assert.deepEqual(createSeatStatus(oldList, people, '2027-06-01')(staleOpen), { isCurrent: false, endedOn: '2027-01-03' });
  const newRoster = Array.from({ length: 100 }, () => seat({ valid_through: '2027-01-15' }));
  assert.deepEqual(createSeatStatus(newRoster, people, day)(staleOpen), { isCurrent: true });
});

test('mixed prior- and new-Congress seats keep the caveat, and directory search labels avoid contradicting ended terms', (t) => {
  const edge = (lastConfirmed: string): GraphEdgeRecord => ({
    key: lastConfirmed, relationshipType: 'committee_member', isCurrent: true, lastConfirmed,
    subjectId: 'person:0', subjectLabel: 'Member 0', subjectKind: 'person',
    objectId: 'org:c', objectLabel: 'Committee', objectKind: 'organization',
    conflict: false, sourceCatalog: 'spicyentities',
  });
  assert.deepEqual(findSeatsCongress([edge('2026-12-20')], '2027-01-20'), { seatsFromCongress: 119, seatsPartial: false });
  assert.deepEqual(findSeatsCongress([edge('2026-12-20'), edge('2027-01-15')], '2027-01-20'), { seatsFromCongress: 119, seatsPartial: true });
  assert.deepEqual(findSeatsCongress([edge('2027-01-15')], '2027-01-20'), {});

  t.mock.timers.enable({ apis: ['Date'], now: Date.parse('2027-01-10T18:00:00Z') });
  const person = peopleOn(listOf(), LAST_DAY).byId.get('person:0')!;
  assert.equal(personSummary(person), '119th Congress · House · OK · Republican · Term ended Jan 3, 2027');
  assert.equal(personMatch(person).rank?.seat?.fromEndedCongress, 119);
});
