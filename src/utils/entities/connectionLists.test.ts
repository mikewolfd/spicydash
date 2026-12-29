import assert from 'node:assert/strict';
import test from 'node:test';
import { addConnection, countConnections, emptyConnectionLists, setAsideOwnershipConflicts } from './connectionLists.ts';

const tie = (counterpartyId: string, isCurrent = true) => ({
  relationshipType: 'subsidiary_of', direction: 'outgoing' as const, counterpartyId, counterpartyName: counterpartyId,
  validFrom: null, validThrough: null, isCurrent, assumedOpen: false, conflict: false, episodeCount: null, datePrecision: null, roleDetail: null, assertedBy: null,
});

test('a company given as both owner and subsidiary is stated as neither, and every tie is still counted once', () => {
  const lists = emptyConnectionLists();
  const add = (list: 'parents' | 'subsidiaries', ...ties: ReturnType<typeof tie>[]) => {
    ties.forEach((one) => addConnection(lists, list, one));
    countConnections(lists.totals, list, ties.length);
  };
  add('parents', tie('org:utility'), tie('org:holding'), tie('org:sold', false));
  add('subsidiaries', tie('org:utility'), tie('org:mine'), tie('org:sold'));
  setAsideOwnershipConflicts(lists);
  assert.deepEqual(lists.ownershipTree.parents.map(({ entityId }) => entityId), ['org:holding', 'org:sold']);
  assert.deepEqual(lists.ownershipTree.subsidiaries.map(({ entityId }) => entityId), ['org:mine', 'org:sold']);
  assert.deepEqual(lists.relationships.ownership?.map(({ counterpartyId, conflict }) => [counterpartyId, conflict]), [['org:utility', true], ['org:utility', true]]);
  assert.deepEqual(lists.totals, { parents: 2, subsidiaries: 2, ownership: 2 });
});

test('disputed past ties stay hidden while the list has current ones', () => {
  const lists = emptyConnectionLists();
  addConnection(lists, 'parents', tie('org:x', false));
  addConnection(lists, 'subsidiaries', tie('org:x', false));
  lists.hidden = { parents: 1, subsidiaries: 1 };
  addConnection(lists, 'ownership', tie('org:fund'));
  lists.totals = { ownership: 1 };
  setAsideOwnershipConflicts(lists);
  assert.equal(lists.relationships.ownership?.length, 1);
  assert.deepEqual([lists.totals, lists.hidden], [{ ownership: 1 }, { parents: 0, subsidiaries: 0, ownership: 2 }]);
});
