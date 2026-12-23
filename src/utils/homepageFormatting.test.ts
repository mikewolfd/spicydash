import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { findSourceTable } from './sourceTableNames.ts';
import {
  extractSourceTableFromNote,
  formatDashboardCard,
  formatHumanSourceTableName,
  formatReadableDate,
  parseCommitteeActivityReportMeta,
} from './homepageFormatting.ts';

test('formatReadableDate converts ISO dates cleanly without timezone drift', () => {
  assert.equal(formatReadableDate('2026-12-10'), 'Dec 10, 2026');
  assert.equal(formatReadableDate('2025-02-04'), 'Feb 4, 2025');
  assert.equal(formatReadableDate('2024'), '2024');
  assert.equal(formatReadableDate(''), 'Undated');
});

test('parseCommitteeActivityReportMeta distinguishes Senate vs House reports by package_id and period', () => {
  const senate = parseCommitteeActivityReportMeta({
    packageId: 'CRPT-119srpt151',
    congress: '119',
    coveredCongress: '118',
    title: 'REPORT ON THE ACTIVITIES of the COMMITTEE ON THE BUDGET UNITED STATES SENATE',
  });
  assert.equal(senate.chamber, 'Senate');
  assert.equal(senate.reportCitation, 'S. Rept. 119-151');
  assert.equal(senate.periodLabel, '118th Congress');
  assert.equal(
    senate.govInfoUrl,
    'https://www.govinfo.gov/app/details/CRPT-119srpt151'
  );

  const house = parseCommitteeActivityReportMeta({
    packageId: 'CRPT-118hrpt742',
    congress: '118',
    coveredCongress: '118',
  });
  assert.equal(house.chamber, 'House');
  assert.equal(house.reportCitation, 'H. Rept. 118-742');
  assert.equal(house.periodLabel, '118th Congress');
});

test('formatDashboardCard preserves stable directory titles before and after hydration and derives source + period', () => {
  const corporateDir = formatDashboardCard({
    id: 'insight-corporate-shadow-footprint',
    pillar: 'money',
    title: 'Corporate parent and committee links',
    cardHeadline: '',
    cardSummary:
      'Subsidiaries grouped under parent corporations alongside connected PAC sponsorships and hearing testimony.',
    updatedDate: '',
    dataSource: 'directory',
    ddkTables: [
      { tableName: 'projected_relationships' },
      { tableName: 'org_committee_links' },
    ],
  });
  const corporateLive = formatDashboardCard({
    id: 'insight-corporate-shadow-footprint',
    pillar: 'money',
    title: 'Corporate parent and committee links',
    cardHeadline: 'Corporate families span contracts, PACs, and Hill testimony',
    cardSummary: '3,463 parent groups and 15,010 connected PAC links across public records.',
    updatedDate: 'Dec 16, 2026',
    dataSource: 'live',
    ddkTables: [
      { tableName: 'projected_relationships' },
      { tableName: 'org_committee_links' },
    ],
  });
  assert.equal(corporateDir.heading, 'Company ownership, boards, and connected PACs');
  assert.equal(corporateLive.heading, 'Company ownership, boards, and connected PACs');
  assert.equal(
    corporateLive.sourceAndPeriod,
    'FEC, SEC, SAM.gov and hearing records, matched by CivicLedger; FEC and Regulations.gov names, matched by CivicLedger · Site data refreshed Dec 16, 2026'
  );

  const healthcare = formatDashboardCard({
    id: 'insight-healthcare',
    pillar: 'healthcare',
    title: 'Medicare and Medicaid drug spending and hospitals',
    cardHeadline: 'Top 5 Part D & Medicaid drugs reached $67.53B (2024, before rebates)',
    cardSummary: 'Live 2024 CMS spending paired with hospital cost reports.',
    updatedDate: 'Dec 16, 2026',
    dataSource: 'live',
    ddkTables: [
      { tableName: 'cms_part_d_drug_spending' },
      { tableName: 'hospital_cost_reports' },
    ],
  });
  assert.equal(healthcare.topicLabel, 'Healthcare');
  assert.equal(
    healthcare.heading,
    'Medicare and Medicaid drug spending and hospitals'
  );
  assert.ok(!/^Live\s/i.test(healthcare.detail));
  // The headline's 2024 describes drug spending, not the hospital cost reports beside it.
  assert.equal(healthcare.sourceAndPeriod, 'CMS, CMS HCRIS · Site data refreshed Dec 16, 2026');
});

