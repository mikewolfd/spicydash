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

test('buildFederalAgencyStats links metrics to evidence tables, distinguishes exact vs sampled, and says it couldn’t load on failure', () => {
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
  assert.equal(byTarget.get('agency-fcc-filings')?.scopeNote, 'All filings collected here');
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
  assert.ok(failedStats.every((s) => s.value === 'Couldn’t load'));
  assert.ok(failedStats.every((s) => s.value !== '0'));
});

// Live figures for EPA, December 2026.
const EPA_METRICS = {
  agencyName: 'Environmental Protection Agency',
  shortName: 'EPA',
  subAgencyCount: 0,
  aliasCount: 0,
  reorgCount: 0,
  connectedRecordCount: 725,
  atlasConceptCount: 40,
  oiraRuleCount: 3029,
  oiraExactCount: 4569,
  oiraSampleSize: 49256,
  oiraTableTotalRows: 49256,
  gaoRecommendationCount: 1,
  gaoIsExact: true,
  recentOrdersCount: 12,
  eoArchiveTotal: 1579,
  fccReleaseTotalRows: 14839,
};

test('the rule review card does not call the whole table a sample', () => {
  const [oira] = buildFederalAgencyStats(EPA_METRICS);
  assert.equal(oira.value, '4,569');
  assert.equal(oira.scopeNote, 'of 49,256 reviews across all agencies');
  assert.equal(oira.plainNote, "White House reviews of this agency's rules, covering 3,029 different rules.");

  const [partly] = buildFederalAgencyStats({ ...EPA_METRICS, oiraExactCount: null, oiraRuleCount: 50, oiraSampleSize: 1500 });
  assert.equal(partly.value, '50');
  assert.equal(partly.scopeNote, 'Found in the 1,500 reviews checked, of 49,256');
  assert.doesNotMatch(partly.plainNote, /\d/);
});

test('agency cards use no release or registry jargon', () => {
  const stats = buildFederalAgencyStats({ ...EPA_METRICS, isFcc: true, fccFilingCount: 300, subAgencyCount: 3 });
  for (const stat of stats) {
    assert.doesNotMatch(`${stat.scopeNote} ${stat.plainNote}`, /exact in|release|\bRINs?\b|slice|registry|\bsample\b/i, stat.label);
  }
});

test('the agency summary states complete counts only', () => {
  assert.equal(
    buildFederalAgencySummary(EPA_METRICS),
    'Public records on the Environmental Protection Agency include 4,569 White House reviews of its rules, 1 GAO recommendation to it, and 12 executive orders that name it.'
  );
  assert.equal(
    buildFederalAgencySummary({
      ...EPA_METRICS,
      agencyName: 'Food and Drug Administration',
      parentName: 'Health and Human Services Department',
      oiraExactCount: null,
      gaoIsExact: false,
      recentOrdersCount: 0,
    }),
    'The Food and Drug Administration, part of the Health and Human Services Department, is listed in the federal agency directory.'
  );
  // The directory's own name starts with "The".
  const whiteHouse = { ...EPA_METRICS, agencyName: 'The White House Office', oiraExactCount: 0, gaoRecommendationCount: 0 };
  assert.equal(
    buildFederalAgencySummary({ ...whiteHouse, recentOrdersCount: 1 }),
    'Public records on the White House Office include 1 executive order that names it.'
  );
  assert.equal(
    buildFederalAgencySummary({ ...whiteHouse, recentOrdersCount: 0 }),
    'The White House Office is listed in the federal agency directory.'
  );
});

test('a card with a count of one has a singular unit', () => {
  const units = buildFederalAgencyStats({ ...EPA_METRICS, recentOrdersCount: 1, subAgencyCount: 1, atlasConceptCount: 0 })
    .filter((stat) => stat.value === '1')
    .map((stat) => stat.unit);
  assert.deepEqual(units.sort(), ['order', 'recommendation', 'sub-agency']);
});

