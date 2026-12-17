import { formatFecMatterLabel, formatFecStatusLabel } from './fecMatters.ts';
import assert from 'node:assert/strict';
import test from 'node:test';
import type { LiveActivityItem } from '../types/civic.ts';
import {
  buildHouseActivityReportTitle,
  filterRecentActivityWindow,
  parseStrictIsoDate,
  subtractUtcDays,
} from './liveActivityService.ts';

function makeItem(id: string, date: string): LiveActivityItem {
  return {
    id,
    date,
    branch: 'executive',
    stream: 'rulemaking',
    title: `Record ${id}`,
    entityName: 'EPA',
    entitySubtitle: 'Federal Agency',
    outcome: 'Published',
    tone: 'neutral',
    plainDetail: 'Summary',
    stafferCitation: id,
    ddkTable: 'test_table',
    targetInsightId: 'insight-rulemaking',
  };
}

test('parseStrictIsoDate accepts real calendar ISO dates and rejects year-only, invalid, and future dates', () => {
  const today = '2026-12-17';
  assert.equal(parseStrictIsoDate('2026-12-16', today), '2026-12-16');
  assert.equal(parseStrictIsoDate('2026-12-16T14:22:00Z', today), '2026-12-16');
  assert.equal(parseStrictIsoDate('2024', today), '');
  assert.equal(parseStrictIsoDate('2026-02-30', today), '');
  assert.equal(parseStrictIsoDate('2099-01-01', today), '');
  assert.equal(parseStrictIsoDate('not-a-date', today), '');
  assert.equal(subtractUtcDays('2026-12-16', 365), '2025-12-16');
});

test('filterRecentActivityWindow excludes historical 1942/1981/2013 rows and year-only FEC entries', () => {
  const items: LiveActivityItem[] = [
    makeItem('recent-1', '2026-12-16'),
    makeItem('recent-2', '2026-06-01'),
    makeItem('boundary-in', '2025-12-16'),
    makeItem('fara-1942', '1942-07-01'),
    makeItem('oira-1981', '1981-04-15'),
    makeItem('court-2013', '2013-09-20'),
    makeItem('fec-year-only', '2024'),
  ];

  const result = filterRecentActivityWindow(items, 365, '2026-12-17');

  assert.equal(result.windowEnd, '2026-12-16');
  assert.equal(result.windowStart, '2025-12-16');
  assert.equal(result.windowDays, 365);
  assert.equal(result.excludedOlderCount, 4);
  assert.deepEqual(
    result.items.map((i) => i.id),
    ['recent-1', 'recent-2', 'boundary-in']
  );
});

test('formatFecMatterLabel and formatFecStatusLabel humanize machine enum strings', () => {
  assert.equal(formatFecMatterLabel('administrative_fine'), 'Administrative Fine');
  assert.equal(formatFecMatterLabel('mur'), 'Enforcement Matter (MUR)');
  assert.equal(
    formatFecMatterLabel('adr'),
    'Alternative Dispute Resolution (ADR)'
  );
  assert.equal(formatFecStatusLabel('open_under_review'), 'Open Under Review');
  assert.equal(formatFecStatusLabel('Closed'), 'Closed');
});

test('buildHouseActivityReportTitle preserves real cleaned report title instead of synthesizing generic heading', () => {
  assert.equal(
    buildHouseActivityReportTitle(
      'Activities of the Committee on Energy and Commerce during the 118th Congress',
      'H. Rept. 118-950'
    ),
    'Activities of the Committee on Energy and Commerce during the 118th Congress (H. Rept. 118-950)'
  );
  assert.equal(
    buildHouseActivityReportTitle(
      'Oversight Report (H. Rept. 118-950)',
      'H. Rept. 118-950'
    ),
    'Oversight Report (H. Rept. 118-950)'
  );
  assert.equal(
    buildHouseActivityReportTitle('', 'H. Rept. 118-950'),
    'Congressional Committee Report (H. Rept. 118-950)'
  );
});
