import assert from 'node:assert/strict';
import test from 'node:test';
import { isRecordConnection, isRecordOrganization, isRecordPerson } from './recordScope.ts';

const connection = (relationship_type: string, more = {}) =>
  isRecordConnection({ relationship_type, subject_kind: 'person', asserted_by: 'a source', ...more });

test('record pages leave out state legislatures, grants and company insiders', () => {
  assert.equal(connection('committee_member'), true);
  assert.equal(connection('committee_member', { asserted_by: 'openstates:committees' }), false);
  assert.equal(connection('granted_to'), false);
  assert.equal(connection('officer_of'), false);
  assert.equal(connection('director_of', { subject_kind: 'organization' }), true);
});

test('a record is listed for its kind, or because a listed connection names it', () => {
  const known = { ends: new Set(['person:1', 'org:1']), connectedOrganizations: new Set(['org:1', 'org:2']) };
  assert.equal(isRecordPerson({ person_id: 'person:1', primary_role: 'sec_insider' }, known), true);
  assert.equal(isRecordPerson({ person_id: 'person:2', primary_role: 'sec_insider' }, known), false);
  assert.equal(isRecordPerson({ person_id: 'person:2', primary_role: 'judge' }, known), true);

  const listed = (org_id: string, org_kind: string, lei?: string) => isRecordOrganization({ org_id, org_kind, lei }, known);
  assert.equal(listed('org:9', 'sam_registrant'), true);
  assert.equal(listed('org:9', 'state_registered_entity'), false);
  assert.equal(listed('org:1', 'state_registered_entity'), true);
  assert.equal(listed('org:2', 'state_registered_entity'), false);
  assert.equal(listed('org:2', 'sec_registrant'), true);
  assert.equal(listed('org:9', 'sec_registrant'), false);
  assert.equal(listed('org:9', 'sec_registrant', '5493001KJTIIGC8Y1R12'), true);
});
