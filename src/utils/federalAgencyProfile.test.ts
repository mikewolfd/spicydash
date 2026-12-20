import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildFederalAgencyStats,
  buildFederalAgencySummary,
  cleanTreasuryAccountLabel,
  extractCfrNotation,
  extractTreasuryAccountSymbol,
  formatNominationRecordLabel,
  matchesAgencyPrimaryCfr,
} from './federalAgencyProfile';
import {
  findAgencyRecord,
  getAgencyNameVariants,
  matchesExternalAgencyName,
  matchesGaoAgency,
  matchesOiraAgency,
} from './federalAgencyMatching';

test('getAgencyNameVariants bridges RefSpec X Department and Department of X naming', () => {
  const justice = getAgencyNameVariants('Justice Department', 'DOJ');
  assert.ok(justice.includes('Department of Justice'));
  assert.ok(justice.includes('DOJ'));

  const interior = getAgencyNameVariants('Interior Department', 'DOI');
  assert.ok(interior.includes('Department of the Interior'));

  const reverse = getAgencyNameVariants('Department of the Treasury');
  assert.ok(reverse.includes('Treasury Department'));
});

test('findAgencyRecord resolves IRI, slug, acronym, and Department of X aliases accurately', () => {
  const agencies = [
    {
      resource_iri: 'urn:ref:federal-register-agency:161',
      fr_id: '161',
      slug: 'federal-communications-commission',
      name: 'Federal Communications Commission',
      short_name: 'FCC',
      parent: '',
      regulations_gov_codes: ['FCC'],
    },
    {
      resource_iri: 'urn:ref:federal-register-agency:268',
      fr_id: '268',
      slug: 'justice-department',
      name: 'Justice Department',
      short_name: 'DOJ',
      parent: '',
      regulations_gov_codes: ['DOJ'],
    },
  ];

  assert.equal(findAgencyRecord(agencies, 'FCC')?.fr_id, '161');
  assert.equal(findAgencyRecord(agencies, 'Department of Justice')?.fr_id, '268');
  assert.equal(
    findAgencyRecord(agencies, 'urn:ref:federal-register-agency:268')?.short_name,
    'DOJ'
  );
});

test('matchesExternalAgencyName matches GAO and OIRA names across naming styles', () => {
  assert.equal(
    matchesExternalAgencyName(
      'Department of Justice',
      '',
      'Justice Department',
      'DOJ',
      ['DOJ']
    ),
    true
  );
  assert.equal(
    matchesExternalAgencyName(
      'Federal Communications Commission',
      'FCC',
      'Federal Communications Commission',
      'FCC',
      ['FCC']
    ),
    true
  );
  assert.equal(
    matchesExternalAgencyName(
      'Department of Agriculture',
      'USDA',
      'Justice Department',
      'DOJ',
      ['DOJ']
    ),
    false
  );
});

test('extractCfrNotation reads JSON notation arrays and CFR part URNs', () => {
  assert.equal(
    extractCfrNotation('["5 CFR Part 3901"]', 'urn:ref:cfr-part:5:3901'),
    '5 CFR Part 3901'
  );
  assert.equal(
    extractCfrNotation(undefined, 'urn:ref:cfr-part:47:73'),
    '47 CFR Part 73'
  );
  assert.equal(extractCfrNotation('bad-json', 'urn:ref:other:1'), undefined);
});

test('formatNominationRecordLabel formats congressional nomination IDs as nomination records, never official names', () => {
  assert.equal(
    formatNominationRecordLabel('111-pn-220'),
    'Presidential Nomination PN220 (111th Congress)'
  );
  assert.equal(
    formatNominationRecordLabel('119-pn-24-6'),
    'Presidential Nomination PN24-6 (119th Congress)'
  );
  assert.equal(
    formatNominationRecordLabel('nomination:119-pn-45'),
    'Presidential Nomination PN45 (119th Congress)'
  );
  assert.equal(formatNominationRecordLabel('Jane Doe'), null);
});