test('formatHumanSourceTableName hides internal catalog prefixes like refspec and spicyentities', () => {
  assert.equal(
    formatHumanSourceTableName('refspec.agency-registry-organizations'),
    'Federal agency directory'
  );
  assert.equal(
    formatHumanSourceTableName('spicyentities.projected-relationships'),
    'Public-record relationships'
  );
  assert.equal(
    formatHumanSourceTableName('refspec.custom-cfr-index'),
    'Custom CFR Index'
  );
  for (const raw of [
    'refspec.agency-registry-events',
    'refspec.atlas-concepts',
    'spicyentities.entity-lifecycle-events',
    'spicyentities.witness-appearance-decisions',
    'spicyentities.organization_crosswalk',
  ]) {
    const label = formatHumanSourceTableName(raw);
    assert.doesNotMatch(label, /refspec|spicyentit/i);
  }
});

test('a year from the headline dates a card only when the card has one source', () => {
  const card = (ddkTables: { tableName: string }[]) =>
    formatDashboardCard({
      title: 'Lobbying',
      cardHeadline: 'Organizations reported $3.1B in lobbying expenses in 2025',
      cardSummary: '',
      updatedDate: '2026-12-16',
      dataSource: 'live',
      ddkTables,
    }).sourceAndPeriod;
  assert.equal(card([{ tableName: 'lobbying_quarterly_profiles' }]), 'Senate LDA · 2025');
  assert.equal(
    card([{ tableName: 'lobbying_quarterly_profiles' }, { tableName: 'fec_outside_spending_profiles' }]),
    'Senate LDA, FEC · Site data refreshed Dec 16, 2026'
  );
});

test('a figure cites a real source table or none, never a column or a code fragment', () => {
  const cases: Array<[string, string | null]> = [
    ['listed_open=true and priority=true', null],
    ['period_end_date', null],
    ['amended_report_indicator', null],
    ['dump_date across all row groups', null],
    ['see_also populated without direct U.S.C. citation', null],
    ['cms_part_d + cms_medicaid (2024, all_manufacturers)', null],
    ['ddk-federation-v1 (spicygov, refspec)', null],
    ['COUNT(DISTINCT witness_key_current)', null],
    ['Full-table state counts in gsa_iolp_leases', 'gsa_iolp_leases'],
    ['Rows where listed_open === true in gao_recommendations', 'gao_recommendations'],
    ['scorecards + scorecard_member_ratings', 'scorecards'],
    ['cms_part_d_drug_spending.manufacturer_name.', 'cms_part_d_drug_spending'],
    ['scdb_cases.issue_area.', 'scdb_cases'],
    ['period.end_date', null],
    ['Sum of members across pages', null],
    ["spicyentities.projected_relationships · conflict = true", 'spicyentities.projected_relationships'],
    ['', null],
  ];
  for (const [note, table] of cases) assert.equal(extractSourceTableFromNote(note), table, note);
});

test('every table that the server cites has a reader title and a public source', () => {
  const root = join(import.meta.dirname, '../server');
  const cited = new Set<string>();
  for (const entry of readdirSync(root, { recursive: true, encoding: 'utf8' })) {
    if (!entry.endsWith('.ts') || entry.endsWith('.test.ts')) continue;
    const text = readFileSync(join(root, entry), 'utf8');
    for (const match of text.matchAll(/(?:sourceTable|ddkTable|tableName): '([^']+)'/g)) cited.add(match[1]);
  }
  // The empty result for an unknown dashboard names the catalog, which is not a table.
  cited.delete('spicygov');
  assert.ok(cited.size > 40, `only ${cited.size} tables found`);
  assert.deepEqual([...cited].filter((name) => !findSourceTable(name)), []);
});

test('tables built by matching records name the public sources they came from', () => {
  for (const name of ['spicyentities.projected-relationships', 'spicyentities.organization_crosswalk', 'witness_appearance_decisions']) {
    const source = findSourceTable(name)?.source ?? '';
    assert.match(source, /(?:SEC|FEC|Congress\.gov).* matched by CivicLedger$/, name);
  }
  assert.equal(findSourceTable('house_disbursements')?.source, 'House Chief Administrative Officer');
  assert.equal(findSourceTable('congressional-tech.members')?.title, 'Congressional member service history');
  assert.equal(findSourceTable('constructor'), undefined);
});
