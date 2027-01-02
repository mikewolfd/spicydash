import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { cleanup, fireEvent, render, waitFor } from '@testing-library/react';
import { installTestDom, uninstallTestDom } from '../../test/domSetup.ts';
import type { DirectoryEntityItem, EntityDossier, SixDegreesSearchResult } from '../../types/spicyEntities.ts';
import { EntityDossierView } from './EntityDossierView.tsx';
import { EntityNameBox } from './EntityNameBox.tsx';
import { EntityProfile } from './EntityProfile.tsx';
import { EntityProfileHeader } from './EntityProfileHeader.tsx';
import { ListedConnectionRow } from './ListedConnectionRow.tsx';
import { ReceiptChain } from './ReceiptChain.tsx';

const BASE_DOSSIER: EntityDossier = {
  found: true,
  requestedEntityId: 'org:haokun',
  resolvedEntityId: 'org:haokun',
  canonicalName: 'China Haokun Energy Limited',
  entityKind: 'organization',
  isTier2Ref: true,
  resolution: { status: 'canonical', redirectedFrom: [], redirectReason: null, splitSuccessors: [] },
  crosswalk: [
    { system: 'ofac_uid', label: 'OFAC SDN UID', value: '45123' },
    { system: 'lei', label: 'GLEIF LEI', value: 'SAMPLE-LEI-000000001' },
  ],
  ownershipTree: { parents: [], subsidiaries: [] },
  relationships: {
    ofac_sanctions: [
      {
        counterpartyId: 'gov:ofac',
        counterpartyName: 'OFAC',
        counterpartyKind: 'government_unit',
        family: 'sanctions_exclusions',
        relationshipType: 'ofac_related_to',
        direction: 'outgoing',
        validFrom: '2025-01-10',
        validThrough: null,
        isCurrent: true,
        assumedOpen: false,
        conflict: false,
        episodeCount: 1,
        datePrecision: 'exact_day',
        roleDetail: 'List: SDN, Program: RUSSIA-EO14024',
        assertedBy: 'treasury:ofac',
      },
    ],
    lobbying_domestic: [
      {
        counterpartyId: 'gov:dea',
        counterpartyName: 'Drug Enforcement Administration',
        counterpartyKind: 'government_unit',
        family: 'lobbying_fara',
        relationshipType: 'lobbied_agency',
        direction: 'outgoing',
        validFrom: '2024-01-01',
        validThrough: '2024-12-31',
        isCurrent: true,
        assumedOpen: false,
        conflict: false,
        episodeCount: 1,
        datePrecision: 'exact_day',
        roleDetail: 'American Academy of Physician Associates',
        assertedBy: 'senate:lda',
      },
      {
        counterpartyId: 'gov:dea',
        counterpartyName: 'Drug Enforcement Administration',
        counterpartyKind: 'government_unit',
        family: 'lobbying_fara',
        relationshipType: 'lobbied_agency',
        direction: 'outgoing',
        validFrom: '2024-01-01',
        validThrough: '2024-12-31',
        isCurrent: true,
        assumedOpen: false,
        conflict: false,
        episodeCount: 1,
        datePrecision: 'exact_day',
        roleDetail: 'American Academy of Physician Associates',
        assertedBy: 'senate:lda',
      },
    ],
  },
  totals: { ofac_sanctions: 1, lobbying_domestic: 2 },
  hidden: { ofac_sanctions: 0, lobbying_domestic: 3 },
  undated: { lobbying_domestic: 2 },
  ended: { lobbying_domestic: 1 },
  derivedUltimateController: null,
  connectionsReleaseId: null,
  lifecycleEvents: [],
  warnings: [],
  provenance: {
    releaseId: 'seed-test',
    lockSha256: 'a'.repeat(64),
    publishedAt: '2026-12-25T00:00:00Z',
    statutoryNotice: 'Publishable only.',
  },
};

