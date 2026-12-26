import assert from 'node:assert/strict';
import test from 'node:test';
import { DIRECTORY_LINK_TYPES } from '../../data/connectionGroups.ts';
import {
  assertEveryLinkType,
  assertSecRegistrants,
  isDirectoryLink,
  isDirectoryOrganization,
} from './directoryScope.ts';

test('keeps the connections that pages show and leaves out the bulk ones', () => {
  assert.equal(isDirectoryLink({ relationship_type: 'ultimate_parent' }), true);
  for (const type of ['granted_to', 'pudl_ex21_subsidiary_of', 'lobbied_agency', '']) {
    assert.equal(isDirectoryLink({ relationship_type: type }), false, type);
  }
});

test('keeps seats on committees of Congress and leaves out those of state legislatures', () => {
  const seat = (asserted_by: unknown) => isDirectoryLink({ relationship_type: 'committee_member', asserted_by });
  assert.equal(seat('congress-legislators:membership'), true);
  assert.equal(seat(null), true);
  assert.equal(seat('openstates:committees'), false);
  assert.equal(seat(['openstates:committees']), false);
});

test('stops when the release no longer has a kind of connection', () => {
  const rows = [...DIRECTORY_LINK_TYPES].map((relationship_type) => ({ relationship_type }));
  assert.doesNotThrow(() => assertEveryLinkType(rows));
  assert.throws(() => assertEveryLinkType(rows.filter((r) => r.relationship_type !== 'judge_of')), /no judge_of connections/);
});

test('keeps organizations that have a page or a connection', () => {
  const isKept = (row: Record<string, unknown>, isLinked = false) => isDirectoryOrganization({ status: 'active', ...row }, isLinked);
  assert.equal(isKept({ org_kind: 'sam_registrant', state: 'VA' }), true);
  assert.equal(isKept({ org_kind: 'state_registered_entity' }), false);
  assert.equal(isKept({ org_kind: 'state_registered_entity' }, true), true);
  assert.equal(isKept({ org_kind: 'sec_registrant', state: null }), true);
  assert.equal(isKept({ org_kind: 'sec_registrant', state: 'DE' }), false);
  assert.equal(isKept({ org_kind: 'sec_registrant', state: 'DE' }, true), true);
  assert.equal(isKept({ org_kind: 'sec_registrant', state: 'DE', status: 'merged' }), true);
  assert.equal(isKept({ org_kind: 'healthcare_organization' }), false);
  assert.equal(isKept({ org_kind: 'healthcare_organization', parent_org_id: 'org:1' }), true);
});

test('stops when the rule for SEC registrants leaves out most of them', () => {
  assert.throws(() => assertSecRegistrants(4_000), /4000 SEC registrants/);
  assert.doesNotThrow(() => assertSecRegistrants(61_763));
});