test('buildFederalAgencyStats links metrics to evidence tables, distinguishes exact vs sampled, and shows Unavailable on failure', () => {
  const fccStats = buildFederalAgencyStats({
    agencyName: 'Federal Communications Commission',
    shortName: 'FCC',
    isFcc: true,
    subAgencyCount: 0,
    aliasCount: 0,
    reorgCount: 0,
    connectedRecordCount: 18,
    atlasConceptCount: 23,
    oiraRuleCount: 0,
    gaoRecommendationCount: 15,
    gaoIsExact: true,
    recentOrdersCount: 2,
    eoArchiveTotal: 1579,
    fccFilingCount: 300,
    fccReleaseTotalRows: 14839,
    fccSampleSize: 300,
  });

  assert.equal(fccStats.length, 5);
  assert.ok(fccStats.every((s) => s.value !== '0'));
  assert.ok(fccStats.every((s) => Boolean(s.targetSectionId)));
  const byTarget = new Map(fccStats.map((s) => [s.targetSectionId, s]));
  assert.equal(byTarget.get('agency-gao-recommendations')?.value, '15');
  assert.equal(byTarget.get('agency-fcc-filings')?.value, '14,839');
  assert.equal(byTarget.get('agency-fcc-filings')?.scopeNote, 'Exact release total');
  assert.match(byTarget.get('agency-fcc-filings')?.plainNote ?? '', /300/);
  assert.equal(byTarget.get('agency-executive-orders')?.value, '2');
  assert.equal(byTarget.get('agency-cfr-concepts')?.value, '23');
  assert.equal(byTarget.get('agency-connected-records')?.value, '18');
  assert.equal(byTarget.get('agency-connected-records')?.label, 'Relationship records');

  // Non-FCC agencies (like EPA) must NEVER show FCC ECFS Filings even if fccReleaseTotalRows is populated
  const epaStats = buildFederalAgencyStats({
    agencyName: 'Environmental Protection Agency',
    shortName: 'EPA',
    isFcc: false,
    subAgencyCount: 0,
    aliasCount: 0,
    reorgCount: 0,
    connectedRecordCount: 728,
    atlasConceptCount: 40,
    oiraRuleCount: 50,
    oiraExactCount: 1200,
    oiraSampleSize: 1500,
    oiraTableTotalRows: 49241,
    gaoRecommendationCount: 80,
    gaoIsExact: true,
    recentOrdersCount: 12,
    eoArchiveTotal: 1579,
    fccFilingCount: 300,
    fccReleaseTotalRows: 14839,
  });
  assert.ok(
    !epaStats.some((s) => s.label.includes('FCC') || s.targetSectionId === 'agency-fcc-filings'),
    'EPA must never receive an FCC ECFS Filings stat card'
  );
  const epaSummary = buildFederalAgencySummary({
    agencyName: 'Environmental Protection Agency',
    shortName: 'EPA',
    isFcc: false,
    subAgencyCount: 0,
    aliasCount: 0,
    reorgCount: 0,
    connectedRecordCount: 728,
    atlasConceptCount: 40,
    oiraRuleCount: 50,
    oiraExactCount: 1200,
    gaoRecommendationCount: 80,
    gaoIsExact: true,
    recentOrdersCount: 12,
    fccReleaseTotalRows: 14839,
  });
  assert.ok(!epaSummary.includes('FCC ECFS'), 'EPA summary must never mention FCC ECFS filings');

  const failedStats = buildFederalAgencyStats({
    agencyName: 'Environmental Protection Agency',
    shortName: 'EPA',
    subAgencyCount: 0,
    aliasCount: 0,
    reorgCount: 0,
    connectedRecordCount: 0,
    atlasConceptCount: 0,
    oiraRuleCount: 0,
    oiraFailed: true,
    gaoRecommendationCount: 0,
    gaoFailed: true,
    recentOrdersCount: 0,
    eoFailed: true,
  });
  assert.ok(failedStats.length >= 2);
  assert.ok(failedStats.every((s) => s.value === 'Unavailable'));
  assert.ok(failedStats.every((s) => s.value !== '0'));

  const summary = buildFederalAgencySummary({
    agencyName: 'Federal Communications Commission',
    subAgencyCount: 0,
    aliasCount: 0,
    reorgCount: 0,
    connectedRecordCount: 18,
    atlasConceptCount: 23,
    oiraRuleCount: 0,
    gaoRecommendationCount: 15,
    gaoIsExact: true,
    recentOrdersCount: 0,
  });
  assert.ok(!summary.includes('0 '));
  assert.ok(!/verified/i.test(summary));
  assert.ok(summary.includes('18 entity relationship records'));
  assert.ok(summary.includes('15 GAO recommendations'));
  assert.ok(summary.includes('23 CFR and legal concepts'));
  assert.doesNotMatch(summary, /refspec|spicyentit/i);
});

test('extractTreasuryAccountSymbol, cleanTreasuryAccountLabel, matchesAgencyPrimaryCfr, and matchesOiraAgency work accurately', () => {
  assert.deepEqual(extractTreasuryAccountSymbol('urn:ref:treasury-account:027%200100'), {
    symbol: '027-0100',
    availability: 'Annual or multi-year',
  });
  assert.deepEqual(extractTreasuryAccountSymbol('urn:ref:treasury-account:027X0100'), {
    symbol: '027-X-0100',
    availability: 'No-year appropriation',
  });
  assert.equal(
    cleanTreasuryAccountLabel(
      'Federal Communication Commission — Salaries and Expenses, Federal Communications Commission',
      'Federal Communications Commission'
    ),
    'Salaries and Expenses'
  );
  assert.equal(matchesAgencyPrimaryCfr('urn:ref:cfr-part:47:15', 'FCC', ['FCC']), true);
  assert.equal(matchesAgencyPrimaryCfr('urn:ref:cfr-part:40:60', 'FCC', ['FCC']), false);
  assert.equal(
    matchesOiraAgency('Centers for Medicare & Medicaid Services', 'CMS', '0938-AV12', 'Health and Human Services Department', 'HHS', ['HHS']),
    true
  );
  assert.equal(
    matchesOiraAgency('Internal Revenue Service', 'IRS', '1545-BQ99', 'Treasury Department', 'TREAS', ['TREAS']),
    true
  );
  assert.equal(
    matchesOiraAgency('Nuclear Regulatory Commission', 'NRC', '3150-AK12', 'Nuclear Regulatory Commission', 'NRC', ['NRC']),
    true
  );
});

