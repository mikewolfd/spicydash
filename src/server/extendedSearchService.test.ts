import assert from 'node:assert/strict';
import test from 'node:test';
import { parseStructuredQuery } from '../utils/searchQuery.ts';
import { rankSearchMatches } from '../utils/searchRanking.ts';
import {
  mapBillSearchRows,
  mapCaseSearchRows,
  mapOiraSearchRows,
  type ExtendedSearchIndex,
} from './extendedSearchMappers.ts';
import {
  buildSearchIndex,
  candidateCongresses,
  findBillsByNumber,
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


const engineBill = (billId: string, title: string) => {
  const [congress, , number] = billId.split('-');
  return { billId, congress, code: `H.R. ${number}`, title };
};

test('bills from the search engine are listed first, and our own record is kept where we have one', () => {
  const bills = mapBillSearchRows([
    { ...billRow(119, '7', 'Clean Water Now Act'), policy_area: 'Environmental Protection' },
    billRow(119, '8', 'Clean Waterways Act'),
  ]);
  const result = searchIndexByWords(buildSearchIndex({ ...EMPTY, bills }, [], 423_246), 'clean water', [
    engineBill('95-hr-3199', 'Clean Water Act'),
    engineBill('119-hr-7', 'Clean Water Now Act'),
    engineBill('96-hr-12', 'A bill on cleaning the waters'),
  ]);
  assert.deepEqual(result.matches.map((m) => m.key), ['119-hr-7', '95-hr-3199', '96-hr-12', '119-hr-8']);
  assert.match(result.matches[0].subtitle, /Environmental Protection/);
  assert.equal(result.matches[1].title, 'H.R. 3199: Clean Water Act');
  assert.equal(result.matches[1].subtitle, '95th Congress');
  assert.equal(result.found.size, 4);
  assert.deepEqual(result.coverageNotes, []);
});

test('a bill found by another form of a word says so', () => {
  const { matches } = searchIndexByWords(buildSearchIndex(EMPTY, [], 423_246), 'treating opioids', [
    engineBill('115-hr-6', 'Opioid Treatment Act'),
    engineBill('115-hr-9', 'Treating Opioids Act'),
  ]);
  assert.deepEqual(matches.map((m) => m.matchReason), [undefined, 'Title has a form of each word']);
});

test('the note on partly searched bills returns when the engine did not answer', () => {
  const bills = mapBillSearchRows([billRow(119, '7', 'Clean Water Now Act')]);
  const index = buildSearchIndex({ ...EMPTY, bills }, ['bills'], 423_246);
  assert.equal(searchIndexByWords(index, 'clean water', null).coverageNotes.length, 2);
  assert.deepEqual(searchIndexByWords(index, 'clean water', []).coverageNotes, []);
});

test('the closest bill titles come first, and the newest of those', () => {
  const { matches, more } = searchIndexByWords(buildSearchIndex(EMPTY, [], 423_246), 'affordable care act', [
    engineBill('105-hr-978', 'Affordable Child Care Act'),
    engineBill('111-hr-3590', 'Patient Protection and Affordable Care Act'),
    engineBill('115-hr-1', 'Affordable Care Act Repeal'),
    engineBill('113-hr-2', 'The Affordable Care Act'),
    engineBill('118-hr-4', 'Protecting the Affordable Care Act'),
    engineBill('109-hr-16', 'Affordable Health Care Act'),
  ]);
  assert.deepEqual(
    [...matches, ...more].map((m) => m.key),
    ['113-hr-2', '115-hr-1', '118-hr-4', '111-hr-3590', '109-hr-16', '105-hr-978']
  );
});

test('the final ranking keeps the order of bills that score the same', () => {
  const { matches } = searchIndexByWords(buildSearchIndex(EMPTY, [], 423_246), 'opioid treatment', [
    engineBill('117-hr-4051', 'Opioid Treatment Providers Act'),
    engineBill('117-s-9', 'Better Opioid Treatment Act'),
    engineBill('119-hr-5381', 'Opioid Treatment Providers Act'),
    engineBill('118-hr-4788', 'Opioid Treatment Providers Act'),
  ]);
  assert.deepEqual(
    rankSearchMatches('opioid treatment', matches).map((m) => m.key),
    ['119-hr-5381', '118-hr-4788', '117-hr-4051', '117-s-9']
  );
});
