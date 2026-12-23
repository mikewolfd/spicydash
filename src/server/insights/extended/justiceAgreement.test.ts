import assert from 'node:assert/strict';
import { test } from 'node:test';
import { justiceAgreementTable, rankJusticePairs } from './justiceAgreement.ts';

const JUSTICES = ['JGRoberts', 'CThomas', 'SAAlito', 'SSotomayor', 'EKagan'];
/** Thomas and Alito always dissent together; the last case is unanimous. */
const cases = Array.from({ length: 13 }, (_, i) => ({ case_id: `2025-${i}`, term: 2025 }));
const votes = cases.flatMap(({ case_id }, i) =>
  JUSTICES.map((justice_name) => ({
    case_id,
    justice_name,
    majority: i < 12 && /Thomas|Alito/.test(justice_name) ? 1 : 2,
  }))
);

test('justice pairs are ranked on split decisions of the newest term only', () => {
  const old = { case_id: '1990-1', term: 1990 };
  const out = rankJusticePairs([...cases, old], [...votes, { case_id: '1990-1', justice_name: 'WHRehnquist', majority: 1 }]);
  assert.equal(out.term, 2025);
  assert.equal(out.splitCases, 12);
  assert.equal(out.pairs.length, 10);
  const pair = out.pairs.find((p) => p.names.join() === 'Alito,Thomas');
  assert.deepEqual([pair?.together, pair?.shared], [12, 12]);
  assert.equal(out.pairs.at(-1)?.together, 0);
});

test('a term with too few split decisions shows no ranking', () => {
  assert.deepEqual(justiceAgreementTable(cases.slice(0, 3), votes), []);
  assert.match(justiceAgreementTable(cases, votes)[0].subtitle, /same side in 100% of cases/);
});
