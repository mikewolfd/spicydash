import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { buildBillCosponsors } from './billCosponsors.ts';
import { buildBillTextVersions, versionDay } from './billTextVersions.ts';

describe('cosponsors on a bill page', () => {
  const person = (cosponsor_index: bigint, full_name: string, party: string, row: Record<string, unknown> = {}) => ({
    bill_id: '118-hr-82', cosponsor_index, bioguide_id: `X00000${cosponsor_index}`, full_name, party, state: 'VA', district: '7',
    sponsorship_date: '2023-01-09', is_original: false, sponsorship_withdrawn_date: null, ...row,
  });
  const rows = [
    person(10n, 'Rep. Bera, Ami [D-CA-6]', 'D', { state: 'CA', district: '6' }),
    person(0n, 'Rep. Spanberger, Abigail Davis [D-VA-7]', 'D', { is_original: true }),
    person(2n, 'Sen. Collins, Susan M. [R-ME]', 'R', { state: 'ME', district: null, sponsorship_withdrawn_date: '2024-07-08' }),
  ];
  const { stat, table } = buildBillCosponsors(rows, { state: 'complete', count: 3 }, 3);

  it('names members in the order they joined and links each one', () => {
    assert.deepEqual(table?.rows.map((r) => r.cells.name), ['Spanberger, Abigail Davis', 'Collins, Susan M.', 'Bera, Ami']);
    assert.deepEqual(table?.rows.map((r) => r.cells.seat), ['VA-07', 'ME', 'CA-06']);
    assert.deepEqual(table?.rows[0].cellDestinations?.name, { kind: 'archetype', archetype: 'member-of-congress', key: 'X000000' });
  });

  it('leaves members who withdrew out of the count but keeps them in the list', () => {
    assert.equal(stat.value, '2');
    assert.equal(stat.scopeNote, '2 Democrats. 1 withdrew');
    assert.equal(table?.rows[1].cellSubtext?.joined, 'Withdrew 2024-07-08');
  });

  it('reads the Resident Commissioner title and the Libertarian party', () => {
    const built = buildBillCosponsors(
      [person(0n, 'Rescom. Hernández, Pablo Jose [D-PR-At Large]', 'D'), person(1n, 'Rep. Amash, Justin [L-MI-3]', 'L')],
      { state: 'complete', count: 2 },
      2
    );
    assert.equal(built.table?.rows[0].cells.name, 'Hernández, Pablo Jose');
    assert.equal(built.table?.rows[1].cells.party, 'Libertarian');
    assert.equal(built.stat.scopeNote, '1 Democrat, 1 Libertarian');
  });

  it('uses the count on the bill when no names are listed, and never turns a gap into zero', () => {
    assert.equal(buildBillCosponsors([], { state: 'not_covered', reason: 'Too old' }, 57).stat.value, '57');
    assert.equal(buildBillCosponsors([], { state: 'not_covered', reason: 'Too old' }, null).stat.value, 'Not covered');
    assert.equal(buildBillCosponsors([], { state: 'confirmed_empty' }, null).stat.value, 'Not reported');
    assert.equal(buildBillCosponsors([], { state: 'confirmed_empty' }, 0).stat.value, '0');
  });
});

describe('text versions on a bill page', () => {
  const version = (version_code: string, version_date: string | null, row: Record<string, unknown> = {}) => ({
    bill_id: '119-hr-1', version_code, version_date, package_id: null, section_count: null, kind: 'full_text', ...row,
  });
  const rows = [
    version('reported-in-house', '2025-05-20T04:00:00Z', { package_id: 'BILLS-119hr1rh', section_count: 1309n }),
    version('engrossed-amendment-senate', '2025-07-01T04:00:00Z', { kind: 'procedural_amendments' }),
    version('enrolled-bill', null),
    version('public-law', '2025-07-05T03:59:59Z'),
  ];

  it('puts the law and the undated final bill first', () => {
    const { table, stat } = buildBillTextVersions(rows, { state: 'complete', count: 4 }, null, '2026-12-22');
    assert.deepEqual(table?.rows.map((r) => r.cells.title), ['Public law', 'Enrolled bill', 'Engrossed amendment (Senate)', 'Reported (House)']);
    assert.equal(table?.rows[1].cells.date, 'Not reported');
    assert.equal(table?.rows[2].cells.what, 'Changes only, not the full bill');
    assert.equal(table?.rows[3].cellHrefs?.title.url, 'https://www.govinfo.gov/app/details/BILLS-119hr1rh');
    assert.equal(stat.scopeNote, 'Latest: Public law');
  });

  it('dates a law by the day it was signed, and treats a private law as a law', () => {
    const { table, stat } = buildBillTextVersions(
      [version('enrolled-bill', null), version('private-law', '2025-01-05T04:59:59Z')],
      { state: 'complete', count: 2 },
      '2025-01-05',
      '2026-12-22'
    );
    assert.deepEqual(table?.rows.map((r) => [r.cells.title, r.cells.date]), [['Private law', '2025-01-05'], ['Enrolled bill', 'Not reported']]);
    assert.equal(stat.scopeNote, 'Latest: Private law');
  });

  it('reads the day in Eastern time and does not repeat a date in the future', () => {
    assert.equal(versionDay('2025-07-05T03:59:59Z'), '2025-07-04');
    assert.equal(versionDay('2025-01-03T05:00:00Z'), '2025-01-03');
    assert.equal(versionDay('2025-01-03T00:00:00Z'), '2025-01-03');
    assert.equal(versionDay('2006-06-07'), '2006-06-07');
    const { table } = buildBillTextVersions([version('introduced-in-senate', '2066-06-07')], { state: 'complete', count: 1 }, null, '2026-12-22');
    assert.equal(table?.rows[0].cells.date, 'Unclear in source');
  });
});
