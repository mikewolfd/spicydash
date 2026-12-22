import assert from 'node:assert/strict';
import test from 'node:test';
import { parseStructuredQuery } from '../utils/searchQuery.ts';
import {
  mapBillSearchRows,
  mapCaseSearchRows,
  mapDrugSearchRows,
  mapOiraSearchRows,
  type ExtendedSearchIndex,
} from './extendedSearchMappers.ts';
import {
  buildSearchIndex,
  candidateCongresses,
  findBillsByNumber,
  findDrugRecord,
  searchIndexByWords,
} from './extendedSearchService.ts';

const EMPTY: ExtendedSearchIndex = {
  fetchedAt: 0, bills: [], members: [], judges: [], cases: [], oiraRules: [], faraPrincipals: [], orgs527: [],
  hearings: [], drugs: [], executiveOrders: [], gaoRecs: [],
};

const billRow = (congress: number, number: string, title: string, type = 'hr') => ({
  bill_id: `${congress}-${type}-${number}`, congress, bill_type: type, bill_number: number, title, latest_action_date: '2024-01-01',
});

const caseRow = (id: string, name: string) => ({
  case_id: id, case_name: name, term: 1972, us_cite: '410 U.S. 113', maj_votes: 7, min_votes: 2,
});

test('a bill number is looked up in every Congress, including the next one', async () => {
  const requested: string[] = [];
  const result = await findBillsByNumber(
    parseStructuredQuery('H.R. 3590'),
    async (_table, _keyColumn, keys) => {
      requested.push(...keys);
      return [billRow(111, '3590', 'Patient Protection and Affordable Care Act'), billRow(119, '3590', 'SCHOOL Professionals Act')];
    },
    new Date('2026-12-22T00:00:00Z')
  );
  assert.ok(requested.includes('111-hr-3590') && requested.includes('120-hr-3590'));
  assert.deepEqual(result.matches.map((m) => m.key), ['119-hr-3590', '111-hr-3590']);
  assert.match(result.matches[1].subtitle, /111th Congress/);
});

test('Congress numbers follow the calendar', () => {
  assert.equal(candidateCongresses(new Date('2026-12-22T00:00:00Z')).at(-1), 120);
  assert.equal(candidateCongresses(new Date('2027-02-01T00:00:00Z')).at(-1), 121);
});

test('a failed bill lookup is reported, not shown as no match', async () => {
  const result = await findBillsByNumber(parseStructuredQuery('H.R. 1'), async () => {
    throw new Error('offline');
  });
  assert.equal(result.matches.length, 0);
  assert.match(result.coverageNotes[0], /could not check bills/);
});

test('totals count every match, and a partial bill table says so', () => {
  const cases = mapCaseSearchRows(Array.from({ length: 30 }, (_, i) => caseRow(`1972-${i}`, `SMITH v. STATE ${i}`)));
  const bills = mapBillSearchRows([billRow(103, '7', 'Smith Memorial Act')]);
  const result = searchIndexByWords(buildSearchIndex({ ...EMPTY, cases, bills }, [], 423_246), 'smith');
  assert.equal(result.found.size, 31);
  assert.equal(result.matches.filter((m) => m.archetype === 'court-case').length, 6);
  assert.match(result.coverageNotes.join(' '), /1 of 423,246 bills were checked/);
  // 103rd, not "103th". A term, not "OT 1972".
  assert.match(result.matches.find((m) => m.archetype === 'bill-diff')!.subtitle, /103rd Congress/);
  assert.match(result.matches.find((m) => m.archetype === 'court-case')!.subtitle, /^1972 term/);
});

test('a kind of record that failed to load is named to the reader', () => {
  const result = searchIndexByWords(buildSearchIndex(EMPTY, ['judges', 'members'], 0), 'roberts');
  assert.match(result.coverageNotes[0], /could not check federal judges and members of Congress/);
});

test('the newest rules are listed first, whatever the order of the file', () => {
  const rule = (rin: string, received: string) => ({
    rin, title: 'Endangered Species Act Regulations', agency_name: 'FWS', stage: 'Final Rule', received_date: received,
  });
  const oiraRules = mapOiraSearchRows([rule('1018-AA01', '1981-02-01'), rule('1018-BI38', '2026-12-01'), rule('1018-AB02', '1999-05-05')]);
  const result = searchIndexByWords(buildSearchIndex({ ...EMPTY, oiraRules }, [], 0), 'endangered species');
  assert.deepEqual(result.matches.map((m) => m.key), ['1018-BI38', '1018-AB02', '1018-AA01']);
});

test('a drug is found by brand; a generic shared by several brands is not one drug', () => {
  const row = (brand: string, generic: string, spending: number) => ({
    brand_name: brand, generic_name: generic, manufacturer_name: 'Overall', total_spending_usd: spending,
    benefit_year: 2024, aggregation_level: 'all_manufacturers',
  });
  const drugs = mapDrugSearchRows([row('Glumetza', 'Metformin HCl', 5), row('Fortamet', 'Metformin HCl', 9), row('Eliquis', 'Apixaban', 7)]);
  assert.equal(findDrugRecord(drugs, 'eliquis')?.spending, 7);
  assert.equal(findDrugRecord(drugs, 'Apixaban')?.brand, 'Eliquis');
  assert.equal(findDrugRecord(drugs, 'Metformin HCl'), null);
});
