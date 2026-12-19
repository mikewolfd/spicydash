import test from 'node:test';
import assert from 'node:assert/strict';
import {
  formatAdministrationTag,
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

test('formatAdministrationTag eliminates raw numbered archive tags like 47-Trump', () => {
  assert.equal(formatAdministrationTag('47-Trump'), 'Trump administration');
  assert.equal(formatAdministrationTag('46-Biden'), 'Biden administration');
  assert.equal(formatAdministrationTag(''), 'White House');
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
  assert.equal(corporateDir.heading, 'Corporate parent and committee links');
  assert.equal(corporateLive.heading, 'Corporate parent and committee links');
  assert.equal(corporateLive.sourceAndPeriod, 'Entity Registry');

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
  assert.equal(healthcare.sourceAndPeriod, 'CMS, CMS HCRIS · 2024');
});

test('formatHumanSourceTableName hides internal catalog prefixes like refspec and spicyentities', () => {
  assert.equal(
    formatHumanSourceTableName('refspec.agency-registry-organizations'),
    'Federal Agency Directory'
  );
  assert.equal(
    formatHumanSourceTableName('spicyentities.projected-relationships'),
    'Public-Record Relationships'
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
