import assert from 'node:assert/strict';
import test from 'node:test';
import type { LiveActivityItem } from '../../types/entities.ts';
import { formatFecMatterLabel, formatFecStatusLabel } from '../fecMatters.ts';
import {
  buildHouseActivityReportTitle,
  filterRecentActivityWindow,
  parseStrictIsoDate,
  subtractUtcDays,
} from './activityHelpers.ts';
import {
  ACTIVITY_STREAM_ORDER,
  ACTIVITY_STREAM_REGISTRY,
} from './registry.ts';
import { transformCommitteeReportActivityRows } from './streams/committeeReportsStream.ts';
import { transformExecutiveOrderActivityRows } from './streams/executiveOrdersStream.ts';
import { transformFccActivityRows } from './streams/fccStream.ts';
import { transformFecMatterActivityRows } from './streams/fecMattersStream.ts';
import { transformGaoRecommendationActivityRows } from './streams/gaoRecommendationsStream.ts';
import { transformOiraActivityRows } from './streams/oiraStream.ts';
import { transformPolicyStatementActivityRows } from './streams/policyStatementsStream.ts';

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
  assert.equal(formatFecMatterLabel('administrative_fine'), 'Administrative fine');
  assert.equal(formatFecMatterLabel('mur'), 'Enforcement matter (MUR)');
  assert.equal(
    formatFecMatterLabel('adr'),
    'Alternative dispute resolution (ADR)'
  );
  assert.equal(formatFecStatusLabel('open_under_review'), 'Open under review');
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
    'Congressional committee report (H. Rept. 118-950)'
  );
});

test('ACTIVITY_STREAM_REGISTRY covers all 11 streams in deterministic order', () => {
  assert.equal(ACTIVITY_STREAM_ORDER.length, 11);
  assert.equal(Object.keys(ACTIVITY_STREAM_REGISTRY).length, 11);
  for (const id of ACTIVITY_STREAM_ORDER) {
    assert.equal(ACTIVITY_STREAM_REGISTRY[id].id, id);
  }
});

test('pure activity stream transforms deduplicate and normalize fields accurately', () => {
  const cap = '2026-12-18';

  const oira = transformOiraActivityRows(
    [
      {
        rin: '2060-AV01',
        agency_code: 'epa',
        agency_name: 'Environmental Protection Agency',
        title: 'Clean Air Standard',
        stage: 'Final Rule',
        review_status: 'Concluded',
        received_date: '2026-11-10',
        economically_significant: true,
      },
      {
        rin: '2060-AV01',
        agency_code: 'epa',
        agency_name: 'Environmental Protection Agency',
        title: 'Duplicate RIN older',
        stage: 'Proposed Rule',
        review_status: 'Concluded',
        received_date: '2026-10-01',
        economically_significant: false,
      },
    ],
    cap
  );
  assert.equal(oira.length, 1);
  assert.equal(oira[0].id, 'oira-2060-AV01');
  assert.equal(oira[0].outcome, 'Major rule');
  assert.equal(oira[0].tone, 'caution');
  assert.equal(oira[0].targetKey, 'EPA');

  const fcc = transformFccActivityRows(
    [
      {
        id_submission: '101',
        proceedings: [{ name: '23-108', description: 'Safeguarding Open Internet' }],
        filers: [{ name: 'Wireless Bureau' }],
        bureaus: [{ name: 'Wireless Bureau' }],
        date_received: '2026-11-05',
        submission_type: 'Comment',
      },
    ],
    cap
  );
  assert.equal(fcc.length, 1);
  assert.equal(fcc[0].title, 'Safeguarding Open Internet');
  assert.equal(fcc[0].outcome, 'Docket 23-108');

  const eo = transformExecutiveOrderActivityRows(
    [
      {
        executive_order_number: '14200',
        document_number: '2026-01234',
        signing_date: '2026-11-01',
        title: 'Modernizing Federal Data Systems',
        president_name: 'President Example',
      },
    ],
    cap
  );
  assert.equal(eo.length, 1);
  assert.equal(eo[0].id, 'eo-2026-01234');
  assert.equal(eo[0].targetArchetype, 'executive-order');

  const sap = transformPolicyStatementActivityRows(
    [
      {
        statement_id: 'sap-1',
        administration: 'biden',
        congress: '118',
        document_title: 'H.R. 1234 — Energy Modernization Act (June 4, 2026)',
        date_issued: '2026-06-04',
        archived_pdf_url: 'https://www.whitehouse.gov/sap.pdf',
      },
    ],
    cap
  );
  assert.equal(sap.length, 1);
  assert.equal(sap[0].title, 'H.R. 1234 — Energy Modernization Act');
  assert.equal(sap[0].externalLabel, 'Source PDF');

  const fec = transformFecMatterActivityRows(
    [
      {
        matter_id: 'mur-9999',
        native_matter_id: '9999',
        matter_type: 'mur',
        title: 'Example PAC',
        status: 'closed',
        final_determination_amount: 50000,
        report_year: '2026-09-12',
        source_url: 'https://www.fec.gov/data/legal/matter-under-review/9999/',
      },
    ],
    cap
  );
  assert.equal(fec.length, 1);
  assert.equal(fec[0].tone, 'negative');
  assert.match(fec[0].outcome, /penalty$/);

  const gao = transformGaoRecommendationActivityRows(
    [
      {
        publication_number: 'GAO-26-100100',
        publication_title: 'Federal Cybersecurity Oversight',
        publication_date: '2026-10-15',
        agency: 'Department of Homeland Security',
        status: 'Open',
      },
    ],
    cap
  );
  assert.equal(gao.length, 1);
  assert.equal(gao[0].tone, 'caution');
  assert.equal(gao[0].externalLabel, 'GAO.gov');

  const reports = transformCommitteeReportActivityRows(
    [
      {
        package_id: 'CRPT-119hrpt12',
        covered_congress: '118',
        date_issued: '2026-08-20',
        committee: 'Committee on Energy and Commerce',
        title: 'Activities of the Committee on Energy and Commerce',
        distinct_bills: 42,
      },
    ],
    cap
  );
  assert.equal(reports.length, 1);
  assert.equal(reports[0].id, 'committee-report-CRPT-119hrpt12');
});
