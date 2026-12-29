import assert from 'node:assert/strict';
import test from 'node:test';
import {
  formatAllFilterOptionLabel,
  formatBytesCompact,
  formatCatalogUpdatedLabel,
  formatRelationshipLabel,
  formatRowCount,
  formatUsdCompact,
  getRelationshipProvenance,
} from './formatters';

test('formatUsdCompact keeps small amounts exact and rounds before it picks a unit', () => {
  const cases: Array<[number, string]> = [
    [0, '$0'],
    [12.345, '$12.35'],
    [999.999, '$1,000'],
    [1_499, '$1,499'],
    [1_500, '$1,500'],
    [9_999.6, '$10K'],
    [12_345, '$12.3K'],
    [450_400, '$450K'],
    [999_999, '$1M'],
    [1_234_567, '$1.23M'],
    [999_999_999, '$1B'],
    [6_300_000_000, '$6.30B'],
    [999_999_000_000, '$1.00T'],
    [-1_500, '-$1,500'],
    [-5_000_000, '-$5M'],
    [NaN, 'Not reported'],
  ];
  for (const [amount, expected] of cases) assert.equal(formatUsdCompact(amount), expected, String(amount));
});

test('formatRowCount and formatBytesCompact round before they pick a unit', () => {
  assert.equal(formatRowCount(1_500), '1,500');
  assert.equal(formatRowCount(49_256), '49K');
  assert.equal(formatRowCount(999_999), '1.0M');
  assert.equal(formatRowCount(999_999_999), '1.0B');
  assert.equal(formatRowCount(NaN), 'Not reported');
  assert.equal(formatBytesCompact(999_999), '1.0 MB');
  assert.equal(formatBytesCompact(999_999_999), '1.00 GB');
  assert.equal(formatBytesCompact(NaN), 'Size not reported');
});

test('formatRelationshipLabel names the other party from the side the page is about', () => {
  // Record: Motion Industries -> ultimate_parent -> Genuine Parts Company.
  assert.equal(formatRelationshipLabel('ultimate_parent', 'object'), 'Subsidiary');
  assert.equal(formatRelationshipLabel('ultimate_parent', 'subject'), 'Parent company');
  // Record: a person -> former_official_of -> an agency.
  assert.equal(formatRelationshipLabel('former_official_of', 'object'), 'Former official');
  assert.equal(formatRelationshipLabel('former_official_of', 'subject'), 'Former government employer');
  assert.equal(formatRelationshipLabel('ten_percent_owner_of', 'subject'), 'Company owned 10% or more');
  assert.equal(formatRelationshipLabel('ultimate_parent'), 'Parent company');
});

test('connections name the public record they come from', () => {
  // Every ultimate_parent record joins two SAM.gov registrations.
  assert.match(getRelationshipProvenance('ultimate_parent')?.reason ?? '', /SAM\.gov/);
  assert.equal(getRelationshipProvenance('judge_of')?.sourceLabel, 'Federal Judicial Center');
  assert.equal(getRelationshipProvenance('unknown_link'), null);
});

test('formatCatalogUpdatedLabel labels manifest update dates honestly as catalog update timestamps', () => {
  assert.equal(formatCatalogUpdatedLabel('Dec 19, 2026'), 'Site data refreshed Dec 19, 2026');
  assert.equal(formatCatalogUpdatedLabel('  2026-12-19  '), 'Site data refreshed 2026-12-19');
  assert.equal(formatCatalogUpdatedLabel('Live'), undefined);
  assert.equal(formatCatalogUpdatedLabel(''), undefined);
  assert.equal(formatCatalogUpdatedLabel(undefined), undefined);
});

test('formatAllFilterOptionLabel properly pluralizes every explorer filter label', () => {
  assert.equal(formatAllFilterOptionLabel('Congress'), 'All congresses');
  assert.equal(formatAllFilterOptionLabel('Agency'), 'All agencies');
  assert.equal(formatAllFilterOptionLabel('Awarding Agency'), 'All awarding agencies');
  assert.equal(formatAllFilterOptionLabel('Country'), 'All countries');
  assert.equal(formatAllFilterOptionLabel('Recommendation Status'), 'All recommendation statuses');
  assert.equal(formatAllFilterOptionLabel('Report Status'), 'All report statuses');
  assert.equal(formatAllFilterOptionLabel('Agency / Body'), 'All agencies and bodies');
  assert.equal(formatAllFilterOptionLabel('Policy Area / Stage'), 'All policy areas and stages');
  assert.equal(formatAllFilterOptionLabel('Era / Precedent'), 'All eras and precedents');
  assert.equal(formatAllFilterOptionLabel('FCC Bureau'), 'All FCC bureaus');
  assert.equal(formatAllFilterOptionLabel('SEC Form'), 'All SEC forms');
  assert.equal(formatAllFilterOptionLabel('U.S. Code Title'), 'All U.S. Code titles');
  assert.equal(formatAllFilterOptionLabel('Decade'), 'All decades');
  for (const phrase of ['What the total covers', 'Congress covered', 'Agency or body', 'Status, or open by agency']) {
    assert.equal(formatAllFilterOptionLabel(phrase), 'All records');
  }
  assert.equal(formatAllFilterOptionLabel(''), 'All categories');
  assert.equal(formatAllFilterOptionLabel(undefined), 'All categories');
});

test('a post with an appointment code comes from the list of appointees', () => {
  assert.equal(getRelationshipProvenance('appointed_to', 'Policy Advisor [SC]')?.sourceLabel, 'OPM list of appointees');
  assert.notEqual(getRelationshipProvenance('appointed_to', 'Secretary of Energy')?.sourceLabel, 'OPM list of appointees');
});
