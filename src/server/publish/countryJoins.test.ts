import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ALL_ARCHETYPES } from '../../data/archetypeRegistry.ts';
import { transformDefinedRecord } from '../dossiers/definedRecords/buildDefinedRecord.ts';
import { COUNTRY } from '../dossiers/definedRecords/country.ts';
import { createAidAdder } from './aidDetails.ts';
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
  assert.deepEqual(page.identifiers.map(({ value }) => value), ['Middle East and North Africa', '1 of 1 in fiscal 2025', 'Lower middle income']);
});

test('the three months between fiscal 1976 and 1977 stand apart, as the source has them', () => {
  const periods = [figure('1977', 'Obligations', 7), figure('1976tq', 'Obligations', 4_504_000), figure('1976', 'Obligations', 8_959_000), figure('1976tq', 'Disbursements', 2)];
  const row = sumCountries(periods, '2026-12-24').get('egy') ?? {};
  const spec = ALL_ARCHETYPES.find(({ id }) => id === 'country');
  assert.ok(spec);
  const page = transformDefinedRecord('country', COUNTRY, spec, { key: 'egy', row, related: { clients: { rows: [], coverage: { state: 'complete', count: 0 } } } }, 'legal');
  const years = page.tables.find(({ id }) => id === 'country-aid')?.rows ?? [];
  assert.deepEqual(years.map(({ cells }) => [cells.year, cells.promised, cells.paid]), [['1977', '$7', 'Not reported'], ['1976 transition quarter', '$4.50M', '$2'], ['1976', '$8.96M', 'Not reported']]);
  assert.match(years[1].cellSubtext?.year ?? '', /July to September 1976/);
});

const HEADER = '"Country Code","Managing Agency Name","US Category Name","US Sector Name","Implementing Partner Name","Implementing Partner Category Name","Activity Name","Activity Description","Transaction Type Name","Fiscal Year","Current Dollar Amount"';

test('aid payments add up by purpose, project, partner and agency, however the file is cut into parts', () => {
  const file = [
    HEADER,
    'EGY,Department of State,Health,"Water, ""clean"" supply",U.S. Government - Department of Justice,Government,WATER FOR ALL,"Pipes,\nand pumps",Disbursements,2025,75',
    'EGY,Department of State,Health,"Water, ""clean"" supply",Enterprise - United States Redacted,Enterprises,Information Redacted,WATER,Disbursements,2025,30',
    'EGY,Peace Corps,Program Support,Administrative Costs,FHI 360,NGO,Office,Office,Disbursements,2025,-5',
    'EGY,Peace Corps,Health,Other,FHI 360,NGO,Office,Office,Obligations,2025,900',
    'EGY,Peace Corps,Health,Other,FHI 360,NGO,Office,Office,Disbursements,2024,900',
  ].join('\r\n');
  for (const size of [7, 64, 5000]) {
    const adder = createAidAdder(2025);
    for (let from = 0; from < file.length; from += size) adder.add(Buffer.from(file.slice(from, from + size)));
    adder.end();
    const { egy } = adder.details();
    assert.equal(egy.paid, 100);
    assert.deepEqual(egy.purposes, { total: 1, rows: [['Water, "clean" supply', 'Health', 105]] });
    assert.deepEqual(egy.partners.rows, [['Department of Justice', 'U.S. government', 75], ['Names withheld by the agency', 'Company in the U.S.', 30]]);
    assert.deepEqual(egy.projects.rows[0], ['Water for All', 'Pipes, and pumps', 'Department of Justice', 'Department of State', 75]);
    assert.equal(egy.projects.rows[1][0], 'Name withheld by the agency');
    assert.deepEqual(egy.agencies.rows, [['Department of State', 105]]);
  }
});

test('a country page says what the aid was for, how it changed and which years are not complete', () => {
  const list = (...rows: (string | number)[][]) => ({ total: rows.length + 3, rows });
  const details = {
    paid: 200,
    purposes: list(['Rule of Law and Human Rights', 'Democracy', 120]),
    projects: list(['Water for All', 'Pipes', 'FHI 360', 'Department of State', 90]),
    partners: list(['FHI 360', 'Nonprofit', 90]),
    agencies: list(['Department of State', 200]),
  };
  const years = [figure('2026', 'Disbursements', 10), figure('2025', 'Disbursements', 200), figure('2025', 'Disbursements', 200, { dollar_basis: 'constant' }), figure('2024', 'Disbursements', 400)];
  const row = sumCountries(years, '2026-12-24', { egy: details }).get('egy') ?? {};
  const spec = ALL_ARCHETYPES.find(({ id }) => id === 'country');
  assert.ok(spec);
  const page = transformDefinedRecord('country', COUNTRY, spec, { key: 'egy', row, related: { clients: { rows: [], coverage: { state: 'complete', count: 0 } } } }, 'legal');
  assert.match(page.plainSummary, /in fiscal year 2025, 50% less than the year before\. The largest share, 60%, went to rule of law and human rights\./);
  assert.deepEqual(page.tables.map(({ id }) => id), ['country-aid-purposes', 'country-aid-projects', 'country-aid-partners', 'country-aid-agencies', 'country-aid']);
  assert.equal(page.tables[0].scopeNote, 'The 1 largest of 4.');
  assert.deepEqual(page.tables[0].rows[0].cells, { purpose: 'Rule of Law and Human Rights', paid: '$120', share: '60%' });
  assert.deepEqual(page.tables[4].rows.map(({ cellSubtext }) => cellSubtext?.year), ['Agencies are still reporting', undefined, undefined]);
  assert.match(page.tables[4].scopeNote ?? '', /in 2025 prices/);
  const other = sumCountries(years, '2026-12-24', { egy: { ...details, paid: 190 } }).get('egy');
  assert.equal(other?.details, undefined);
});
