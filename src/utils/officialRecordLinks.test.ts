import assert from 'node:assert/strict';
import test from 'node:test';
import { findOfficialPage, findRecordPage, findRecordPageAtUrl, linkOfCell } from './officialRecordLinks.ts';

const shown = (page: ReturnType<typeof findRecordPage>) => page && `${page.archetype}/${page.key}`;

test('an official number opens our page, however it is written', () => {
  for (const [value, expected, hint] of [
    ['GAO-26-107738', 'gao-report/gao-26-107738'],
    ['119-senate-1-506', 'roll-call-vote/119-senate-1-506'],
    ['PN129-10 (119th Congress)', 'nomination/119-pn-129-10'],
    ['WC Docket No. 17-108', 'fcc-proceeding/17-108', 'fcc_proceedings'],
    ['26-133', 'fcc-proceeding/26-133', 'fcc_proceedings'],
    ['IF10590', 'crs-report/IF10590'],
    ['Public Law 119-21', 'bill-diff/pl-119-21'],
    ['119-21', 'bill-diff/pl-119-21', 'table3_key'],
    ['71669995', 'agency-lawsuit/71669995', 'cl_docket_id'],
  ] as const) assert.equal(shown(findRecordPage(value, hint)), expected, value);
});

test('a number that could mean something else, or that we have no page for, opens nothing', () => {
  for (const value of ['26-133', '71669995', '119-21', 'Public Law 104-1', 'PN5 (99th Congress)', 'R2D2', 'FCC 17-166', 'Smith']) {
    assert.equal(findRecordPage(value), undefined, value);
  }
  assert.equal(findRecordPage('FCC 17-166', 'fcc_filings'), undefined, 'this numbers a document, not a proceeding');
});

test('an address on an official site opens our page of the same record', () => {
  for (const [url, expected] of [
    ['https://www.gao.gov/products/gao-26-107738', 'gao-report/gao-26-107738'],
    ['https://www.congress.gov/crs-product/IF10590', 'crs-report/IF10590'],
    ['https://www.congress.gov/bill/119th-congress/house-bill/1', 'bill-diff/119-hr-1'],
    ['https://www.congress.gov/bill/119th-congress/house-bill/1/text', undefined],
    ['https://example.org/products/gao-26-107738', undefined],
  ] as const) assert.equal(shown(findRecordPageAtUrl(url)), expected, url);
});

test('a page that we do not have offers the official one', () => {
  assert.equal(findOfficialPage('gao-report', 'gao-99-1')?.url, 'https://www.gao.gov/products/gao-99-1');
  assert.equal(findOfficialPage('nomination', '119-pn-129-10')?.url, 'https://www.congress.gov/nomination/119th-congress/129');
  assert.equal(findOfficialPage('agency-lawsuit', 'not a number'), undefined);
});

test('a cell whose link is an official address of one of our records opens our page', () => {
  const col = { key: 'report', label: 'Report' };
  const cell = linkOfCell({ id: 'a', cells: { report: 'Audit' }, cellHrefs: { report: { url: 'https://www.gao.gov/products/gao-26-1', label: 'Open' } } }, col, false);
  assert.deepEqual(cell.destination, { kind: 'archetype', archetype: 'gao-report', key: 'gao-26-1' });
  assert.deepEqual(linkOfCell({ id: 'a', cells: { report: 'Audit' } }, col, false), {});
});
