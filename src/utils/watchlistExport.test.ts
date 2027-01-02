import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { findWatchlist } from '../data/watchlists.ts';
import {
  buildWatchlistCsv,
  buildWatchlistRssXml,
  buildWatchlistWeeklyBrief,
  type WatchlistItem,
} from './watchlistExport.ts';

const SAMPLE_ITEMS: WatchlistItem[] = [
  {
    id: 'CMS-2026-0010',
    tab: 'comments',
    title: 'Hospital Outpatient & Physician Fee Rule <2027>',
    agency: 'CMS',
    date: '2027-02-15',
    status: 'Closes in 44d',
    ageDays: 44,
    url: 'https://www.regulations.gov/docket/CMS-2026-0010',
  },
  {
    id: '0938-AV99',
    tab: 'oira',
    title: 'Medicare Advantage Rate Notice',
    agency: 'CMS',
    date: '2026-11-01',
    status: 'Under review',
    ageDays: 62,
    url: 'https://www.reginfo.gov/public/do/eAgendaViewRule?RIN=0938-AV99',
  },
];

describe('watchlistExport (ss-ht23)', () => {
  it('generates valid escaped RSS 2.0 XML, CSV, and Weekly Brief text', () => {
    const cms = findWatchlist('agency', 'cms');
    assert.ok(cms);
    const permalink = 'https://govdataatlas.com/#/agency/cms/watch';
    const brief = buildWatchlistWeeklyBrief(cms, SAMPLE_ITEMS, permalink, '2027-01-02');
    assert.match(brief, /CMS Regulatory Watchlist/);
    assert.match(brief, /Open for public comment \(1\)/);
    assert.match(brief, /62d pending/);

    const csv = buildWatchlistCsv(SAMPLE_ITEMS);
    assert.match(csv, /Open for public comment/);
    assert.match(csv, /CMS-2026-0010/);

    const rss = buildWatchlistRssXml(cms, SAMPLE_ITEMS, permalink);
    assert.match(rss, /<rss version="2.0">/);
    assert.match(rss, /&amp; Physician Fee Rule &lt;2027&gt;/);
    assert.doesNotMatch(rss, /<2027>/);
  });
});