describe('Cluster 5 entity UI regressions', () => {
  let realFetch: typeof fetch;

  beforeEach(() => {
    installTestDom();
    realFetch = globalThis.fetch;
  });

  afterEach(() => {
    cleanup();
    globalThis.fetch = realFetch;
    uninstallTestDom();
  });

  it('shows verified OFAC SDN + LEI badge instead of Less certain identity and renders scope banner (ss-9kpf, ss-9nhh)', () => {
    const view = render(
      <EntityProfile
        manifest={null}
        dossier={BASE_DOSSIER}
        includeAssumedOpen={false}
        includeHistorical={false}
        isUpdating={false}
        initialEgoNetwork={null}
        initialMatches={null}
        initialNames={null}
        onToggleAssumedOpen={() => undefined}
        onToggleHistorical={() => undefined}
        onOpenSixDegrees={() => undefined}
      />
    );
    assert.ok(view.container.textContent?.includes('Verified OFAC SDN + LEI'));
    assert.ok(view.queryByText('Less certain identity') === null);
    assert.ok(view.getByText(/individuals excluded/i));
    assert.equal(view.getAllByText(/2 without end dates and 1 ended/i).length, 2);
    // Exact duplicate lobbying rows collapse to 1 rendered item.
    assert.equal(view.getAllByText(/American Academy of Physician Associates/).length, 1);
    const spellingLink = view.getByRole('link', { name: 'another spelling' });
    assert.equal(spellingLink.getAttribute('href'), '#/entities?q=China+Haokun+Energy+Limited');
  });

  it('labels expired SAM exclusions and pre-2020 Exhibit 21 subsidiaries (ss-0y7e, ss-9nhh)', () => {
    const view = render(
      <ul>
        <ListedConnectionRow
          item={{
            otherId: 'gov:va',
            otherName: 'Department of Veterans Affairs',
            relationshipType: 'excluded_by_agency',
            direction: 'outgoing',
            validFrom: '2018-01-01',
            validThrough: '2021-06-30',
            isCurrent: false,
            assumedOpen: false,
            conflict: false,
            episodeCount: 1,
            datePrecision: 'exact_day',
          }}
        />
        <ListedConnectionRow
          item={{
            otherId: 'org:chemours',
            otherName: 'Chemours',
            relationshipType: 'pudl_ex21_subsidiary_of',
            direction: 'outgoing',
            validFrom: '2016-01-01',
            validThrough: '2017-12-31',
            isCurrent: false,
            assumedOpen: false,
            conflict: false,
            episodeCount: 1,
            datePrecision: 'exact_day',
          }}
        />
      </ul>
    );
    assert.ok(view.getByText('Expired 2021-06-30'));
    assert.ok(view.getByText('Pre-2020 Exhibit 21 (2017)'));
  });

  it('renders Documented path, Lobbied Congress, non-overlapping decade badge, and empty-state retry CTA (ss-2qoi)', () => {
    let retried = false;
    const emptyResult: SixDegreesSearchResult = {
      srcEntityId: 'org:a',
      dstEntityId: 'org:b',
      found: false,
      tierUsed: null,
      hubCapUsed: 5000,
      tier1HubCap: 5000,
      tier2HubCap: 5000,
      mode: 'strict_links',
      relationshipFamilies: [],
      hubCapExplanation: 'No route within 4 steps.',
      elapsedMs: 12,
      paths: [],
    };
    const view = render(
      <ReceiptChain
        result={emptyResult}
        maxHops={4}
        manifest={null}
        canRetryAllFilters
        onRetryAllFilters={() => {
          retried = true;
        }}
      />
    );
    assert.ok(view.getByText('No connection found under current filters'));
    fireEvent.click(view.getByRole('button', { name: /Retry including undated & past filings/i }));
    assert.equal(retried, true);

    const pathResult: SixDegreesSearchResult = {
      ...emptyResult,
      found: true,
      tierUsed: 1,
      paths: [
        {
          tier: 1,
          hops: 2,
          pathWeight: 1,
          nodeIndices: [0, 1, 2],
          edgeIndices: [0, 1],
          edgeDirs: [1, 1],
          entityIds: ['org:a', 'org:b', 'gov:senate'],
          hopsDetail: [
            {
              fromEntityId: 'org:a',
              fromName: 'Alpha Corp',
              toEntityId: 'org:b',
              toName: 'Beta LLC',
              edgeIdx: 0,
              relTypeId: 0,
              relationshipType: 'employed_by',
              family: 'boards_leadership',
              direction: 1,
              flags: 0,
              assumedOpen: false,
              validFrom: '2001-01-01',
              validThrough: '2002-12-31',
              assertedBy: 'sec:edgar',
              hubClass: null,
              fromHubClass: null,
              toHubClass: null,
            },
            {
              fromEntityId: 'org:b',
              fromName: 'Beta LLC',
              toEntityId: 'gov:senate',
              toName: 'United States Senate',
              edgeIdx: 1,
              relTypeId: 1,
              relationshipType: 'lobbied_agency',
              family: 'lobbying_fara',
              direction: 1,
              flags: 1,
              assumedOpen: false,
              validFrom: '2024-01-01',
              validThrough: '2024-12-31',
              episodeCount: 4,
              assertedBy: 'senate:lda',
              hubClass: null,
              fromHubClass: null,
              toHubClass: null,
            },
          ],
        },
      ],
    };
    view.rerender(<ReceiptChain result={pathResult} maxHops={4} manifest={null} />);
    assert.ok(view.getByText('Documented path'));
    assert.ok(view.queryByText('Chain of Receipts') === null);
    assert.ok(view.getByText('Lobbied Congress'));
    assert.ok(view.getByText('Non-overlapping dates'));
  });

  it('keeps EntityProfileHeader warning badge when entity lacks LEI anchor (negative control)', () => {
    const view = render(
      <EntityProfileHeader
        dossier={{ ...BASE_DOSSIER, crosswalk: [{ system: 'ofac_uid', label: 'OFAC SDN UID', value: '45123' }] }}
        includesEnded={false}
        initialMatches={null}
        initialNames={null}
        onOpenSixDegrees={() => undefined}
      />
    );
    assert.ok(view.getByText('Less certain identity'));
    assert.ok(view.queryByText('Verified OFAC SDN + LEI') === null);
  });

  it('renders duplicate Eli Lilly suggestions with disambiguating ID hints in EntityNameBox (ss-jx1c)', async () => {
    const examples: DirectoryEntityItem[] = [
      { entityId: 'org:testcorp1', canonicalName: 'Eli Lilly & Co.', entityKind: 'organization', isTier2Ref: false, strictDegree: 400 },
      { entityId: 'ref_org:teststub2', canonicalName: 'Eli Lilly & Co.', entityKind: 'organization', isTier2Ref: true, strictDegree: 12 },
    ];
    const view = render(
      <EntityNameBox
        id="lilly-test"
        label="Name"
        value=""
        examples={examples}
        onChangeText={() => undefined}
        onChoose={() => undefined}
      />
    );
    fireEvent.focus(view.getByRole('combobox'));
    await waitFor(() => {
      assert.ok(view.getByText(/Unlinked filing · teststub/i));
      assert.ok(view.getByText(/ID testcorp/i));
    });
  });

  it('shows ranked disambiguation list instead of auto-jumping on Huawei lookup (ss-9kpf)', async () => {
    let jumpedTo = '';
    globalThis.fetch = async () => Response.json({ items: [] });
    const view = render(
      <EntityDossierView
        manifest={null}
        manifestError={null}
        entityId=""
        examples={[
          { entityId: 'org:huawei', canonicalName: 'Huawei Technologies Co., Ltd.', entityKind: 'organization', isTier2Ref: false, strictDegree: 120 },
        ]}
        onNavigateEntity={(id) => {
          jumpedTo = id;
        }}
        onOpenSixDegrees={() => undefined}
      />
    );
    assert.equal(jumpedTo, '');
    assert.ok(view.getByText('Huawei Technologies Co., Ltd.'));
  });
});
