import assert from 'node:assert/strict';
import test from 'node:test';
import {
  formatEntityDateSpan,
  formatEntityEpisodeMeta,
  formatEntityName,
  formatEntityRelLabel,
  formatEntitySource,
  formatReleaseName,
} from './format.ts';

test('a relationship says what the other name is to the page’s own', () => {
  assert.equal(formatEntityRelLabel('director_of', 'object'), 'Board director');
  assert.equal(formatEntityRelLabel('lobbies_for', 'subject'), 'Lobbying client');
  assert.equal(formatEntityRelLabel('pudl_ex21_subsidiary_of', 'object'), 'Subsidiary');
  assert.equal(formatEntityRelLabel('trustee_of', 'object'), 'Trustee');
  assert.equal(formatEntityRelLabel('trustee_of', 'subject'), 'Trustee of');
  // Every row so far is a subcommittee of Congress and its committee.
  assert.equal(formatEntityRelLabel('state_chamber_of', 'subject'), 'Part of');
  // Releases up to seed-v73 file Canadian lobbying under the state types.
  for (const type of ['state_lobbyist_at', 'state_lobbies_for', 'canada_lobbyist_at', 'canada_lobbies_for']) assert.match(formatEntityRelLabel(type, 'subject'), /Canadian/);
});

test('between two names, a relationship reads from the first to the second', () => {
  assert.equal(formatEntityRelLabel('ten_percent_owner_of'), 'Owns more than 10% of');
  assert.equal(formatEntityRelLabel('gleif_direct_parent'), 'Directly owned by');
  assert.equal(formatEntityRelLabel('fara_agent_at'), 'FARA agent at');
  assert.equal(formatEntityRelLabel('bank_holding_subsidiary_of'), 'Owned by bank holding company');
  assert.equal(formatEntityRelLabel('telecom_holding_subsidiary_of'), 'Owned by telecom parent');
  assert.equal(formatEntityRelLabel('audited_by', 'object'), 'Audit client');
  assert.equal(formatEntityRelLabel('enforcement_action_against', 'object'), 'Subject of enforcement action by');
});

test('dates and what is known about them are in words', () => {
  assert.equal(formatEntityDateSpan('2025-09-30', null, true, 'exact_day'), 'Since Sep 30, 2025');
  assert.equal(formatEntityDateSpan('2024-02-01', '2025-03-02', false), 'Feb 1, 2024 to Mar 2, 2025');
  assert.equal(formatEntityDateSpan(null, null, false), 'Past');
  assert.equal(
    formatEntityDateSpan('2025-11-10', '2026-02-09', true, 'exact_day', 'sec:forms345', true),
    'Last reported Feb 9, 2026'
  );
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

test('a source is named by its publisher, never by its code', () => {
  assert.equal(formatEntitySource('sam:exclusions'), 'SAM.gov exclusions list');
  assert.equal(formatEntitySource('irs990:schedule-r'), 'IRS');
  assert.equal(formatEntitySource('sec-adv:schedule-a'), 'SEC');
  // Another system that begins with the same letters
  assert.equal(formatEntitySource('secretary_of_state:filings'), 'Secretary of state filings');
  assert.equal(formatEntitySource('congressional-tech:witness-appearances'), 'Congressional hearing records');
  assert.equal(formatEntitySource('usaspending:prime-transaction-parent; usaspending:recipient-profile'), 'USAspending');
});

test('a name in capitals reads as a name', () => {
  assert.equal(formatEntityName('BANK OF AMERICA CORP /DE/'), 'Bank of America Corp.');
  assert.equal(formatEntityName('HCA HEALTHCARE, INC.'), 'HCA Healthcare, Inc.');
  assert.equal(formatEntityName('Aon plc'), 'Aon plc');
});
