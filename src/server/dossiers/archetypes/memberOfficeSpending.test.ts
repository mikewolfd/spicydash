import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { createOfficeOwnerLookup, sumOfficeSpending } from './memberOfficeSpending.ts';

const member = (bioguide_id: string, name_first: string, name_last: string, name_official_full = `${name_first} ${name_last}`, name_nickname = '') => ({ bioguide_id, name_first, name_last, name_official_full, name_nickname });
const term = (bioguide_id: string, from: string, to: string, term_type = 'rep') => ({ bioguide_id, term_type, term_start: from, term_end: to });

describe('what a House office spent', () => {
  it('finds the member an office is named after, or nobody', () => {
    const ownerOf = createOfficeOwnerLookup(
      [
        member('B1', 'Donald', 'Beyer', 'Donald S. Beyer Jr.'),
        member('C1', 'Eric', 'Crawford', 'Eric A. "Rick" Crawford'),
        member('T1', 'Glenn', 'Thompson'),
        member('T2', 'Mike', 'Thompson'),
        member('T3', 'Bennie', 'Thompson', 'Bennie G. Thompson'),
        member('W1', 'Debbie', 'Wasserman Schultz'),
        member('S1', 'Tim', 'Scott'),
      ],
      [...['B1', 'C1', 'T1', 'T2', 'T3', 'W1'].map((id) => term(id, '2025-01-03', '2027-01-03')), term('S1', '2025-01-03', '2031-01-03', 'sen')]
    );
    const cases: [string, string | undefined][] = [
      ['2026 HON. DONALD S. BEYER  JR.', 'B1'],
      ['2026 HON. ERIC A. "RICK" CRAWFORD', 'C1'],
      ['2026 HON. MIKE THOMPSON', 'T2'],
      ['2026 HON. BENNIE G. THOMPSON', 'T3'],
      ['2026 HON. DEBBIE WASSERMAN SCHULTZ', 'W1'],
      ['2019 HON. MIKE THOMPSON', undefined],
      ['2026 HON. TIM SCOTT', undefined],
      ['2026 HON. 18TH DISTRICT OF TEXAS', undefined],
      ['2026 COMMITTEE ON BUDGET', undefined],
    ];
    for (const [office, owner] of cases) assert.equal(ownerOf(office), owner, office);
  });

  it('adds up the quarters of each year, newest first', () => {
    const row = (year: number, through: string, category: string, amount: number) => ({ year, through, category, amount });
    const sums = sumOfficeSpending([row(2025, '2025-03-31', 'staff', 100), row(2025, '2025-12-31', 'staff', 50), row(2025, '2025-12-31', 'travel', -5), row(2026, '2026-03-31', 'mail', 7)]);
    assert.deepEqual(sums.map(({ year, total, staff, through }) => [year, total, staff, through]), [[2026, 7, 0, '2026-03-31'], [2025, 145, 150, '2025-12-31']]);
  });
});
