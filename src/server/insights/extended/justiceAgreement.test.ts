import assert from 'node:assert/strict';
import { test } from 'node:test';
import { classifySixThree, courtCoalitions, justiceAgreementTable, rankJusticePairs } from './justiceAgreement.ts';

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

test('a 6–3 count alone cannot establish a bloc, and each justice must cast one known vote in that case', () => {
  const names = ['JGRoberts', 'CThomas', 'NMGorsuch', 'SAAlito', 'ACBarrett', 'BMKavanaugh', 'SSotomayor', 'KBJackson', 'EKagan'];
  const bloc = names.map((justice_name, i) => ({ justice_name, majority: i < 6 ? 2 : 1 }));
  const cross = bloc.map((row, i) => ({ ...row, majority: i === 1 ? 1 : i === 8 ? 2 : row.majority }));
  assert.equal(classifySixThree(bloc), 'bloc');
  assert.equal(classifySixThree(cross), 'cross');
  assert.equal(classifySixThree(bloc.slice(1)), 'unknown');
  assert.equal(classifySixThree([...bloc, bloc[0]]), 'unknown');
  assert.equal(classifySixThree([...bloc.slice(1), { justice_name: 'New', majority: 2 }]), 'unknown');
  const split = { chief: 'Roberts', maj_votes: 6, min_votes: 3, term: 2020 };
  const result = courtCoalitions([
    { ...split, case_id: 'old', term: 2019 },
    { ...split, case_id: 'one', law_type: 2, issue_area: 1, case_name: 'ALPHA v. BETA',
      date_decision: new Date('2021-06-01'), us_cite: '100 U.S. 200', docket: '20-100' },
    { ...split, case_id: 'two', law_type: 6 },
    { ...split, case_id: 'no-votes' },
    { ...split, case_id: 'close', maj_votes: 5, min_votes: 4 },
  ], [...bloc.map((row) => ({ ...row, case_id: 'one' })), ...cross.map((row) => ({ ...row, case_id: 'two' }))]);
  assert.deepEqual(result.earlier, { decisions: 1, sixThree: 1 });
  assert.deepEqual(result.recent, { decisions: 4, sixThree: 3 });
  assert.deepEqual(result.cases.map((c) => [c.coalition, c.law]), [
    ['bloc', 'Constitutional'], ['cross', 'Statutory'], ['unknown', 'Other'],
  ]);
  assert.deepEqual(result.cases[0], {
    coalition: 'bloc', law: 'Constitutional', issue: 'Criminal procedure', caseId: 'one',
    caseName: 'Alpha v. Beta', term: 2020, dateDecision: '2021-06-01', usCite: '100 U.S. 200', docket: '20-100',
    majorityJustices: ['Roberts', 'Thomas', 'Gorsuch', 'Alito', 'Barrett', 'Kavanaugh'],
    dissentJustices: ['Sotomayor', 'Jackson', 'Kagan'],
  });
  assert.deepEqual(result.cases[1].dissentJustices, ['Thomas', 'Sotomayor', 'Jackson']);
  assert.deepEqual(result.cases[2].majorityJustices, []);
  assert.deepEqual(result.cases[2].dissentJustices, []);
});
