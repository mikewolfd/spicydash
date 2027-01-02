import assert from 'node:assert/strict';
import test from 'node:test';
import { CURRENT, type FiledConnection } from './connectionFiles.ts';
import { listMoreConnections } from './moreConnections.ts';

const row = (otherId: string, state: number, validFrom: string | null = null): FiledConnection => ({
  otherId, otherName: otherId, state, validFrom, validThrough: null, episodeCount: null, datePrecision: null, detail: null, assertedBy: null,
});

test('lists the kinds that the main list leaves out, with how many there are in all', () => {
  const lists = listMoreConnections({
    name: 'Example University',
    groups: [
      { type: 'ultimate_parent', direction: 'outgoing', counts: [0, 1, 0, 0], rows: [row('org:parent', CURRENT)] },
      { type: 'granted_to', direction: 'incoming', counts: [900, 5, 0, 0], rows: [row('org:a', 0, '2019-01-01'), row('org:b', 0, '2023-01-01'), row('org:c', CURRENT)] },
      { type: 'lobbied_agency', direction: 'outgoing', counts: [3, 0, 0, 0], rows: [row('org:d', 0), row('org:e', 0), row('org:e', 0)] },
      { type: 'a_new_kind', direction: 'outgoing', counts: [1, 0, 0, 0], rows: [row('org:f', 0)] },
    ],
  });
  assert.deepEqual(lists.map(({ list, total }) => [list, total]), [['lobbying_domestic', 2], ['grants', 905], ['other', 1]]);
  assert.deepEqual(lists.map(({ hasRepeats }) => hasRepeats), [true, false, false]);
  assert.deepEqual(lists[1].items.map(({ otherId }) => otherId), ['org:c', 'org:b', 'org:a']);
});

test('lists seats on committees of state legislatures, which the main list leaves out', () => {
  const seat = (otherId: string, assertedBy: string) => ({ ...row(otherId, CURRENT), assertedBy });
  const seats = (counts: number[], rows: FiledConnection[]) =>
    listMoreConnections({ name: 'A', groups: [{ type: 'committee_member', direction: 'outgoing', counts, rows }] });
  const state = seat('org:state', 'openstates:committees');
  const congress = seat('org:house', 'congress-legislators:membership');
  assert.deepEqual(seats([0, 70, 0, 0], [state]).map(({ list, total }) => [list, total]), [['elected', 70]]);
  assert.deepEqual(seats([0, 2, 0, 0], [state, congress]).map(({ total, items }) => [total, items.length]), [[1, 1]]);
  assert.deepEqual(seats([0, 1, 0, 0], [congress]), []);
});

test('has nothing to list for a name without other connections', () => {
  assert.deepEqual(listMoreConnections(undefined), []);
});

test('election spending goes by amount, not by name or date', () => {
  const spent = (otherId: string, detail: string | null, from: string) => ({ ...row(otherId, 0, from), detail });
  const [{ items }] = listMoreConnections({
    name: 'A',
    groups: [{ type: 'opposes_candidate', direction: 'incoming', counts: [4, 0, 0, 0], rows: [
      spent('org:a', '$14 in the 2024 election cycle', '2024-01-01'),
      spent('org:b', null, '2025-01-01'),
      spent('org:c', '$4,830,885 in the 2010 election cycle, 42 payments', '2010-01-01'),
    ] }],
  });
  assert.deepEqual(items.map(({ otherId }) => otherId), ['org:c', 'org:a', 'org:b']);
});

test('a company listed as both owner and subsidiary is marked as disputed', () => {
  const [{ items }] = listMoreConnections({
    name: 'A',
    groups: [
      { type: 'subsidiary_of', direction: 'outgoing', counts: [0, 2, 0, 0], rows: [row('org:both', CURRENT), row('org:owner', CURRENT)] },
      { type: 'subsidiary_of', direction: 'incoming', counts: [0, 1, 0, 0], rows: [row('org:both', CURRENT)] },
    ],
  });
  assert.deepEqual(items.map(({ otherId, conflict }) => [otherId, conflict]), [['org:both', true], ['org:owner', false], ['org:both', true]]);
});
