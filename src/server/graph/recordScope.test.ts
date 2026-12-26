import assert from 'node:assert/strict';
import test from 'node:test';
import { BOARD_LINK_TYPES, DIRECTORY_LINK_TYPES } from '../../data/connectionGroups.ts';
import { assertEveryLinkType, isRecordConnection, isRecordOrganization } from './recordScope.ts';

const connection = (relationship_type: string, more = {}) =>
  isRecordConnection({ relationship_type, subject_kind: 'person', asserted_by: 'a source', ...more });

test('the directory leaves out state legislatures and grants, which record pages list from the entity files', () => {
  assert.equal(connection('committee_member'), true);
  assert.equal(connection('committee_member', { asserted_by: 'openstates:committees' }), false);
  assert.equal(connection('granted_to'), false);
  assert.equal(connection('officer_of'), true);
});

test('stops when the release no longer has a kind of connection', () => {
  const rows = [...DIRECTORY_LINK_TYPES, ...BOARD_LINK_TYPES].map((relationship_type) => ({ relationship_type }));
  assert.doesNotThrow(() => assertEveryLinkType(rows));
  assert.throws(() => assertEveryLinkType(rows.filter((r) => r.relationship_type !== 'judge_of')), /no judge_of connections/);
});

test('keeps the main organizations, and the bulk ones that a connection names', () => {
  const known = { ends: new Set(['ref_org:de-1']) };
  assert.equal(isRecordOrganization({ org_id: 'org:1' }, known), true);
  assert.equal(isRecordOrganization({ org_id: 'ref_org:de-1' }, known), true);
  assert.equal(isRecordOrganization({ org_id: 'ref_org:de-2' }, known), false);
});
