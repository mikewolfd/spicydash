import assert from 'node:assert/strict';
import test from 'node:test';
import { createLobbyingTally, describeCompanyLobbying, matchCompanies, planCompanyMatch } from './companyLobbying.ts';
import { normalizeLegalName } from './legalNames.ts';

const report = (client: string, year: number, more: Record<string, unknown> = {}) => ({
  client_name: client,
  client_id: client,
  registrant_name: client,
  registrant_id: client,
  filing_type: 'Q1',
  filing_year: BigInt(year),
  filing_period: 'first_quarter',
  dt_posted: '2026-04-20T10:00:00Z',
  income: null,
  expenses: null,
  ...more,
});

function match(companies: string[], rows: Record<string, unknown>[]) {
  const plan = planCompanyMatch(companies);
  const tally = createLobbyingTally(plan.concerns);
  tally.add(rows);
  return matchCompanies(plan, tally.finish());
}

test('one legal name written in different ways is the same name', () => {
  assert.equal(normalizeLegalName('ELI LILLY & Co'), normalizeLegalName('Eli Lilly and Company'));
  assert.equal(normalizeLegalName('U.S. Steel Corp /DE/'), normalizeLegalName('United States Steel Corporation'));
  assert.equal(normalizeLegalName('Example, L.L.C.'), normalizeLegalName('EXAMPLE LLC'));
  assert.notEqual(normalizeLegalName('Premier Holdings'), normalizeLegalName('Premier Inc.'));
});

test('company spending and firm income stay apart, and a corrected report counts once', () => {
  const firm = { registrant_name: 'Example Firm', registrant_id: 'firm' };
  const found = match(['COMCAST CORP'], [
    report('COMCAST CORPORATION', 2026, { expenses: 3_000_000 }),
    report('Comcast', 2026, { ...firm, filing_type: '1A', income: 50_000, dt_posted: '2026-05-01T10:00:00Z' }),
    report('Comcast', 2026, { ...firm, income: 90_000 }),
    report('Comcast', 2026, { ...firm, filing_type: 'RR', filing_period: 'second_quarter' }),
    report('COMCAST CORPORATION', 2025, firm),
  ]).get('comcast corporation');
  assert.deepEqual(found?.years, [
    { year: 2026, reports: 2, expenses: 3_000_000, firmIncome: 50_000, firms: 1 },
    { year: 2025, reports: 1, expenses: null, firmIncome: null, firms: 1 },
  ]);
  const { tables, stats } = describeCompanyLobbying(found, '2026-12-23');
  assert.equal(stats[0].value, '3');
  assert.equal(tables[0].rows[1].cells.expenses, 'Not reported');
});

test('the figure is what the company spent in its last full year, not the year in progress', () => {
  const found = match(['Example Inc'], [
    report('EXAMPLE INC', 2026, { expenses: 1_000_000 }),
    report('EXAMPLE INC', 2025, { expenses: 5_000_000 }),
  ]).get('example incorporated');
  const [stat] = describeCompanyLobbying(found, '2026-12-23').stats;
  assert.deepEqual([stat.label, stat.value, stat.periodLabel], ['Spent on lobbying', '$5M', '2025']);
  assert.equal(stat.scopeNote, 'In 2025. 2 lobbying reports in all. Filed under this name for 2025 to 2026.');
  assert.equal(describeCompanyLobbying(found, 'Dec 23, 2026').stats[0].periodLabel, '2025');
  assert.equal(describeCompanyLobbying(found, '').stats[0].label, 'Lobbying reports');
  // Reports for the last quarter are due in January.
  assert.equal(describeCompanyLobbying(found, '2027-01-10').stats[0].periodLabel, '2025');
  assert.equal(describeCompanyLobbying(found, '2027-02-01').stats[0].periodLabel, '2026');
  assert.equal(describeCompanyLobbying(found, '2031-02-01').stats[0].label, 'Lobbying reports');
});

test('a short name that two companies share is not counted for either', () => {
  const found = match(['Premier Inc', 'Premier LLC'], [report('Premier', 2026)]);
  assert.deepEqual([...found.values()].map(({ years }) => years), [[], []]);
});

test('a name that only starts the same way is listed, never counted', () => {
  const rows = ['AMAZON.COM SERVICES LLC', 'Amazon Web Services', 'Amazonia Trust', 'Ariau Amazon Towers'];
  const found = match(['AMAZON COM INC'], rows.map((name) => report(name, 2026))).get('amazon com incorporated');
  assert.deepEqual(found?.years, []);
  assert.deepEqual(found?.similar.map((other) => other.name), ['AMAZON.COM SERVICES LLC', 'Amazon Web Services']);
  const { tables, stats } = describeCompanyLobbying(found, '2026-12-23');
  assert.equal(stats[0].value, 'None found');
  assert.equal(tables.length, 1);
});

test('a company without any match still says that no report was found', () => {
  assert.equal(match(['Nobody Inc'], [report('Somebody', 2026)]).size, 0);
  assert.equal(describeCompanyLobbying(undefined, '2026-12-23').stats[0].value, 'None found');
});