test('an acronym shared with a child office means the parent department', () => {
  const agency = (fr_id: string, name: string, short_name: string, parent = '', codes: string[] = []) => ({
    resource_iri: `urn:ref:federal-register-agency:${fr_id}`,
    fr_id,
    slug: name.toLowerCase().replace(/\W+/g, '-'),
    name,
    short_name,
    parent,
    regulations_gov_codes: codes,
  });
  const energy = agency('136', 'Energy Department', 'DOE');
  const agencies = [
    agency('137', 'Energy Efficiency and Renewable Energy Office', 'DOE', energy.resource_iri, ['EERE']),
    energy,
    agency('209', 'Forest Service', 'FS', 'urn:ref:federal-register-agency:12', ['FS']),
    agency('196', 'Fiscal Service', 'FS', 'urn:ref:federal-register-agency:497', ['FISCAL']),
    agency('28', 'Amtrak Reform Council', 'ARC'),
    agency('30', 'Appalachian Regional Commission', 'ARC'),
    agency('54', 'Census Bureau', 'USBC'),
    agency('80', 'Civil Rights Office', ''),
  ];
  assert.equal(findAgencyRecord(agencies, 'DOE')?.name, 'Energy Department');
  assert.equal(findAgencyRecord(agencies, 'eere')?.name, 'Energy Efficiency and Renewable Energy Office');
  assert.equal(findAgencyRecord(agencies, 'FS')?.name, 'Forest Service');
  assert.equal(findAgencyRecord(agencies, 'ARC'), undefined);
  assert.equal(findAgencyRecord(agencies, 'Bureau of the Census')?.name, 'Census Bureau');
  assert.equal(findAgencyRecord(agencies, 'Office for Civil Rights'), undefined);
  assert.equal(findAgencyRecord(agencies, 'Civil Rights'), undefined);
});

test('rules of independent agencies are not counted under the department whose number they share', () => {
  const cases: Array<[agencyName: string, code: string, rin: string, department: string, departmentCode: string]> = [
    ['Social Security Administration', 'SSA', '0960-AJ10', 'Health and Human Services Department', 'HHS'],
    ['Federal Housing Finance Agency', 'FHFA', '2590-AB29', 'Housing and Urban Development Department', 'HUD'],
    ['Pension Benefit Guaranty Corporation', 'PBGC', '1212-AB53', 'Labor Department', 'DOL'],
    ['Surface Transportation Board', 'STB', '2140-AB46', 'Transportation Department', 'DOT'],
  ];
  for (const [name, code, rin, department, departmentCode] of cases) {
    assert.equal(matchesOiraAgency(name, code, rin, department, departmentCode, [departmentCode]), false, name);
    assert.equal(matchesOiraAgency('', '', rin, department, departmentCode, [departmentCode]), false, rin);
    assert.equal(matchesOiraAgency(name, code, rin, name, code, [code]), true, name);
  }
  assert.equal(matchesOiraAgency('Federal Aviation Administration', 'FAA', '2120-AL00', 'Transportation Department', 'DOT', ['DOT']), true);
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


test('matchesOiraAgency never gives a department another department’s rule through shared initials or office names', () => {
  const fiscalService = { name: 'Fiscal Service', short_name: 'FS', regulations_gov_codes: ['FISCAL'] };
  const secretary = { name: 'Office of the Secretary', short_name: 'OS', regulations_gov_codes: [] };
  const treasury = (name: string, code: string, rin: string) =>
    matchesOiraAgency(name, code, rin, 'Treasury Department', 'TREAS', ['TREAS'], [fiscalService]);
  assert.equal(treasury('Forest Service', 'FS', '0596-AD76'), false);
  assert.equal(treasury('Fiscal Service', 'FS', '1530-AA20'), true);
  const interior = (name: string, code: string, rin: string) =>
    matchesOiraAgency(name, code, rin, 'Interior Department', 'DOI', ['DOI'], [secretary]);
  assert.equal(interior('Office of the Secretary', 'OST', '2105-AF35'), false);
  assert.equal(interior('Office of the Secretary', 'OS', '1093-AA31'), true);
  // An office that moved departments keeps the rules it wrote under its old numbers.
  const coastGuard = { name: 'Coast Guard', short_name: 'USCG', regulations_gov_codes: ['USCG'] };
  assert.equal(
    matchesOiraAgency('Coast Guard', 'USCG', '2115-AE01', 'Homeland Security Department', 'DHS', ['DHS'], [coastGuard]),
    true
  );
});
