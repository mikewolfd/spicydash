import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildCsvDocument,
  cleanRoleDetail,
  normalizeCaseName,
  normalizeDisplayName,
  normalizeHearingTitle,
  normalizeJudgeLookupName,
} from './displayNormalization.ts';
import {
  formatAdministrationTag,
  formatBillVersionCode,
  formatCleanDateToken,
  formatCourtName,
  formatFecMatterType,
  formatInvertedDepartmentName,
  formatNatureOfSuit,
  formatSecReportedValue,
  formatStockAction,
} from './civicLabelFormatters.ts';
import {
  parseDistrictCode,
  US_STATE_BY_ABBR,
} from './districtParser.ts';

test('normalizeDisplayName fixes ALL-CAPS person and company names while preserving acronyms', () => {
  assert.equal(normalizeDisplayName('ELI LILLY & CO'), 'Eli Lilly & Co.');
  assert.equal(normalizeDisplayName('JAMES ARDEN BARNETT jr'), 'James Arden Barnett Jr.');
  assert.equal(normalizeDisplayName('JOHN SMITH III'), 'John Smith III');
  assert.equal(normalizeDisplayName('FCC WIRELESS TELECOMMUNICATIONS BUREAU'), 'FCC Wireless Telecommunications Bureau');
  assert.equal(normalizeDisplayName('PFIZER INC'), 'Pfizer Inc.');
  assert.equal(normalizeDisplayName('ACME HOLDINGS LLC'), 'Acme Holdings LLC');
  assert.equal(normalizeDisplayName('MCCONNELL & ASSOCIATES'), 'McConnell & Associates');
  assert.equal(normalizeDisplayName("O'NEILL AND ASSOCIATES"), "O'Neill and Associates");
  assert.equal(normalizeDisplayName('DEFAZIO FOR CONGRESS'), 'DeFazio for Congress');
  assert.equal(normalizeDisplayName('AT&T INC'), 'AT&T Inc.');
  assert.equal(normalizeDisplayName('3M COMPANY'), '3M Company');
  assert.equal(normalizeDisplayName('EBAY INC'), 'eBay Inc.');
  assert.equal(normalizeDisplayName('IBM CORP'), 'IBM Corp.');
  assert.equal(normalizeDisplayName('USAA FEDERAL SAVINGS BANK'), 'USAA Federal Savings Bank');
  assert.equal(normalizeDisplayName('U.S. CHAMBER OF COMMERCE PAC'), 'U.S. Chamber of Commerce PAC');
  assert.equal(normalizeDisplayName('COMMITTEE OF THE WHOLE AND FRIENDS LLC'), 'Committee of the Whole and Friends LLC');
  assert.equal(normalizeDisplayName('Department of Energy'), 'Department of Energy');
  assert.equal(normalizeDisplayName('Aoc Connect, LLC'), 'AOC Connect, LLC');
  assert.equal(normalizeDisplayName('Aca International LLC'), 'ACA International LLC');
  assert.equal(normalizeDisplayName('Cares Act'), 'CARES Act');
  assert.equal(normalizeDisplayName('Stl Partnership CDC'), 'STL Partnership CDC');
  assert.equal(normalizeDisplayName('USA Patriot Act'), 'USA PATRIOT Act');
  assert.equal(normalizeDisplayName('Rcra Hazardous Waste'), 'RCRA Hazardous Waste');
});

test('normalizeCaseName preserves lowercase v. and never turns it into Roman numeral V', () => {
  assert.equal(normalizeCaseName('LOPER BRIGHT ENTERPRISES V. RAIMONDO'), 'Loper Bright Enterprises v. Raimondo');
  assert.equal(normalizeCaseName('UNITED STATES V. EPA'), 'United States v. EPA');
  assert.equal(normalizeCaseName('ROE V. WADE'), 'Roe v. Wade');
  assert.equal(normalizeCaseName('v. Oz'), 'Unnamed party v. Oz');
  assert.equal(
    normalizeCaseName('EXXON COMPANY, U. S. A., et al. v. SOFEC, INC., et al.'),
    'Exxon Company, U.S.A., et al. v. Sofec, Inc., et al.'
  );
  assert.equal(normalizeDisplayName('Smith v. Jones'), 'Smith v. Jones');
});

