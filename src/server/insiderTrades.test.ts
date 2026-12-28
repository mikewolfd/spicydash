import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { buildInsiderTrades } from './dossiers/archetypes/companyInsiderTrades.ts';
import { transformInsiderTradeRows } from './explorers/datasets/insiderTradesExplorer.ts';
import { collectInsiderTrades, describeInsiderTrade } from './insiderTrades.ts';

const trade = (over: Record<string, unknown> = {}) => ({
  issuer_cik: '0000320193',
  accession: '0000320193-26-000001',
  filing_date: '2026-05-04',
  trade_date: '2026-05-01',
  trade_code: 'S',
  shares: 100,
  price_per_share: 200,
  price_may_be_per_depositary_share: false,
  shares_owned_after: 500,
  ownership: 'D',
  nature_of_ownership: null,
  is_planned_10b5_1: null,
  is_restated: false,
  owner_cik: '1',
  owner_name: 'SMITH JANE',
  owner_relationship: 'Officer',
  owner_title: 'CFO',
  owner_count: 1,
  ...over,
});

describe('insider trades', () => {
  it('adds up the lines of one sale and leaves out grants and corrected rows', () => {
    const trades = collectInsiderTrades([
      trade({ is_planned_10b5_1: true }),
      trade({ shares: 50, price_per_share: 210 }),
      trade({ trade_code: 'A' }),
      trade({ is_restated: true }),
    ]);
    assert.equal(trades.length, 1);
    assert.deepEqual(describeInsiderTrade(trades[0]), {
      who: 'Smith Jane', role: 'CFO', action: 'Sold, planned in advance', shares: '150', value: '$30.5K',
    });
    assert.equal(trades[0].url, 'https://www.sec.gov/Archives/edgar/data/320193/000032019326000001/0000320193-26-000001-index.htm');
  });

  it('shows no value when the price is a total, or is for a depositary share', () => {
    const value = (over: Record<string, unknown>) => collectInsiderTrades([trade(over)])[0].value;
    assert.equal(value({ price_per_share: 29_326_030, shares: 100_149_060 }), null);
    assert.equal(value({ price_per_share: 3.45, shares: 2_501_582_400, price_may_be_per_depositary_share: true }), null);
    assert.equal(value({ price_per_share: 0 }), null);
    // A price in the report that is 95 times what other insiders of the company got.
    const others = [40, 42, 44].map((price_per_share, i) => trade({ accession: `0000000002-26-00000${i}`, trade_code: 'F', price_per_share }));
    assert.equal(collectInsiderTrades([...others, trade({ price_per_share: 4015, shares: 35_856 })])[0].value, null);
    assert.equal(collectInsiderTrades([...others, trade({ price_per_share: 43 })])[0].value, 4_300);
    // Shares and price can be the same number by chance.
    const near = [780, 810].map((price_per_share, i) => trade({ accession: `0000000003-26-00000${i}`, trade_code: 'F', price_per_share }));
    assert.equal(collectInsiderTrades([...near, trade({ price_per_share: 800, shares: 800 })])[0].value, 640_000);
    // Berkshire Hathaway's Class A shares really cost this much.
    assert.equal(value({ price_per_share: 700_000, shares: 2 }), 1_400_000);
  });

  it('counts a trade that two large owners report separately once, but not the trades of two officers', () => {
    const fund = { owner_relationship: 'TenPercentOwner', owner_title: null };
    const pair = collectInsiderTrades([
      trade({ ...fund, accession: '0000000001-26-000001', owner_name: 'Fund LP' }),
      trade({ ...fund, accession: '0000000001-26-000002', owner_cik: '2', owner_name: 'Fund GP LLC' }),
    ]);
    const apart = collectInsiderTrades([
      trade({ ...fund, accession: '0000000001-26-000001', owner_name: 'Fund LP', shares_owned_after: 5 }),
      trade({ ...fund, accession: '0000000001-26-000002', owner_cik: '2', owner_name: 'Other Fund', shares_owned_after: 900 }),
    ]);
    assert.equal(apart.length, 2);
    assert.deepEqual(pair.map((t) => describeInsiderTrade(t).who), ['Fund LP and 1 other']);
    assert.equal(collectInsiderTrades([trade(), trade({ accession: '0000000001-26-000003', owner_cik: '3' })]).length, 2);
  });

  it('counts a trade once when others report it through a fund, a spouse or a trust', () => {
    const count = (first: Record<string, unknown>, second: Record<string, unknown>) =>
      collectInsiderTrades([
        trade({ accession: '0000000001-26-000001', owner_cik: '1', ...first }),
        trade({ accession: '0000000001-26-000002', owner_cik: '2', ...second }),
      ]).length;
    const director = { owner_relationship: 'Director', ownership: 'I', nature_of_ownership: 'See footnote' };
    assert.equal(count(director, director), 1);
    // The company pays each director the same number of shares.
    assert.equal(count({}, { ...director, shares_owned_after: 90 }), 2);
    // The fund's report has a line for each holder, and its manager's report has one for all.
    const fund = { accession: '0000000001-26-000001', owner_cik: '1' };
    const byHolder = collectInsiderTrades([
      trade({ ...fund, shares: 60, shares_owned_after: 600 }),
      trade({ ...fund, shares: 40, shares_owned_after: 400 }),
      trade({ ...director, accession: '0000000001-26-000002', owner_cik: '2', shares_owned_after: 1000 }),
    ]);
    assert.equal(byHolder.length, 1);
    // Both sold all they had.
    assert.equal(count({ ...director, shares_owned_after: 0 }, { ...director, shares_owned_after: 0 }), 1);
    assert.equal(
      count({ ...director, shares_owned_after: 0 }, { ...director, shares_owned_after: 0, nature_of_ownership: 'By trust' }),
      2
    );
    // Shares in each one's own name are two trades, even when a shared plan sells the same odd number for both.
    assert.equal(count({ shares: 90_631 }, { shares: 90_631 }), 2);
  });

  it('names one person who reports a trade twice only once', () => {
    const [only, ...rest] = collectInsiderTrades([trade(), trade({ accession: '0000320193-26-000002' })]);
    assert.deepEqual([describeInsiderTrade(only).who, rest.length], ['Smith Jane', 0]);
  });

  it('puts the newest trades and both counts on the company page, and nothing when there are none', () => {
    const section = buildInsiderTrades([
      trade(),
      trade({ accession: '0000320193-26-000009', trade_date: '2026-06-01', trade_code: 'P' }),
    ]);
    assert.equal(section?.stats[0].value, '1 purchase, 1 sale');
    assert.deepEqual(section?.tables[0].rows.map((r) => r.cells.action), ['Bought', 'Sold']);
    assert.equal(buildInsiderTrades([trade({ trade_code: 'F' })]), undefined);
  });

  it('lists only trades with a value on the dashboard, with the name the company gave the SEC', () => {
    const rows = transformInsiderTradeRows(
      collectInsiderTrades([trade(), trade({ accession: '0000320193-26-000002', price_per_share: null })]),
      { orgIdByExternalId: new Map(), orgMetaById: new Map() },
      new Map([['0000320193', 'APPLE INC']])
    );
    assert.deepEqual(rows.map((r) => [r.cells.issuer, r._filterVal]), [['Apple Inc.', 'Sold']]);
  });
});
