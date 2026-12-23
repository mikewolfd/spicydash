import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  mapDrugSearchRows,
  mapExecutiveOrderSearchRows,
  mapFaraSearchRows,
  mapGaoSearchRows,
  mapHearingSearchRows,
  mapMemberSearchRows,
} from './extendedSearchMappers.ts';

describe('mapMemberSearchRows', () => {
  it('reads real spicygov.members top-level name columns', () => {
    const rows = [
      {
        bioguide_id: 'S000148',
        name_official_full: 'Charles E. Schumer',
        name_first: 'Charles',
        name_last: 'Schumer',
        first_term_start: '1981-01-03',
        last_term_end: '2029-01-03',
      },
      {
        bioguide_id: 'P000197',
        name_official_full: '',
        name_first: 'Nancy',
        name_last: 'Pelosi',
        first_term_start: '1987-06-02',
        last_term_end: '2027-01-03',
      },
    ];

    const mapped = mapMemberSearchRows(rows);
    assert.equal(mapped.length, 2);
    assert.deepEqual(mapped[0], {
      bioguideId: 'S000148',
      name: 'Charles E. Schumer',
      start: '1981-01-03',
      end: '2029-01-03',
      searchText: 's000148 charles e. schumer',
    });
    assert.deepEqual(mapped[1], {
      bioguideId: 'P000197',
      name: 'Nancy Pelosi',
      start: '1987-06-02',
      end: '2027-01-03',
      searchText: 'p000197 nancy pelosi',
    });
  });

  it('ignores legacy nonexistent official_full/first/last keys', () => {
    const rows = [
      {
        bioguide_id: 'X000001',
        official_full: 'Legacy Name',
        first: 'Legacy',
        last: 'Name',
        first_term_start: '2001-01-03',
        last_term_end: '2003-01-03',
      },
    ];

    const mapped = mapMemberSearchRows(rows);
    assert.equal(mapped.length, 0);
  });
});

const drugRow = (year: number, spending: number, manufacturer = 'Overall', brand = 'Eliquis', generic = 'Apixaban') => ({
  brand_name: brand,
  generic_name: generic,
  manufacturer_name: manufacturer,
  total_spending_usd: spending,
  benefit_year: year,
  aggregation_level: manufacturer === 'Overall' ? 'all_manufacturers' : 'manufacturer',
});

describe('mapDrugSearchRows', () => {
  it('shows the newest year, not the year with the highest spending', () => {
    const [drug] = mapDrugSearchRows([drugRow(2021, 900), drugRow(2024, 400), drugRow(2023, 700)]);
    assert.equal(drug.year, '2024');
    assert.equal(drug.spending, 400);
  });

  it('uses the all-manufacturers total and never names "Overall" as a manufacturer', () => {
    const [drug] = mapDrugSearchRows([drugRow(2024, 250, 'Teva'), drugRow(2024, 400), drugRow(2024, 150, 'Other Co')]);
    assert.equal(drug.spending, 400);
    assert.equal(drug.manufacturer, '');
    assert.doesNotMatch(drug.searchText, /overall/);
    const [single] = mapDrugSearchRows([drugRow(2024, 250, 'Teva')]);
    assert.equal(single.manufacturer, 'Teva');
  });

  it('keeps two drugs apart when they share a brand name', () => {
    const drugs = mapDrugSearchRows([
      drugRow(2024, 10, 'Overall', 'Symbicort', 'Budesonide'),
      drugRow(2024, 20, 'Overall', 'Symbicort', 'Formoterol'),
    ]);
    assert.deepEqual(drugs.map((d) => d.key), ['Symbicort (Budesonide)', 'Symbicort (Formoterol)']);
  });
});

describe('mapGaoSearchRows', () => {
  it('counts the open recommendations of a report instead of showing the first status', () => {
    const row = (status: string, listedOpen: boolean, agency = 'Department of Defense') => ({
      publication_number: 'GAO-24-106198',
      publication_title: 'Weapon Systems Annual Assessment',
      publication_date: '2024-06-17',
      agency,
      status,
      listed_open: listedOpen,
    });
    const [report, ...others] = mapGaoSearchRows([
      row('Closed - Implemented', false),
      row('Open', true),
      row('Open - Partially Addressed', true, 'Department of the Navy'),
    ]);
    assert.equal(others.length, 0);
    assert.equal(report.openCount, 2);
    assert.equal(report.partlyAddressedCount, 1);
    assert.deepEqual(report.agencies, ['Department of Defense', 'Department of the Navy']);
  });
});

describe('mapHearingSearchRows', () => {
  it('lists a republished transcript once, in its newest version', () => {
    const row = (title: string, lastModified: string, packageId = 'CHRG-119hhrg65790') => ({
      package_id: packageId,
      title,
      chamber: 'HOUSE',
      congress: 119,
      held_date: '2026-02-24',
      last_modified: lastModified,
    });
    const hearings = mapHearingSearchRows([
      row('Second version', '2026-12-21T15:33:18Z'),
      row('First version', '2026-05-02T09:00:00Z'),
      row('Another hearing', '2026-05-02T09:00:00Z', 'CHRG-119hhrg66046'),
    ]);
    assert.deepEqual(hearings.map((h) => h.title), ['Second version', 'Another hearing']);
  });
});

describe('mapExecutiveOrderSearchRows', () => {
  it('lists an order once and finds it by the number of its correction', () => {
    const row = (documentNumber: string, publicationDate: string) => ({
      executive_order_number: '14388',
      document_number: documentNumber,
      title: 'Adjusting Certain Tariffs',
      president_name: 'Donald J. Trump',
      signing_date: '2026-02-20',
      publication_date: publicationDate,
    });
    const orders = mapExecutiveOrderSearchRows([row('R1-2026-03829', '2026-02-26'), row('2026-03829', '2026-02-25')]);
    assert.equal(orders.length, 1);
    assert.equal(orders[0].docNumber, '2026-03829');
    assert.match(orders[0].searchText, /r1-2026-03829/);
  });
});

describe('mapFaraSearchRows', () => {
  it('lists a client once, however many U.S. firms registered for it', () => {
    const row = (registration_number: string, principal_name: string, country: string, relationship_status: string) => ({
      registration_number, principal_name, country, relationship_status,
    });
    const mapped = mapFaraSearchRows([
      row('100', 'Embassy of Japan', 'JAPAN', 'terminated'),
      row('200', 'EMBASSY OF JAPAN', 'JAPAN', 'no_termination_reported'),
      row('300', 'Embassy of Japan', 'FRANCE', 'terminated'),
    ]);
    assert.deepEqual(
      mapped.map((m) => [m.regNum, m.country, m.registrationCount, m.ended]),
      [['100', 'Japan', 2, false], ['300', 'France', 1, true]]
    );
    assert.match(mapped[0].searchText, /100 200/);
  });
});