test('formatting helpers humanize SAP tags, bill version codes, stock actions, departments, FEC types, courts, NOS, hearings, SEC values, judges, and districts', () => {
  assert.equal(formatAdministrationTag('trump_47'), 'Trump Administration (47th)');
  assert.equal(formatAdministrationTag('biden_46'), 'Biden Administration (46th)');
  assert.equal(formatAdministrationTag('47-trump'), 'Trump Administration (47th)');
  assert.equal(formatAdministrationTag('46-Biden'), 'Biden Administration (46th)');
  assert.equal(formatAdministrationTag('Obama'), 'Obama Administration');
  assert.equal(formatAdministrationTag(''), 'White House');
  assert.equal(formatBillVersionCode('eh'), 'Engrossed (House)');
  assert.equal(formatBillVersionCode('enr'), 'Enrolled bill');
  assert.equal(formatStockAction('P'), 'Purchase');
  assert.equal(formatStockAction('S (partial)'), 'Partial sale');
  assert.equal(formatInvertedDepartmentName('VETERANS AFFAIRS, DEPARTMENT OF'), 'Department of Veterans Affairs');
  assert.equal(formatInvertedDepartmentName('INTERIOR, DEPARTMENT OF THE'), 'Department of the Interior');
  assert.equal(formatFecMatterType('mur'), 'MUR (enforcement)');
  assert.equal(formatCourtName('dcd'), 'U.S. District Court, D.C.');
  assert.equal(formatNatureOfSuit('899'), 'Administrative Procedure Act');
  assert.equal(
    normalizeHearingTitle('[House Hearing, 119 Congress] A DAY IN THE LIFE OF A FARMER'),
    'A Day in the Life of a Farmer'
  );
  assert.equal(
    formatSecReportedValue('1500000000', 'USD', (v) => `$${(v / 1e9).toFixed(1)}B`),
    '$1.5B'
  );
  assert.equal(normalizeJudgeLookupName('Henry A. Callaway 3'), 'Henry A. Callaway');
  assert.equal(normalizeJudgeLookupName('John Roberts Jr.'), 'John Roberts Jr.');

  const ca01 = parseDistrictCode('CA01');
  assert.equal(ca01?.stateAbbr, 'CA');
  assert.equal(ca01?.stateName, 'California');
  assert.equal(ca01?.districtPadded, '01');
  assert.equal(ca01?.geoid, '0601');

  const ms03 = parseDistrictCode('MS-03');
  assert.equal(ms03?.stateAbbr, 'MS');
  assert.equal(ms03?.stateName, 'Mississippi');
  assert.equal(ms03?.districtPadded, '03');
});

test('formatCleanDateToken collapses synthetic Jan-1 dates and preserves real dates', () => {
  assert.equal(formatCleanDateToken('2021-01-01'), '2021');
  assert.equal(formatCleanDateToken('2025-04-12'), '2025-04-12');
  assert.equal(formatCleanDateToken('2025-04-12T00:00:00Z'), '2025-04-12');
  assert.equal(formatCleanDateToken(''), '');
});

test('cleanRoleDetail removes noisy stray first names and opaque hashes while keeping real roles', () => {
  assert.equal(cleanRoleDetail('Kathleen', 'Kathleen Abernathy'), '');
  assert.equal(cleanRoleDetail('Abernathy', 'ABERNATHY, KATHLEEN'), '');
  assert.equal(cleanRoleDetail('a1b2c3d4e5f607'), '');
  assert.equal(cleanRoleDetail('CHIEF OF STAFF, WIRELESS BUREAU'), 'Chief of Staff, Wireless Bureau');
  assert.equal(cleanRoleDetail('Commissioner'), 'Commissioner');
});

test('cleanRoleDetail keeps real one-word job titles', () => {
  for (const title of ['Engineer', 'Ambassador', 'Principal', 'Physicist', 'Governor', 'Geologist']) {
    assert.equal(cleanRoleDetail(title), title);
    assert.equal(cleanRoleDetail(title, 'Kathleen Abernathy'), title);
  }
  // "Art" is part of the word "Stewart", not one of this person's names.
  assert.equal(cleanRoleDetail('Art', 'Martha Stewart'), 'Art');
});

