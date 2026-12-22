import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { CANONICAL_EXPLORER_REGISTRY } from './canonicalExplorerRegistry.ts';
import { transformHouseTradeExplorerRows } from './datasets/threeBranchTradingExplorer.ts';
import { transformFaraPrincipalExplorerRows } from './datasets/foreignFootprintExplorer.ts';
import { transformCongressBillsCatalog } from './datasets/billDiffsExplorer.ts';
import { transformPartDExplorerRows } from './datasets/healthcareExplorer.ts';
import { transformJudicialGiftRows } from './datasets/judicialRecusalExplorer.ts';
import {
  readExplorerLookupRows,
  readExplorerSliceRows,
  type ExplorerLoaderContext,
} from './explorerCore.ts';
import { getExplorerEntityLookup } from './explorerEntityLinking.ts';
import { buildCsrGraphIndex } from '../../utils/csrGraphIndex.ts';
import type { MultiCatalogDataCache, OrgEntityMeta } from '../graph/graphTypes.ts';
import type { Person } from '../directory.ts';

describe('Batch 1 explorer correctness (H2, H6, H10, H12, H14)', () => {
  it('H2: transformHouseTradeExplorerRows sorts MM/DD/YYYY as ISO dates and disambiguates member by state/district/service dates', () => {
    const peopleById = new Map<string, Person>([
      [
        'C000640',
        {
          id: 'C000640',
          bioguide: 'C000640',
          name: 'Michael Collins',
          role: 'member_of_congress',
          terms: [{ chamber: 'house', state: 'GA', district: 8, party: '', start: '1993-01-05', end: '2005-01-03' }],
        } as unknown as Person,
      ],
      [
        'W000238',
        {
          id: 'W000238',
          bioguide: 'W000238',
          name: 'Daniel Webster',
          role: 'member_of_congress',
          terms: [{ chamber: 'senate', state: 'NH', district: null, party: '', start: '1845-03-04', end: '1850-07-22' }],
        } as unknown as Person,
      ],
    ]);
    const multi = {
      orgMetaById: new Map(),
      agencyByOrg: new Map(),
      edgeCountByEntityId: new Map(),
      people: { byId: peopleById },
      csrIndex: buildCsrGraphIndex([]),
      edges: [],
    } as unknown as MultiCatalogDataCache;

    const lookup = getExplorerEntityLookup(multi);
    const rows = transformHouseTradeExplorerRows(
      [
        { transaction_id: 't1', report_id: 'r1', asset_raw: 'AAPL', action_raw: 'P', transaction_date_raw: '12/31/2025' },
        { transaction_id: 't2', report_id: 'r2', asset_raw: 'MSFT', action_raw: 'P', transaction_date_raw: '01/15/2026' },
      ],
      [
        { report_id: 'r1', filer_name_raw: 'Hon. Michael A. Collins', state_district_raw: 'GA10' },
        { report_id: 'r2', filer_name_raw: 'Hon. Daniel Webster', state_district_raw: 'FL11' },
      ],
      lookup
    );
    assert.equal(rows[0].id, 'h-tx-t2');
    assert.equal(rows[0].cells.date, '2026-01-15');
    assert.equal(rows[0].cellDestinations?.filer, undefined);
    assert.equal(rows[1].cellDestinations?.filer, undefined);
  });

  it('H6: canonicalExplorerRegistry does not label private individuals as "Flagged former officials"', () => {
    const entry = CANONICAL_EXPLORER_REGISTRY['former-officials-and-data-flags'];
    assert.ok(entry);
    const src = readFileSync('src/server/explorers/canonicalExplorerRegistry.ts', 'utf8');
    assert.equal(src.includes('Flagged former officials'), false);
  });

  it('H10: transformFaraPrincipalExplorerRows does not label missing termination_date as "Active"', () => {
    const rows = transformFaraPrincipalExplorerRows(
      [{ registration_number: '6492', principal_name: 'China National Tourist office NY', country: 'CHINA', registration_date: '2018-01-01', termination_date: '' }],
      [{ registration_number: '6492', registrant_name: 'Example Firm' }]
    );
    assert.notEqual(rows[0].cells.status, 'Active');
    assert.equal(rows[0].cellDestinations?.principal?.kind, 'archetype');
    if (rows[0].cellDestinations?.principal?.kind === 'archetype') {
      assert.equal(rows[0].cellDestinations.principal.key, '6492::China National Tourist office NY');
    }
  });

  it('H12: explorerEntityLinking.resolveCompany refuses first-word matches like Epic Pharma -> Epic Medical', () => {
    const orgs = new Map<string, OrgEntityMeta>([
      ['org:epic-med', { orgId: 'org:epic-med', canonicalName: 'Epic Medical Inc.', orgKind: 'sec_registrant', secCik: '0001' } as OrgEntityMeta],
      ['org:vertex-inc', { orgId: 'org:vertex-inc', canonicalName: 'Vertex Inc.', orgKind: 'sec_registrant', secCik: '0002' } as OrgEntityMeta],
    ]);
    const multi = {
      orgMetaById: orgs,
      agencyByOrg: new Map(),
      edgeCountByEntityId: new Map(),
      people: { byId: new Map() },
      csrIndex: buildCsrGraphIndex([]),
      edges: [],
    } as unknown as MultiCatalogDataCache;

    const lookup = getExplorerEntityLookup(multi);
    assert.equal(lookup.resolveCompany('Epic Pharma LLC'), undefined);
    assert.equal(lookup.resolveCompany('Vertex Pharmaceuticals'), undefined);
  });

  it('H14: healthcareExplorer shows "Not reported" for 0 patients and judicialRecusalExplorer shows "Unreadable in source" for OCR garbage', () => {
    const drugs = transformPartDExplorerRows([
      { brand_name: 'TestDrug', generic_name: 'GenDrug', manufacturer_name: 'Pharma Co', total_spending_usd: 39_970_000, beneficiaries: 0, benefit_year: '2023' },
    ]);
    assert.equal(drugs[0].cells.beneficiaries, 'Not reported');

    const gifts = transformJudicialGiftRows(
      [
        { gift_id: 'g1', financial_disclosure_id: 'd1', source: 'Host A', description: 'Dinner', value: 'rn' },
        { gift_id: 'g2', financial_disclosure_id: 'd1', source: 'Host B', description: 'Book', value: 'SIMS 00' },
        { gift_id: 'g3', financial_disclosure_id: 'd1', source: 'Host C', description: 'Watch', value: '$ 365.00' },
      ],
      [{ financial_disclosure_id: 'd1', person_id: 'p1', year: '2023' }],
      [{ person_id: 'p1', fjc_id: '1234', name_first: 'Jane', name_last: 'Doe' }]
    );
    const byId = Object.fromEntries(gifts.map((g) => [g.id, g.cells.value]));
    assert.equal(byId['j-gift-g1'], 'Unreadable in source');
    assert.equal(byId['j-gift-g2'], 'Unreadable in source');
    assert.equal(byId['j-gift-g3'], '$ 365.00');
  });

  it('counts a bill found in both source tables once', () => {
    const result = transformCongressBillsCatalog(
      [
        { bill_id: '119-hr-1', subjects: ['Taxation'] },
        { bill_id: '119-hr-2', subjects: ['Health'] },
        { bill_id: '119-hr-2', subjects: ['Health'] },
      ],
      [
        { bill_id: '119-hr-1', title: 'First Act', congress: 119 },
        { bill_id: '119-s-9', title: 'Ninth Act', congress: 119 },
      ],
      undefined,
      undefined
    );
    assert.equal(result.scannedBills, 3);
    assert.equal(result.matchedTotal, 3);
    assert.equal(result.filterOptions[0]?.count, 3);
  });

  it('a failed main table fails the request, and a failed lookup is recorded', async (t) => {
    t.mock.method(console, 'warn', () => undefined);
    const manifest = {
      releaseId: 'rel-1',
      byTableName: {},
      tableRowCounts: {},
    } as unknown as ExplorerLoaderContext['manifest'];
    const ctx = { manifest, missingLookups: new Set<string>() };

    await assert.rejects(readExplorerSliceRows(manifest, 'house_trades', ['ticker']));
    assert.deepEqual(await readExplorerLookupRows(ctx, 'people_directory', ['name']), []);
    assert.deepEqual([...ctx.missingLookups], ['people_directory']);
  });
});
