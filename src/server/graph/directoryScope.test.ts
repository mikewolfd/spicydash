import assert from 'node:assert/strict';
import test from 'node:test';
import { BOARD_LINK_TYPES, DIRECTORY_LINK_TYPES } from '../../data/connectionGroups.ts';
import {
  assertEveryLinkType,
  isDirectoryOrganization,
  isLoadedLink,
} from './directoryScope.ts';

test('keeps the connections that pages show and leaves out the bulk ones', () => {
  for (const type of ['ultimate_parent', 'director_of']) assert.equal(isLoadedLink({ relationship_type: type }), true, type);
  for (const type of ['granted_to', 'pudl_ex21_subsidiary_of', 'lobbied_agency', '']) {
    assert.equal(isLoadedLink({ relationship_type: type }), false, type);
  }
});

test('keeps seats on committees of Congress and leaves out those of state legislatures', () => {
  const seat = (asserted_by: unknown) => isLoadedLink({ relationship_type: 'committee_member', asserted_by });
  assert.equal(seat('congress-legislators:membership'), true);
  assert.equal(seat(null), true);
  assert.equal(seat('openstates:committees'), false);
  assert.equal(seat(['openstates:committees']), false);
});

test('stops when the release no longer has a kind of connection', () => {
  const rows = [...DIRECTORY_LINK_TYPES, ...BOARD_LINK_TYPES].map((relationship_type) => ({ relationship_type }));
  assert.doesNotThrow(() => assertEveryLinkType(rows));
  assert.throws(() => assertEveryLinkType(rows.filter((r) => r.relationship_type !== 'judge_of')), /no judge_of connections/);
});

test('keeps the main organizations, and the reference ones that a link names', () => {
  assert.equal(isDirectoryOrganization('org:0123abcd', false), true);
  assert.equal(isDirectoryOrganization('ref_org:de-0123', false), false);
  assert.equal(isDirectoryOrganization('ref_org:de-0123', true), true);
});
