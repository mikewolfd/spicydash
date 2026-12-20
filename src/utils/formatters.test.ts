import assert from 'node:assert/strict';
import test from 'node:test';
import {
  formatAllFilterOptionLabel,
  formatCatalogUpdatedLabel,
} from './formatters';

test('formatCatalogUpdatedLabel labels manifest update dates honestly as catalog update timestamps', () => {
  assert.equal(formatCatalogUpdatedLabel('Dec 19, 2026'), 'Catalog updated Dec 19, 2026');
  assert.equal(formatCatalogUpdatedLabel('  2026-12-19  '), 'Catalog updated 2026-12-19');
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
  assert.equal(formatAllFilterOptionLabel(''), 'All categories');
  assert.equal(formatAllFilterOptionLabel(undefined), 'All categories');
});
