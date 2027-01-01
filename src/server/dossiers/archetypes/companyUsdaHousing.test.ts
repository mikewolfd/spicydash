import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  buildCompanyUsdaHousing,
  USDA_RD_HOUSING_BY_COMPANY,
} from './companyUsdaHousing.ts';

describe('company USDA rural housing enrichment', () => {
  it('indexes only corporate borrower and non-redacted corporate management names (zero personal PII)', () => {
    const keys = USDA_RD_HOUSING_BY_COMPANY.keysOf({
      borrower_is_organization: true,
      borrower_name: 'HEARTLAND HOUSING PARTNERS LP',
      management_agent_redacted_pii: false,
      management_agent_name: 'PRAIRIE MANAGEMENT CO.',
    });
    assert.deepEqual(keys.sort(), ['org:heartland housing partners lp', 'org:prairie management company']);

    // Planted negative control: natural-person borrower and PII-redacted personal manager emit ZERO keys.
    const personalKeys = USDA_RD_HOUSING_BY_COMPANY.keysOf({
      borrower_is_organization: false,
      borrower_name: 'SCHAIBLE, GARY L',
      management_agent_redacted_pii: true,
      management_agent_name: 'TONY PUETZ',
    });
    assert.deepEqual(personalKeys, []);
    assert.equal(USDA_RD_HOUSING_BY_COMPANY.optional, true);
  });

  it('rejects undefined/null flags, whitespace-only names, and placeholder keys (N/A, UNKNOWN)', () => {
    const badRows = [
      { borrower_is_organization: undefined, borrower_name: 'ACME LLC', management_agent_redacted_pii: undefined, management_agent_name: 'BETA LLC' },
      { borrower_is_organization: null, borrower_name: 'ACME LLC', management_agent_redacted_pii: null, management_agent_name: 'BETA LLC' },
      { borrower_is_organization: true, borrower_name: '   ', management_agent_redacted_pii: false, management_agent_name: '\t\n' },
      { borrower_is_organization: true, borrower_name: 'N/A', management_agent_redacted_pii: false, management_agent_name: 'UNKNOWN' },
      { borrower_is_organization: true, borrower_name: 'None', management_agent_redacted_pii: false, management_agent_name: 'Not Available' },
    ];
    for (const row of badRows) {
      assert.deepEqual(USDA_RD_HOUSING_BY_COMPANY.keysOf(row), []);
    }
    assert.equal(buildCompanyUsdaHousing(badRows), undefined);
  });

  it('builds Section 515 and 514 table sorted by units with state links, stacking status and scope note', () => {
    const section = buildCompanyUsdaHousing(
      [
        {
          project_mfis_id: '1001', state_abbr: 'IA', city: 'AMES', project_name: 'CEDAR RIDGE APARTMENTS',
          borrower_is_organization: true, borrower_name: 'Heartland Housing Partners LP',
          management_agent_redacted_pii: false, management_agent_name: 'Other Manager LLC',
          program_type: '515', profit_type_code: 'Limited Profit', total_units: 48,
          rental_assistance_units: 36, has_stacked_lihtc: false, is_unstacked_profit_motivated: true,
        },
        {
          project_mfis_id: '1002', state_abbr: 'CA', city: 'FRESNO', project_name: 'VALLEY FARMWORKER HOMES',
          borrower_is_organization: false, borrower_name: null,
          management_agent_redacted_pii: false, management_agent_name: 'Heartland Housing Partners LP',
          program_type: '514', profit_type_code: 'Non-Profit', total_units: 72,
          rental_assistance_units: 60, has_stacked_lihtc: true, is_unstacked_profit_motivated: false,
        },
        // Planted negative control: row with neither corporate borrower nor non-redacted manager is excluded.
        {
          project_mfis_id: '1003', state_abbr: 'NE', city: 'OMAHA', project_name: 'PRIVATE HOUSE',
          borrower_is_organization: false, borrower_name: 'JANE DOE',
          management_agent_redacted_pii: true, management_agent_name: 'JOHN DOE',
          program_type: '515', total_units: 200,
        },
      ],
      { state: 'complete', count: 2, totalRows: 12381 },
      'Heartland Housing Partners LP'
    );

    assert.ok(section);
    assert.equal(section.stats[0].value, '2 properties');
    assert.equal(section.stats[0].unit, '120 units');
    const table = section.tables[0];
    assert.equal(table.id, 'corp-usda-rd-housing');
    assert.equal(table.rows.length, 2);
    assert.deepEqual(
      table.rows.map((r) => [r.cells.property, r.cells.program, r.cells.role, r.cells.units, r.cells.status]),
      [
        ['Valley Farmworker Homes', 'Section 514', 'Management agent', '72', 'Stacked LIHTC'],
        ['Cedar Ridge Apartments', 'Section 515', 'Borrower', '48', 'Unstacked profit-motivated'],
      ]
    );
    assert.deepEqual(table.rows[0].cellDestinations?.location, {
      kind: 'archetype',
      archetype: 'place-district',
      key: 'CA',
    });
    assert.match(table.scopeNote ?? '', /Matched by normalized organization name/);
    assert.match(table.scopeNote ?? '', /personal management names are withheld for privacy/i);
  });

  it('caps output at 30 properties and degrades gracefully to undefined when unpublished or empty', () => {
    assert.equal(buildCompanyUsdaHousing([], { state: 'not_loaded', reason: 'not published' }), undefined);
    const many = Array.from({ length: 35 }, (_, i) => ({
      project_mfis_id: String(i + 1),
      state_abbr: 'IA',
      city: 'BOONE',
      project_name: `Property ${i + 1}`,
      borrower_is_organization: true,
      borrower_name: 'Big Rural Housing LLC',
      management_agent_redacted_pii: true,
      program_type: '515',
      total_units: 10 + i,
      rental_assistance_units: 5,
      has_stacked_lihtc: false,
      is_unstacked_profit_motivated: false,
    }));
    const section = buildCompanyUsdaHousing(many, undefined, 'Big Rural Housing LLC');
    assert.ok(section);
    assert.equal(section.tables[0].totalMatches, 35);
    assert.equal(section.tables[0].rows.length, 30);
    assert.match(section.tables[0].scopeNote ?? '', /Showing the 30 largest of 35 properties/);
  });
});
