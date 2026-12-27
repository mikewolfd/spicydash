import assert from 'node:assert/strict';
import test from 'node:test';
import { collectNewestYears, keepNewestReports, newestFullYear, transformSecYearExplorerRows } from './corporateDistressExplorer.ts';

test('a rare form keeps its newest reports beside thousands of event reports', () => {
  const events = Array.from({ length: 50 }, (_, i) => ({ form: '8-K', filing_date: `2026-12-${10 + (i % 20)}` }));
  const yearly = ['2024-02-01', '2025-02-01', '2026-02-01'].map((filing_date) => ({ form: '10-K', filing_date }));
  const kept = keepNewestReports([...yearly, ...events], { overall: 10, perForm: 2 });
  assert.deepEqual(kept.filter((r) => r.form === '10-K').map((r) => r.filing_date), ['2026-02-01', '2025-02-01']);
  assert.equal(kept.length, 12);
});

test('a report for a few months does not take the place of the last full year', () => {
  const fact = (concept: string, period_start: string | null, period_end: string, value: number, form = '10-K') => ({
    cik: '1', concept, unit: 'USD', value_text: String(value), period_start, period_end, form, filed_date: '2026-01-01', filing_url: '',
  });
  const facts = [
    fact('Revenues', '2023-01-01', '2023-12-31', 70),
    fact('Assets', null, '2024-12-31', 500),
    fact('Revenues', '2024-01-01', '2024-12-31', 90),
    fact('Assets', null, '2025-03-31', 510, '10-KT'),
    fact('Revenues', '2025-01-01', '2025-03-31', 20, '10-KT'),
  ];
  for (const order of [facts, [...facts].reverse()]) {
    const companies = new Map();
    for (const one of order) collectNewestYears(companies, [one]);
    assert.equal(newestFullYear(companies.get('0000000001')).end, '2024-12-31');
    const [row] = transformSecYearExplorerRows(companies, { orgIdByExternalId: new Map(), orgMetaById: new Map() });
    assert.deepEqual([row.cells.end, row.cells.revenue, row.cells.assets], ['2024-12-31', '$90', '$500']);
  }
});
