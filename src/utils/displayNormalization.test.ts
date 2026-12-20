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
  formatRelationshipDateContext,
  formatSecReportedValue,
  formatStockAction,
} from './civicLabelFormatters.ts';
import {
  parseDistrictCode,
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

test('formatRelationshipDateContext adds clear citizen labels by relationship type', () => {
  assert.equal(
    formatRelationshipDateContext({
      relationshipType: 'former_official_of',
      validFrom: '2021-01-01',
    }),
    'Filed 2021'
  );
  assert.equal(
    formatRelationshipDateContext({
      relationshipType: 'committee_member',
      validFrom: '1999-01-01',
      validThrough: '2001-01-01',
    }),
    'Served 1999–2001'
  );
  assert.equal(
    formatRelationshipDateContext({
      relationshipType: 'testified_representing',
      validFrom: '2023-05-14',
    }),
    'Hearing 2023-05-14'
  );
  assert.equal(
    formatRelationshipDateContext({
      relationshipType: 'committee_member',
      validFrom: '2023-01-03',
      isCurrent: true,
    }),
    'Serving since 2023-01-03'
  );
});

test('cleanRoleDetail removes noisy stray first names and opaque hashes while keeping real roles', () => {
  assert.equal(cleanRoleDetail('Kathleen', 'Kathleen Abernathy'), '');
  assert.equal(cleanRoleDetail('Kathleen'), '');
  assert.equal(cleanRoleDetail('a1b2c3d4e5f607'), '');
  assert.equal(cleanRoleDetail('CHIEF OF STAFF, WIRELESS BUREAU'), 'Chief of Staff, Wireless Bureau');
  assert.equal(cleanRoleDetail('Commissioner'), 'Commissioner');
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
