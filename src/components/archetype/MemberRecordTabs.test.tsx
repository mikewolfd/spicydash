import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it } from 'node:test';
import type { LiveArchetypeDossier } from '../../types/entities';
import { installTestDom, mockJsonResponse, uninstallTestDom } from '../../test/domSetup';

const originalFetch = globalThis.fetch;

function makeSchumerDossier(overrides: Partial<LiveArchetypeDossier> = {}): LiveArchetypeDossier {
  return {
    archetype: 'member-of-congress',
    archetypeLabel: 'Member of Congress',
    engineGroup: 'people',
    key: 'S000148',
    title: 'Charles E. Schumer',
    subtitle: 'U.S. Senator · Democrat · NY · in Congress 1981–present',
    catalogSources: ['spicygov'],
    servingTable: 'members',
    rollupMode: 'legal',
    supportsParentRollup: false,
    inConnectionGraph: false,
    conflictCount: 0,
    asOfDate: '2026-12-24',
    plainSummary: 'Charles E. Schumer (Democrat), NY, has 14 terms in Congress on record (1981–present).',
    whyItMatters: 'Brings together a member’s voting record, sponsored bills, terms, scorecards and stock trade reports.',
    identifiersHeading: 'Member record',
    identifiers: [
      { label: 'Bioguide ID', value: 'S000148', system: 'congress_gov', href: 'https://www.congress.gov/member/S000148' },
      { label: 'Party', value: 'Democrat', system: 'plain' },
      { label: 'State', value: 'NY', system: 'plain' },
      // Planted legacy stale House ID to verify Official-view firewall catches cached payloads too
      { label: 'FEC candidate ID', value: 'H0NY16010', system: 'fec_candidate' },
    ],
    stats: [
      { label: 'Terms served', value: '14', unit: 'terms', plainNote: 'Senate terms last six years.', stafferNote: 'member_terms' },
      { label: 'Current committee assignments', value: '2', plainNote: 'Committee seats held.', stafferNote: 'committee_member:current' },
      { label: 'Sponsored bills', value: '911', unit: 'bills', plainNote: 'Primary sponsor.', stafferNote: 'congress_bills' },
      // Planted legacy inline campaign stat
      { label: 'Campaign money raised', value: '$1.16M', plainNote: 'Raised by campaign.', stafferNote: 'fec_financial_profiles' },
    ],
    relationships: [
      {
        key: 'rel-cmte',
        relationshipType: 'committee_member',
        subjectId: 'S000148',
        subjectLabel: 'Charles E. Schumer',
        subjectKind: 'person',
        objectId: 'SSFI00',
        objectLabel: 'Senate Finance Committee',
        objectKind: 'organization',
        isCurrent: true,
        conflict: false,
        sourceCatalog: 'congressional-tech',
      },
      {
        key: 'rel-friends',
        relationshipType: 'principal_campaign_committee',
        subjectId: 'S000148',
        subjectLabel: 'Charles E. Schumer',
        subjectKind: 'person',
        objectId: 'C00346312',
        objectLabel: 'Friends of Schumer',
        objectKind: 'organization',
        isCurrent: true,
        conflict: false,
        sourceCatalog: 'spicyentities',
      },
      {
        key: 'rel-impact',
        relationshipType: 'leadership_pac_sponsor',
        subjectId: 'S000148',
        subjectLabel: 'Charles E. Schumer',
        subjectKind: 'person',
        objectId: 'C00348607',
        objectLabel: 'Impact PAC',
        objectKind: 'organization',
        isCurrent: true,
        conflict: false,
        sourceCatalog: 'spicyentities',
      },
    ],
    tables: [
      {
        id: 'member-sponsored-bills',
        title: 'Sponsored legislation',
        subtitle: 'Bills introduced as primary sponsor.',
        sourceTable: 'congress_bills',
        columns: [{ key: 'bill', label: 'Bill' }],
        rows: [{ id: 'b1', cells: { bill: 'S. 1 (119th)' } }],
      },
      {
        id: 'member-terms',
        title: 'Congressional terms served',
        subtitle: 'Official terms served.',
        sourceTable: 'member_terms',
        columns: [{ key: 'chamber', label: 'Chamber' }],
        rows: [{ id: 't1', cells: { chamber: 'U.S. Senate' } }],
      },
      {
        id: 'member-senate-trades',
        title: 'Stock trades reported to the Senate',
        subtitle: 'Trades reported under the STOCK Act (5 U.S.C. § 13107(c)).',
        sourceTable: 'senate_disclosure_transactions',
        columns: [{ key: 'asset', label: 'Asset' }],
        rows: [{ id: 'tx1', cells: { asset: 'Example Bond' } }],
      },
      // Planted legacy inline campaign table
      {
        id: 'member-campaign-money',
        title: 'Campaign money',
        subtitle: 'Campaign totals.',
        sourceTable: 'fec_financial_profiles',
        columns: [{ key: 'committee', label: 'Committee' }],
        rows: [{ id: 'c1', cells: { committee: 'Friends of Schumer' } }],
      },
    ],
    campaignSection: {
      candidateId: 'S8NY00082',
      priorCandidateIds: ['H0NY16010'],
      candidateUrl: 'https://www.fec.gov/data/candidate/S8NY00082/',
      isPriorOffice: false,
      stats: [
        { label: 'Campaign money raised', value: '$1.16M', plainNote: '2026 election cycle.', stafferNote: 'fec_financial_profiles' },
      ],
      tables: [
        {
          id: 'member-campaign-money',
          title: 'Campaign money',
          subtitle: 'FEC principal campaign committee totals.',
          sourceTable: 'fec_financial_profiles',
          columns: [{ key: 'committee', label: 'Committee' }],
          rows: [{ id: 'c1', cells: { committee: 'Friends of Schumer' } }],
        },
      ],
      ddkTables: [{ tableName: 'fec_financial_profiles', plainRole: 'Campaign money' }],
    },
    ddkTables: [
      { tableName: 'members', plainRole: 'Members of Congress' },
      { tableName: 'fec_financial_profiles', plainRole: 'Campaign money' },
    ],
    ...overrides,
  };
}