test('normalizeDisplayName keeps initials, surnames and accents that look like acronyms or small words', () => {
  const cases: Array<[string, string]> = [
    ['JOHN A SMITH', 'John A Smith'],
    ['JOHN A. SMITH', 'John A. Smith'],
    ['SMITH, JOHN A', 'Smith, John A'],
    ['ROBERT V. SMITH', 'Robert V. Smith'],
    ['COMMITTEE FOR A BETTER AMERICA', 'Committee for a Better America'],
    ['AL GREEN', 'Al Green'],
    ['JOHN MA', 'John Ma'],
    ['MO BROOKS', 'Mo Brooks'],
    ['MING GAO', 'Ming Gao'],
    ['JANE DOE', 'Jane Doe'],
    ['CHRIS VAN HOLLEN', 'Chris Van Hollen'],
    ['LA JOLLA INSTITUTE', 'La Jolla Institute'],
    ['IN RE GRAND JURY', 'In re Grand Jury'],
    ['LET US VOTE', 'Let Us Vote'],
    ['JOSÉ ÁLVAREZ', 'José Álvarez'],
    ['PIÑA-LÓPEZ', 'Piña-López'],
  ];
  for (const [raw, expected] of cases) assert.equal(normalizeDisplayName(raw), expected);
});

test('normalizeDisplayName still capitalizes state codes and acronyms where they are ones', () => {
  const cases: Array<[string, string]> = [
    ['PORTLAND, OR', 'Portland, OR'],
    ['BOSTON, MA 02110', 'Boston, MA 02110'],
    ['BALTIMORE, MD 21201', 'Baltimore, MD 21201'],
    ['SMITH (R-MA)', 'Smith (R-MA)'],
    ['DEMOCRATIC PARTY (OR)', 'Democratic Party (OR)'],
    ['GAO REPORT', 'GAO Report'],
    ['DOE NATIONAL LABS', 'DOE National Labs'],
    ['US STEEL CORP', 'US Steel Corp.'],
    ['VA MEDICAL CENTER', 'VA Medical Center'],
    ['CARES ACT', 'CARES Act'],
    ['FF PAC', 'FF PAC'],
    ['HMP', 'HMP'],
    ['TEXAS A&M UNIVERSITY', 'Texas A&M University'],
    ['DCCC', 'DCCC'],
    ['MR JOHN NG', 'Mr John Ng'],
    ['ST LOUIS COUNTY', 'St Louis County'],
  ];
  for (const [raw, expected] of cases) assert.equal(normalizeDisplayName(raw), expected);
});

test('short abbreviations keep their capitals and short words and surnames do not', () => {
  const abbreviations: Array<[string, string]> = [
    ['RTX CORPORATION', 'RTX Corporation'],
    ['NYS DEPARTMENT OF HEALTH', 'NYS Department of Health'],
    ['DCCC', 'DCCC'],
    ['ACTBLUE', 'ActBlue'],
    ['Actblue Civics', 'ActBlue Civics'],
  ];
  const words: Array<[string, string]> = [
    ['SKY RIVER TRUST', 'Sky River Trust'],
    ['LYNN BYRD', 'Lynn Byrd'],
    ['MARY LYNCH', 'Mary Lynch'],
    ['WHY WE TRY', 'Why We Try'],
    ['JOHN NG', 'John Ng'],
    ['WM SMITH AND SONS', 'Wm Smith and Sons'],
    ['ACME MFG CO', 'Acme Mfg Co.'],
    ['DR FT WORTH', 'Dr Ft Worth'],
    ['LEE COX FOX', 'Lee Cox Fox'],
  ];
  for (const [raw, expected] of [...abbreviations, ...words]) assert.equal(normalizeDisplayName(raw), expected);
});

test('correct mixed-case names are not forced into acronyms', () => {
  for (const name of ['Ming Gao', 'Who Cares Foundation', 'American Patriot Party', 'Sec. 230', 'Blue Tarp Financial', 'Álda Santos']) {
    assert.equal(normalizeDisplayName(name), name);
  }
});

test('normalizeHearingTitle reads IT and US as words unless the context says otherwise', () => {
  assert.equal(normalizeHearingTitle('IS IT TIME TO ACT?'), 'Is It Time to Act?');
  assert.equal(normalizeHearingTitle('OVERSIGHT OF IT MODERNIZATION'), 'Oversight of IT Modernization');
});