test('agency matching isolates Reagan-Udall Foundation, HHS OIG, EERE, TOIG, and siblings from parent/lookalike records (A2)', () => {
  // 1. Reagan-Udall Foundation for the Food and Drug Administration must NEVER steal FDA rules or GAO recs
  assert.equal(
    matchesOiraAgency(
      'Food and Drug Administration',
      'FDA',
      '0910-AI42',
      'Reagan-Udall Foundation for the Food and Drug Administration',
      '',
      ['RUF']
    ),
    false
  );
  assert.equal(
    matchesGaoAgency(
      'Food and Drug Administration',
      'Reagan-Udall Foundation for the Food and Drug Administration',
      '',
      ['RUF']
    ),
    false
  );
  // Reverse: FDA must never absorb Reagan-Udall Foundation records
  assert.equal(
    matchesExternalAgencyName(
      'Reagan-Udall Foundation for the Food and Drug Administration',
      'RUF',
      'Food and Drug Administration',
      'FDA',
      ['FDA'],
      ['HHS']
    ),
    false
  );

  // 2. HHS Inspector General must NEVER inherit HHS department rules/GAO recs or sibling FDA/CMS rules
  assert.equal(
    matchesOiraAgency(
      'Centers for Medicare & Medicaid Services',
      'CMS',
      '0938-AV12',
      'Inspector General Office, Health and Human Services Department',
      'OIG HHS',
      [],
      [],
      ['HHS']
    ),
    false
  );
  assert.equal(
    matchesOiraAgency(
      'Food and Drug Administration',
      'FDA',
      '0910-AI42',
      'Inspector General Office, Health and Human Services Department',
      'OIG HHS',
      [],
      [],
      ['HHS']
    ),
    false
  );
  assert.equal(
    matchesGaoAgency(
      'Department of Health and Human Services',
      'Inspector General Office, Health and Human Services Department',
      'OIG HHS',
      [],
      [],
      ['HHS']
    ),
    false
  );
  // HHS OIG DOES match its own 0936- OIRA rules and explicit HHS OIG GAO recs
  assert.equal(
    matchesOiraAgency(
      'Office of the Inspector General',
      'OIG',
      '0936-AA11',
      'Inspector General Office, Health and Human Services Department',
      'OIG HHS',
      [],
      [],
      ['HHS']
    ),
    true
  );
  assert.equal(
    matchesGaoAgency(
      'HHS Office of Inspector General',
      'Inspector General Office, Health and Human Services Department',
      'OIG HHS',
      [],
      [],
      ['HHS']
    ),
    true
  );

  // 3. Parent (HHS) MAY include its children (FDA, CMS), NEVER the reverse, and NEVER siblings
  const hhsChildren = [
    { name: 'Food and Drug Administration', short_name: 'FDA', regulations_gov_codes: ['FDA'] },
    { name: 'Centers for Medicare & Medicaid Services', short_name: 'CMS', regulations_gov_codes: ['CMS'] },
  ];
  assert.equal(
    matchesGaoAgency(
      'Food and Drug Administration',
      'Health and Human Services Department',
      'HHS',
      ['HHS'],
      hhsChildren
    ),
    true
  );
  assert.equal(
    matchesGaoAgency(
      'Department of Health and Human Services',
      'Food and Drug Administration',
      'FDA',
      ['FDA'],
      [],
      ['HHS']
    ),
    false
  );
  assert.equal(
    matchesOiraAgency(
      'Centers for Medicare & Medicaid Services',
      'CMS',
      '0938-AV12',
      'Food and Drug Administration',
      'FDA',
      ['FDA'],
      [],
      ['HHS']
    ),
    false
  );

  // 4. Child carrying parent short_name (EERE has short_name="DOE" in RefSpec) must NOT steal Energy Dept or FERC rules
  assert.equal(
    matchesOiraAgency(
      'Departmental and Others',
      'ENDEP',
      '1901-AB01',
      'Energy Efficiency and Renewable Energy Office',
      'DOE',
      ['EERE'],
      [],
      ['DOE']
    ),
    false
  );
  assert.equal(
    matchesOiraAgency(
      'Energy Efficiency and Renewable Energy',
      'EE',
      '1904-AE99',
      'Energy Efficiency and Renewable Energy Office',
      'DOE',
      ['EERE'],
      [],
      ['DOE']
    ),
    true
  );

  // 5. Treasury OIG must NOT steal Treasury or IRS rules
  assert.equal(
    matchesOiraAgency(
      'Internal Revenue Service',
      'IRS',
      '1545-BQ99',
      'Inspector General Office, Treasury Department',
      'TOIG',
      [],
      [],
      ['TREAS']
    ),
    false
  );
});