describe('Member profile Official-vs.-Campaign firewall UI', () => {
  beforeEach(() => {
    installTestDom('http://localhost:3000/#/entity/member-of-congress/S000148');
  });

  afterEach(async () => {
    globalThis.fetch = originalFetch;
    const { cleanup } = await import('@testing-library/react');
    cleanup();
    uninstallTestDom();
  });

  it('shows zero FEC/PAC data in default Official view and promotes Voting record + Sponsored bills', async () => {
    const { render, screen, waitFor } = await import('@testing-library/react');
    const { LiveArchetypeView } = await import('../LiveArchetypeView');

    const dossier = makeSchumerDossier();
    globalThis.fetch = (async (input: RequestInfo | URL) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
      if (url.includes('relationships')) {
        return mockJsonResponse({
          key: 'S000148',
          title: 'Charles E. Schumer',
          totalRelationships: 3,
          filteredTotal: 3,
          page: 1,
          pageSize: 25,
          totalPages: 1,
          query: '',
          roleFilter: 'all',
          roleCounts: [
            { role: 'committee_member', label: 'Committee member', count: 1 },
            { role: 'principal_campaign_committee', label: 'Campaign committee', count: 1 },
            { role: 'leadership_pac_sponsor', label: 'Leadership PAC', count: 1 },
          ],
          relationships: dossier.relationships,
          destinations: {},
        });
      }
      if (url.includes('votes/')) {
        return mockJsonResponse({
          stats: [{ label: 'Roll calls', value: '5,000', plainNote: 'Recorded votes.', stafferNote: 'member_votes' }],
          positions: { yes: 4000, no: 900, missed: 100 },
          table: {
            id: 'member-votes',
            title: 'Voting record',
            subtitle: 'How this member voted.',
            sourceTable: 'member_votes',
            totalMatches: 5000,
            columns: [{ key: 'position', label: 'Vote' }],
            rows: [{ id: 'v1', cells: { position: 'Yes' } }],
          },
        });
      }
      return mockJsonResponse(dossier);
    }) as typeof fetch;

    render(
      <LiveArchetypeView
        archetype="member-of-congress"
        entityKey="S000148"
        onBack={() => undefined}
        backLabel="Back to search"
        onOpenArchetype={() => undefined}
      />
    );

    const officialTab = await screen.findByRole('tab', { name: 'Official Congressional Record' });
    assert.equal(officialTab.getAttribute('aria-selected'), 'true');
    const campaignTab = screen.getByRole('tab', { name: /Campaign & Political Filings \(FEC/ });
    assert.equal(campaignTab.getAttribute('aria-selected'), 'false');

    await waitFor(() => {
      assert.ok(screen.getByRole('heading', { name: 'Voting record' }));
      assert.ok(screen.getByRole('heading', { name: 'Sponsored legislation' }));
      assert.ok(screen.getByText('Senate Finance Committee'));
    });

    const votesHeading = screen.getByRole('heading', { name: 'Voting record' });
    const billsHeading = screen.getByRole('heading', { name: 'Sponsored legislation' });
    assert.ok(votesHeading.compareDocumentPosition(billsHeading) & Node.DOCUMENT_POSITION_FOLLOWING);

    const text = document.body.textContent ?? '';
    assert.doesNotMatch(text, /\$1\.16M/);
    assert.doesNotMatch(text, /H0NY16010/);
    assert.doesNotMatch(text, /S8NY00082/);
    assert.doesNotMatch(text, /Friends of Schumer/);
    assert.doesNotMatch(text, /Impact PAC/);
    assert.ok(document.getElementById('member-campaign-money') === null);
    assert.match(text, /5 U\.S\.C\. § 13107\(c\)/);
  });

  it('reveals boxed FEC campaign panel with S8NY00082 and 52 U.S.C. § 30111(a)(4) only on explicit tab click', async () => {
    const { render, screen, fireEvent, waitFor } = await import('@testing-library/react');
    const { LiveArchetypeView } = await import('../LiveArchetypeView');

    const dossier = makeSchumerDossier();
    globalThis.fetch = (async (input: string | URL | Request) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      if (url.includes('votes/')) {
        return mockJsonResponse({
          stats: [{ label: 'Roll calls', value: '5,000', plainNote: 'Recorded votes.', stafferNote: 'member_votes' }],
          positions: { yes: 4000, no: 900, missed: 100 },
          table: {
            id: 'member-votes',
            title: 'Voting record',
            subtitle: 'How this member voted.',
            sourceTable: 'member_votes',
            totalMatches: 5000,
            columns: [{ key: 'position', label: 'Vote' }],
            rows: [{ id: 'v1', cells: { position: 'Yes' } }],
          },
        });
      }
      return mockJsonResponse(dossier);
    }) as typeof fetch;

    render(
      <LiveArchetypeView
        archetype="member-of-congress"
        entityKey="S000148"
        onBack={() => undefined}
        backLabel="Back to search"
        onOpenArchetype={() => undefined}
      />
    );

    const campaignTab = await screen.findByRole('tab', { name: /Campaign & Political Filings \(FEC/ });
    fireEvent.click(campaignTab);

    await waitFor(() => {
      assert.equal(campaignTab.getAttribute('aria-selected'), 'true');
      assert.ok(screen.getByText('Separate from the Official Congressional Record'));
    });

    const panel = document.getElementById('member-campaign-panel');
    assert.ok(panel);
    const panelText = panel.textContent ?? '';
    assert.match(panelText, /52 U\.S\.C\. § 30111\(a\)\(4\)/);
    assert.match(panelText, /MEMO_CD/);
    assert.match(panelText, /S8NY00082/);
    assert.match(panelText, /Earlier or other-office FEC IDs.*H0NY16010/);
    assert.match(panelText, /\$1\.16M/);
    assert.match(panelText, /Friends of Schumer/);
    assert.match(panelText, /Impact PAC/);

    // Keyboard Home returns focus and view to Official tab
    fireEvent.keyDown(campaignTab.parentElement!, { key: 'Home' });
    await waitFor(() => {
      assert.ok(document.getElementById('member-campaign-panel') === null);
    });
  });

  it('places statutory notices directly above CSV export in EvidenceTableControls and ExplorerFilterBar', async () => {
    const { render, screen } = await import('@testing-library/react');
    const { EvidenceTableControls } = await import('./EvidenceTableControls');
    const { ExplorerFilterBar } = await import('../blocks/explorer/ExplorerFilterBar');

    const tradeView = render(
      <EvidenceTableControls
        tbl={{
          id: 'member-senate-trades',
          title: 'Stock trades reported to the Senate',
          subtitle: '',
          sourceTable: 'senate_disclosure_transactions',
          columns: [{ key: 'asset', label: 'Asset' }],
          rows: [{ id: '1', cells: { asset: 'Acme Corp' } }],
        }}
        matchingRows={[{ id: '1', cells: { asset: 'Acme Corp' } }]}
        filterText=""
        onChangeFilter={() => undefined}
        sortCol={null}
        sortDir="desc"
        onSelectSort={() => undefined}
      />
    );
    const notice = screen.getAllByText(/5 U\.S\.C\. § 13107\(c\)/)[0];
    const csvBtn = screen.getByRole('button', { name: /as CSV/i });
    assert.ok(notice.compareDocumentPosition(csvBtn) & Node.DOCUMENT_POSITION_FOLLOWING);
    tradeView.unmount();

    const lobbyView = render(
      <ExplorerFilterBar
        data={{
          insightId: 'lobbying-and-outside-spending',
          title: 'Lobbying and outside campaign spending',
          subtitle: '',
          searchPlaceholder: 'Search',
          sourceTable: 'lobbying_issue_financial_observations',
          activeTab: 'issues',
          activeFilter: 'all',
          columns: [{ key: 'issue', label: 'Issue' }],
          rows: [{ id: '1', cells: { issue: 'Health' } }],
          page: 1,
          pageSize: 25,
          totalRows: 1,
          totalPages: 1,
          query: '',
          sort: '',
          dir: 'desc',
        }}
        loading={false}
        draftQuery=""
        onChangeDraftQuery={() => undefined}
        activeFilter="all"
        hasFiltersActive={false}
        startIdx={1}
        endIdx={1}
        loadCsv={async () => ({ csv: '', filename: 'lobbying.csv', rowCount: 1 })}
        onPushUpdate={() => undefined}
      />
    );
    const ldaNotice = screen.getByText(/Method A vs\. B\/C/);
    const exportBtn = screen.getByRole('button', { name: /Export 1 row \(CSV\)/i });
    assert.ok(ldaNotice.compareDocumentPosition(exportBtn) & Node.DOCUMENT_POSITION_FOLLOWING);
    lobbyView.unmount();
  });
});
