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

test('titles and card text are written once, and planning notes are not sent', () => {
  for (const d of [...DASHBOARD_DIRECTORY_30, ...DASHBOARD_DIRECTORY_26]) {
    const entry = getDashboardCatalogEntry(d.id)!;
    assert.equal(d.title, entry.title);
    assert.equal(d.cardSummary, entry.cardSummary);
    assert.equal('taskId' in d || 'servingTable' in d, false, d.id);
  }
});
