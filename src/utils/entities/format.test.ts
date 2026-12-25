import assert from 'node:assert/strict';
import test from 'node:test';
import {
  formatEntityDateSpan,
  formatEntityEpisodeMeta,
  formatEntityRelLabel,
  formatReleaseName,
} from './format.ts';

test('a relationship says what the other name is to the page’s own', () => {
  assert.equal(formatEntityRelLabel('director_of', 'object'), 'Board director');
  assert.equal(formatEntityRelLabel('lobbies_for', 'subject'), 'Lobbying client');
  assert.equal(formatEntityRelLabel('pudl_ex21_subsidiary_of', 'object'), 'Subsidiary');
  assert.equal(formatEntityRelLabel('trustee_of', 'object'), 'Trustee');
  assert.equal(formatEntityRelLabel('trustee_of', 'subject'), 'Trustee of');
});

test('between two names, a relationship reads from the first to the second', () => {
  assert.equal(formatEntityRelLabel('ten_percent_owner_of'), 'Owns 10% or more of');
  assert.equal(formatEntityRelLabel('gleif_direct_parent'), 'Directly owned by');
  assert.equal(formatEntityRelLabel('fara_agent_at'), 'FARA agent at');
  assert.equal(formatEntityRelLabel('bank_holding_parent_of'), 'Owned by bank holding company');
  assert.equal(formatEntityRelLabel('audited_by', 'object'), 'Audit client');
  assert.equal(formatEntityRelLabel('enforcement_action_against', 'object'), 'Subject of enforcement action by');
});

test('dates and what is known about them are in words', () => {
  assert.equal(formatEntityDateSpan('2025-09-30', null, true, 'exact_day'), 'Since Sep 30, 2025');
  assert.equal(formatEntityDateSpan('2024-02-01', '2025-03-02', false), 'Feb 1, 2024 to Mar 2, 2025');
  assert.equal(formatEntityDateSpan(null, null, false), 'Past');
  assert.deepEqual(
    formatEntityEpisodeMeta({ episodeCount: 1, datePrecision: 'exact_day', dateBasis: 'observed_span', endKind: 'open_as_of', observedAt: '2026-07-01' }),
    ['Dates are of the first and last filing we have', 'No end reported', 'Last seen Jul 1, 2026']
  );
  assert.deepEqual(formatEntityEpisodeMeta({ endKind: 'assumed_open_rule' }), ['No end reported, may have ended']);
});

test('a version of the data has a short name', () => {
  assert.equal(formatReleaseName('urn:example:release:seed-v71:abc'), 'Version 71');
  assert.equal(formatReleaseName('nightly'), 'nightly');
});
