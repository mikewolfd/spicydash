import assert from 'node:assert/strict';
import test from 'node:test';
import { createLobbyingTally, describeCompanyLobbying, matchCompanies } from './companyLobbying.ts';
import { normalizeLegalName } from './legalNames.ts';

const report = (client: string, year: number, more: Record<string, unknown> = {}) => ({
  client_name: client,
  registrant_name: client,
  filing_year: BigInt(year),
  income: null,
  expenses: null,
  selection_status: 'selected',
  ...more,
});

test('one legal name written in different ways is the same name', () => {
  assert.equal(normalizeLegalName('ELI LILLY & Co'), normalizeLegalName('Eli Lilly and Company'));
  assert.equal(normalizeLegalName('UNITED STATES STEEL CORP /DE/'), normalizeLegalName('United States Steel Corporation'));
  assert.equal(normalizeLegalName('Example, L.L.C.'), normalizeLegalName('EXAMPLE LLC'));
  assert.notEqual(normalizeLegalName('Premier Holdings'), normalizeLegalName('Premier Inc.'));
});

test('company spending and firm income stay apart, and replaced reports are not counted', () => {
  const tally = createLobbyingTally();
  tally.add([
    report('COMCAST CORPORATION', 2026, { expenses: 3_000_000 }),
    report('Comcast Corp.', 2026, { registrant_name: 'Example Firm', income: 50_000 }),
    report('Comcast Corp.', 2026, { registrant_name: 'Example Firm', income: 90_000, selection_status: 'superseded' }),
    report('COMCAST CORPORATION', 2025, { registrant_name: 'Example Firm' }),
  ]);
  const found = matchCompanies(['COMCAST CORP'], tally.clients).get('comcast corporation');
  assert.deepEqual(found?.years, [
    { year: 2026, reports: 2, expenses: 3_000_000, firmIncome: 50_000, firms: 1 },
    { year: 2025, reports: 1, expenses: null, firmIncome: null, firms: 1 },
  ]);
  const { tables, stats } = describeCompanyLobbying(found, '2026-12-23');
  assert.equal(stats[0].value, '3');
  assert.equal(tables[0].rows[1].cells.expenses, 'Not reported');
});

test('a name that only starts the same way is listed, never counted', () => {
  const tally = createLobbyingTally();
  tally.add([report('AMAZON.COM SERVICES LLC', 2026, { expenses: 4_000_000 }), report('Amazonia Trust', 2026)]);
  const found = matchCompanies(['AMAZON COM INC'], tally.clients).get('amazon com incorporated');
  assert.deepEqual(found?.years, []);
  assert.deepEqual(found?.similar.map((s) => s.name), ['AMAZON.COM SERVICES LLC']);
  const { tables, stats } = describeCompanyLobbying(found, '2026-12-23');
  assert.equal(stats[0].value, 'None found');
  assert.equal(tables.length, 1);
});

test('a company without any match still says that no report was found', () => {
  assert.equal(matchCompanies(['Nobody Inc'], new Map()).size, 0);
  assert.equal(describeCompanyLobbying(undefined, '2026-12-23').stats[0].value, 'None found');
});