test('parseDistrictCode reads every state and territory by its full name', () => {
  for (const [abbr, st] of Object.entries(US_STATE_BY_ABBR)) {
    assert.equal(parseDistrictCode(st.name)?.stateAbbr, abbr, st.name);
    assert.equal(parseDistrictCode(`Springfield, ${st.name}`)?.stateAbbr, abbr, `Springfield, ${st.name}`);
    const first = parseDistrictCode(`${st.name} District 1`);
    assert.equal(first?.stateAbbr, abbr, `${st.name} District 1`);
    assert.equal(first?.geoid, `${st.fips}01`);
  }
});

test('parseDistrictCode takes the state after the comma and refuses to guess', () => {
  assert.equal(parseDistrictCode('Kansas City, Missouri')?.stateAbbr, 'MO');
  assert.equal(parseDistrictCode('Washington State')?.stateAbbr, 'WA');
  assert.equal(parseDistrictCode('Washington, D.C.')?.stateAbbr, 'DC');
  assert.equal(parseDistrictCode('Washington County, Oregon')?.stateAbbr, 'OR');
  assert.equal(parseDistrictCode('Congressional District 9 (119th Congress), Texas')?.geoid, '4809');
  assert.equal(parseDistrictCode("Texas's 9th Congressional District")?.geoid, '4809');
  for (const text of ['Kansas City', 'Washington State University', 'Texas Instruments', 'Virginia Beach']) {
    assert.equal(parseDistrictCode(text), null, text);
  }
});

test('parseDistrictCode rejects impossible district numbers in names as it does in codes', () => {
  assert.equal(parseDistrictCode('TX-99'), null);
  assert.equal(parseDistrictCode('Texas 99'), null);
  assert.equal(parseDistrictCode('Texas District 119'), null);
});

test('parseDistrictCode opens the delegate districts of the territories', () => {
  for (const [code, name] of [['GU-98', "Guam's"], ['VI-00', "U.S. Virgin Islands'"], ['AS-AL', "American Samoa's"], ['MP-98', "Northern Mariana Islands'"]]) {
    const parsed = parseDistrictCode(code);
    assert.equal(parsed?.displayLabel, `${name} At-Large Congressional District`);
    assert.equal(parsed?.districtNum, 0);
  }
  assert.equal(parseDistrictCode('Virgin Islands')?.stateAbbr, 'VI');
});

test('buildCsvDocument escapes commas, quotes, and formula prefixes safely', () => {
  const csv = buildCsvDocument(
    [
      { key: 'name', label: 'Name' },
      { key: 'note', label: 'Note' },
    ],
    [
      { name: 'Eli Lilly, Inc.', note: '=SUM(A1:A2)' },
      { name: 'He said "hi"', note: 'Normal' },
    ]
  );
  assert.equal(
    csv,
    'Name,Note\n"Eli Lilly, Inc.",\'=SUM(A1:A2)\n"He said ""hi""",Normal'
  );
});

test('state codes keep their capitals in campaign, legislature and place names', () => {
  // Names as the FEC, SAM.gov and SEC publish them.
  const cases: Array<[string, string]> = [
    ['FETTERMAN FOR PA', 'Fetterman for PA'],
    ['PA SENATE REPUBLICAN NOMINEE FUND 2028', 'PA Senate Republican Nominee Fund 2028'],
    ['ROGERS FOR MI SENATE REPUBLICAN NOMINEE FUND 2026', 'Rogers for MI Senate Republican Nominee Fund 2026'],
    ['ERICA 4 OK 2026', 'Erica 4 OK 2026'],
    ['MI 4TH CONGRESSIONAL DISTRICT DEMOCRATS PAC', 'MI 4th Congressional District Democrats PAC'],
    ['PORT AUTHORITY OF KANSAS CITY, MO', 'Port Authority of Kansas City, MO'],
    ['BOSTON, MA', 'Boston, MA'],
    ['CITY OF KENNETT MO', 'City of Kennett MO'],
    ['HOPE HOUSE OF NORTHWEST MI', 'Hope House of Northwest MI'],
    ['NC OH VICTORY', 'NC OH Victory'],
    ['MIA MASON FOR CONGRESS MD6', 'Mia Mason for Congress MD6'],
    ['GOODYEAR TIRE & RUBBER CO /OH/', 'Goodyear Tire & Rubber Co /OH/'],
    ['BAC LOCAL 15 MO/KS/NE', 'Bac Local 15 MO/KS/NE'],
    ['L3HARRIS TECHNOLOGIES, INC.', 'L3Harris Technologies, Inc.'],
    // The same letters as a name or a word.
    ['JASON OH', 'Jason Oh'],
    ['FIONA MA', 'Fiona Ma'],
    ['KWANG OK EVERS', 'Kwang Ok Evers'],
    ['FRIENDS OF MO BROOKS', 'Friends of Mo Brooks'],
    ['DRAFT MO FOR PRESIDENT 2020', 'Draft Mo for President 2020'],
    ['SHOW ME VICTORY FUND', 'Show Me Victory Fund'],
    ['CITIZENS FOR AL', 'Citizens for Al'],
    ['KIEWIT WATER FACILITIES SOUTH CO', 'Kiewit Water Facilities South Co.'],
    ['HI DESERT DIESEL, LLC', 'Hi Desert Diesel, LLC'],
  ];
  for (const [raw, expected] of cases) assert.equal(normalizeDisplayName(raw), expected);
});

