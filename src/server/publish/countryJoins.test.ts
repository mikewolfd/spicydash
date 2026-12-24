import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ALL_ARCHETYPES } from '../../data/archetypeRegistry.ts';
import { transformDefinedRecord } from '../dossiers/definedRecords/buildDefinedRecord.ts';
import { COUNTRY } from '../dossiers/definedRecords/country.ts';
import { lastFullFiscalYear, sumCountries } from './countryJoins.ts';

const figure = (year: string, measure: string, amount: number, over: object = {}) => ({
  recipient_code: 'EGY', recipient_scope: 'country_or_area', region_name: 'Middle East and North Africa', income_group_name: 'Lower Middle Income Country',
  fiscal_period: year, measure, dollar_basis: 'current', amount, ...over,
});

test('the headline year is the last fiscal year that agencies had a year to report', () => {
  assert.deepEqual(['2026-12-24', '2026-09-30', '2027-10-01'].map(lastFullFiscalYear), [2025, 2024, 2026]);
});

test('a country page shows promised and paid aid by year, and who lobbies', () => {
  const countries = sumCountries(
    [
      figure('2025', 'Disbursements', 230_000_000),
      figure('2025', 'Disbursements', 240_000_000, { dollar_basis: 'constant' }),
      figure('2026', 'Obligations', -634_867),
      figure('2026', "President's Budget Requests", 5),
      figure('2025', 'Disbursements', 9, { recipient_code: 'WLD', recipient_scope: 'global' }),
    ],
    '2026-12-24'
  );
  assert.deepEqual([...countries.keys()], ['egy']);
  const spec = ALL_ARCHETYPES.find(({ id }) => id === 'country');
  assert.ok(spec);
  const client = { principal_name: 'EMBASSY OF EGYPT', registration_number: '123', registration_date: '2020-01-01', active: true };
  const page = transformDefinedRecord('country', COUNTRY, spec, { key: 'egy', row: countries.get('egy') ?? {}, related: { clients: { rows: [client], coverage: { state: 'complete', count: 1 } } } }, 'legal');
  assert.equal(page.title, 'Egypt');
  assert.match(page.plainSummary, /\$230M in aid for Egypt in fiscal year 2025\. 1 client from there now has someone/);
  assert.deepEqual(page.tables[0].rows.map(({ cells }) => [cells.year, cells.paid, cells.promised]), [['2026', 'Not reported', '-$635K'], ['2025', '$230M', 'Not reported']]);
  assert.deepEqual(page.identifiers.map(({ value }) => value), ['Middle East and North Africa', 'Lower middle income']);
});
