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
      { type: 'lobbied_agency', direction: 'outgoing', counts: [2, 0, 0, 0], rows: [row('org:d', 0), row('org:e', 0)] },
      { type: 'a_new_kind', direction: 'outgoing', counts: [1, 0, 0, 0], rows: [row('org:f', 0)] },
    ],
  });
  assert.deepEqual(lists.map(({ list, total }) => [list, total]), [['lobbying', 2], ['grants', 905], ['other', 1]]);
  assert.deepEqual(lists[1].items.map(({ otherId }) => otherId), ['org:c', 'org:b', 'org:a']);
});

test('has nothing to list for a name without other connections', () => {
  assert.deepEqual(listMoreConnections(undefined), []);
});