test('a city with its postal code finds the state', () => {
  const stateOf = (text: string) => parseDistrictCode(text)?.stateAbbr ?? null;
  assert.equal(stateOf('New York, NY'), 'NY');
  assert.equal(stateOf('Virginia Beach, VA'), 'VA');
  assert.equal(stateOf('Kansas City, MO 64106'), 'MO');
  assert.equal(stateOf('Smith, Al'), null);
  assert.equal(stateOf('Kansas City'), null);
  assert.equal(stateOf('Paris, FR'), null);
});

test('a state code after a place stays in capitals, a word that only looks like one does not', () => {
  const kept = [
    ['OR SENATE REPUBLICAN NOMINEE FUND 2022', 'OR Senate Republican Nominee Fund 2022'],
    ['MI PAC', 'MI PAC'],
    ['SEIU MI STATE COUNCIL', 'SEIU MI State Council'],
    ['TRINTY HEALTH MI', 'Trinty Health MI'],
    ['NATIONAL CHURCH RESIDENCES MERCEDARIAN OF CLEVELAND OH', 'National Church Residences Mercedarian of Cleveland OH'],
    ['PRESBYTERIAN VILLAGES OF MI', 'Presbyterian Villages of MI'],
    ['NGP VII DAYTON OH LLC', 'NGP VII Dayton OH LLC'],
    ['CITY OF TROY AL', 'City of Troy AL'],
    ['GUITAR SOCIETY OF SOUTHERN OR', 'Guitar Society of Southern OR'],
  ];
  for (const [raw, shown] of kept) assert.equal(normalizeDisplayName(raw), shown);
  const words = [
    ['FINANCE COMMITTEE FOR THOMAS OH', 'Finance Committee for Thomas Oh'],
    ['MI CASITA DAY CARE CENTER INC', 'Mi Casita Day Care Center Inc.'],
    ['OH BOY INDUSTRIES LLC', 'Oh Boy Industries LLC'],
    ['LEE & OH LLC', 'Lee & Oh LLC'],
    ['YO RE MI INC', 'Yo Re Mi Inc.'],
    ['NO MO PAC', 'No Mo PAC'],
    ['COX ENTERPRISES INC ET AL', 'Cox Enterprises Inc. Et Al'],
  ];
  for (const [raw, shown] of words) assert.equal(normalizeDisplayName(raw), shown);
});

test('every version code of the Government Publishing Office is written out', () => {
  const codes = ['as', 'pap', 'rcs', 'rch', 'ris', 'cds', 'rth', 'rts', 'fph', 'lts', 'ips'];
  for (const code of codes) assert.doesNotMatch(formatBillVersionCode(code), /^[A-Z]+$/, code);
  assert.equal(formatBillVersionCode('RCS'), 'Reference change (Senate)');
});

test('OGE is an office, and also a given name', () => {
  assert.equal(normalizeDisplayName('OGE ONUBOGU'), 'Oge Onubogu');
  assert.equal(normalizeDisplayName('OGE FORM 278'), 'OGE Form 278');
});

test('a Supreme Court case against Doe names a person, and an agency lawsuit the Energy Department', () => {
  assert.equal(normalizeCaseName('CISCO SYSTEMS v. DOE', 'people'), 'Cisco Systems v. Doe');
  assert.match(normalizeCaseName('Sierra Club v. DOE'), /v\. DOE$/);
});

test('the code for how a post is filled is not part of its name', () => {
  assert.equal(cleanRoleDetail('Deputy Chief of Staff [NA]'), 'Deputy Chief of Staff');
});
