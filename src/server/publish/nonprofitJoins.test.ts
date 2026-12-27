import assert from 'node:assert/strict';
import { test } from 'node:test';
import { headlineOf, isRealEin, joinGrantPairs, largestOf, newestReturns } from './nonprofitJoins.ts';

const filed = (id: string, end: string, revenue: number) => ({ ein: '131788491', filing_id: id, organization_name: 'A SOCIETY', tax_period_end: end, revenue_usd: revenue, expenses_usd: 1, grants_paid_usd: 0 });

test('an amended return takes the place of the one it corrects', () => {
  const returns = newestReturns([filed('202100000000000001', '2020-12-31', 5), filed('202200000000000001', '2020-12-31', 7), filed('202200000000000009', '2021-12-31', 9)]);
  assert.deepEqual(returns.get('131788491')?.map(({ end, revenue }) => [end, revenue]), [['2021-12-31', 9], ['2020-12-31', 7]]);
});

test('the day a return came in counts, and not the digit before it', () => {
  const [march, november] = [filed('202230759349300001', '2021-12-31', 0), filed('202203199349300001', '2021-12-31', 26)];
  for (const rows of [[march, november], [november, march]]) assert.equal(newestReturns(rows).get('131788491')?.[0].revenue, 26);
});

test('a return marked as amended outranks one that is not', () => {
  const amended = { ...filed('202203199349300001', '2021-12-31', 26), amended_raw: 'X' };
  const original = { ...filed('202300159349300001', '2021-12-31', 0), amended_raw: null };
  for (const rows of [[amended, original], [original, amended]]) assert.equal(newestReturns(rows).get('131788491')?.[0].revenue, 26);
});

test('grants are added up over the years, and only from returns that count', () => {
  const returns = newestReturns([filed('202100000000000001', '2020-12-31', 5), filed('202200000000000009', '2021-12-31', 9)]);
  const grant = (id: string, taker: string, name: string, cash: number) => ({ ein: '131788491', filing_id: id, recipient_ein: taker, recipient_name: name, cash_usd: cash });
  const pairs = new Map();
  joinGrantPairs(pairs, returns, new Set(['131788491']), [
    grant('202100000000000001', '530196617', 'Older name', 10),
    grant('202200000000000009', '530196617', 'Newer name', 5),
    grant('202000000000000001', '530196617', 'Replaced return', 100),
    grant('202200000000000009', '000000000', 'No number', 40),
  ]);
  const own = largestOf([...pairs.values()].sort((a, b) => b.total - a.total), 'giver', new Set(['131788491'])).get('131788491');
  assert.equal(own?.count, 2);
  assert.deepEqual(own?.pairs.map(({ taker, total, last }) => [taker, total, last]), [['', 40, '2021-12-31'], ['530196617', 15, '2021-12-31']]);
});

test('numbers of one repeated digit are not tax numbers', () => {
  assert.deepEqual(['000000000', '999999999', '131788491', '13'].map(isRealEin), [false, false, true, false]);
});

test('a return for a few months does not stand for a year', () => {
  const full = { ...filed('202500000000000001', '2024-12-31', 700), tax_period_begin: '2024-01-01' };
  const short = { ...filed('202600000000000001', '2025-03-31', 100), tax_period_begin: '2025-01-01' };
  const own = newestReturns([full, short]).get('131788491') ?? [];
  assert.deepEqual(own.map(({ months }) => months), [3, 12]);
  assert.equal(headlineOf(own).revenue, 700);
});
