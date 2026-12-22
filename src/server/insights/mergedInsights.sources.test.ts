import assert from 'node:assert/strict';
import test from 'node:test';
import { DASHBOARD_DIRECTORY_BY_ID } from '../../data/dashboardDirectory.ts';
import type { InsightDashboard } from '../../types/entities.ts';
import { extractSourceTableFromNote } from '../../utils/homepageFormatting.ts';
import { buildCanonicalDashboardFromParts } from './mergedInsights.ts';

test('V1 extractSourceTableFromNote and mergedInsights preserve per-stat source tables and dedupe', () => {
  assert.equal(
    extractSourceTableFromNote('Total rows in senate_disclosure_transactions'),
    'senate_disclosure_transactions'
  );
  assert.equal(
    extractSourceTableFromNote('Total rows in house_disclosure_filings'),
    'house_disclosure_filings'
  );
  assert.equal(
    extractSourceTableFromNote('Total rows from court_financial_disclosures'),
    'court_financial_disclosures'
  );

  const basePart = (id: string, stats: InsightDashboard['stats'], tableName: string): InsightDashboard => {
    const seed = DASHBOARD_DIRECTORY_BY_ID.get(id);
    assert.ok(seed, `Missing seed for ${id}`);
    return {
      ...seed,
      dataSource: 'live',
      stats,
      ddkTables: [{ tableName, plainRole: tableName, whereSql: '1=1' }],
      tables: [],
    };
  };

  const mergedDisclosures = buildCanonicalDashboardFromParts(
    'official-financial-disclosures',
    DASHBOARD_DIRECTORY_BY_ID.get('insight-three-branch-trading')!,
    new Map([
      [
        'insight-three-branch-trading',
        basePart(
          'insight-three-branch-trading',
          [
            {
              label: 'Executive transactions',
              value: '10',
              plainNote: 'Executive branch transactions',
              stafferNote: 'Total rows in executive_disclosure_transactions',
            },
            {
              label: 'Senate transactions',
              value: '20',
              plainNote: 'Senate trades',
              stafferNote: 'Total rows in senate_disclosure_transactions',
            },
            {
              label: 'House filings',
              value: '30',
              plainNote: 'House filings',
              stafferNote: 'Total rows in house_disclosure_filings',
            },
          ],
          'executive_disclosure_transactions'
        ),
      ],
      [
        'insight-judicial-recusal',
        basePart(
          'insight-judicial-recusal',
          [
            {
              label: 'Judge disclosures',
              value: '40',
              plainNote: 'Judicial reports',
              stafferNote: 'Total rows in court_financial_disclosures',
            },
          ],
          'court_financial_disclosures'
        ),
      ],
    ])
  );
  assert.ok(mergedDisclosures);
  const extracted = mergedDisclosures.stats.map((s) => extractSourceTableFromNote(s.stafferNote));
  assert.equal(new Set(extracted).size, 4);
  assert.ok(extracted.includes('senate_disclosure_transactions'));
  assert.ok(extracted.includes('house_disclosure_filings'));
  assert.ok(extracted.includes('court_financial_disclosures'));

  const mergedHearings = buildCanonicalDashboardFromParts(
    'hearings-and-witnesses',
    DASHBOARD_DIRECTORY_BY_ID.get('insight-hearing-intelligence')!,
    new Map([
      [
        'insight-hearing-intelligence',
        basePart(
          'insight-hearing-intelligence',
          [
            { label: 'Accepted match decisions', value: '5', plainNote: 'Matches', stafferNote: 'witness_match_decisions' },
            { label: 'Witness appearances', value: '12', plainNote: 'Witnesses', stafferNote: 'witness_appearances' },
            { label: 'Accepted match decisions', value: '5', plainNote: 'Matches', stafferNote: 'witness_match_decisions' },
          ],
          'hearings'
        ),
      ],
    ])
  );
  assert.ok(mergedHearings);
  const hearingLabels = mergedHearings.stats.map((s) => s.label);
  assert.equal(new Set(hearingLabels).size, hearingLabels.length);
});
