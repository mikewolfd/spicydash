import assert from 'node:assert/strict';
import test from 'node:test';
import {
  DASHBOARD_CATALOG_26,
  DASHBOARD_DIRECTORY_26,
  DASHBOARD_DIRECTORY_30,
  getDashboardCatalogEntry,
} from '../data/dashboardDirectory.ts';

const cardText = (slug: string) => getDashboardCatalogEntry(slug)!.cardSummary;

test('dashboard cards promise only what the page holds', () => {
  assert.doesNotMatch(cardText('awards-and-leases'), /contracts/i);
  assert.match(cardText('awards-and-leases'), /partial/i);
  assert.doesNotMatch(cardText('clinician-industry-payments'), /teaching hospitals/i);
  assert.doesNotMatch(cardText('lobbying-and-outside-spending'), /industries/i);
  assert.doesNotMatch(cardText('agency-court-challenges'), /heaviest/i);
  assert.doesNotMatch(cardText('bankruptcy-filings'), /search|named/i);
  assert.match(cardText('bankruptcy-filings'), /sample/i);
  for (const part of [/House/, /member office/, /Senate/, /committees/]) {
    assert.match(cardText('house-office-spending'), part);
  }
});

test('no dashboard card carries a typed-in record count', () => {
  for (const entry of DASHBOARD_CATALOG_26) {
    const withoutYears = `${entry.title} ${entry.cardSummary}`.replace(/\b(?:19|20)\d{2}\b/g, '');
    assert.doesNotMatch(withoutYears, /\b\d[\d,]+\b/, entry.slug);
  }
});

test('published titles and card text come from the catalog, and planning notes are not sent', () => {
  for (const d of DASHBOARD_DIRECTORY_26) assert.equal(d.title, getDashboardCatalogEntry(d.id)!.title);
  for (const d of [...DASHBOARD_DIRECTORY_30, ...DASHBOARD_DIRECTORY_26]) {
    assert.equal(d.cardSummary, getDashboardCatalogEntry(d.id)!.cardSummary);
    assert.equal('taskId' in d || 'servingTable' in d, false, d.id);
  }
});

test('the two parts of one dashboard have different names, so a notice can say which is missing', () => {
  const titleById = new Map(DASHBOARD_DIRECTORY_30.map((d) => [d.id, d.title]));
  for (const entry of DASHBOARD_CATALOG_26) {
    const titles = entry.legacyIds.map((id) => titleById.get(id));
    assert.equal(new Set(titles).size, titles.length, entry.slug);
    if (titles.length > 1) assert.ok(!titles.includes(entry.title), entry.slug);
  }
});
