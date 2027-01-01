import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { renderToStaticMarkup } from 'react-dom/server';
import { DASHBOARD_CATALOG, getDashboardsInGroup } from '../../data/dashboardCatalog.ts';
import { installTestDom, uninstallTestDom } from '../../test/domSetup.ts';
import type { DashboardExploreResponse } from '../../types/entities.ts';
import type { Finding } from '../../types/recordEvidence.ts';
import { normalizeDdkSearchResponse } from '../../utils/ddkSearchEngine.ts';
import { parseWitnessPack } from '../../utils/entities/witnessPack.ts';
import { WitnessList } from '../VerifyAndCiteDrawer.tsx';
import { SearchSuggestionRow } from '../search/SearchSuggestionRow.tsx';
import { CoverageNote } from '../ui/CoverageNote.tsx';
import { StatutoryLifecycleRail } from '../ui/StatutoryLifecycleRail.tsx';
import { ProviderOwnershipTree } from './ProviderOwnershipTree.tsx';
import { ActivityRadar, Spikes } from './ActivityRadar.tsx';
import { EntityProfile, type EntityProfileProps } from './EntityProfile.tsx';

describe('public record safeguards', () => {
  beforeEach(() => installTestDom());
  afterEach(async () => {
    (await import('@testing-library/react')).cleanup();
    uninstallTestDom();
  });

  it('renders credit for a v=1 search hit and suppresses withdrawn suggestions and dossier headings', () => {
    const [candidate] = normalizeDdkSearchResponse({
      rows: [{ dataset: 'entities', key: 'person:sample', title: 'Public name', visibility_rank: 1, attr_group_id: 8 }],
      attr_groups: { 8: ['Public filings archive'] },
    }).candidates;
    const item = { kind: 'archetype' as const, archetype: candidate.match.archetype, entityKey: candidate.match.key,
      title: candidate.match.title, categoryLabel: 'Official', matchHint: 'Record', id: 'a', subtitle: '', credits: candidate.match.credits };
    const props = { optionId: 'opt', isActive: false, onHover() {}, onSelect() {}, onClose() {} };
    const visible = renderToStaticMarkup(<SearchSuggestionRow {...props} item={item} />);
    assert.match(visible, /CC-BY-NC-4.0 · Public filings archive · Attribution group 8/);
    const planted = { ...item, title: 'Planted Judge', status: 'withdrawn' };
    assert.equal(renderToStaticMarkup(<SearchSuggestionRow {...props} item={planted} />), '');
    for (const status of [{ status: 'withdrawn' }, { withdrawn: true }, { references: [{ withdrawn: true }] }]) {
      const denied = { dossier: { canonicalName: 'Planted Judge', ...status } } as unknown as EntityProfileProps;
      const html = renderToStaticMarkup(<EntityProfile {...denied} />);
      assert.doesNotMatch(html, /Planted Judge|Verify/);
      assert.match(html, /unavailable/);
    }
  });

  it('shows only the requested provider evidence and withholds protected endpoints', () => {
    const row = (grade: string, provider: string, extra = {}) => ({
      id: provider, cells: { owner: 'Example Parent', provider },
      providerLink: { from: 'org:owner', to: 'org:clinic', role: 'Indirect owner of', date: '', grade, assumedOpen: false, ...extra },
    });
    const rows = [row('E2', 'Example & Co', { excluded: true }), row('E4', 'Possible Clinic'),
      row('E3', 'Ended Clinic', { assumedOpen: true }), row('E1', 'Protected Clinic', { withdrawn: true }), row('E6', 'Unknown')];
    const render = (activeTab: string) => renderToStaticMarkup(
      <ProviderOwnershipTree data={{ activeTab, rows } as unknown as DashboardExploreResponse} />
    );
    const strict = render('strict');
    assert.match(strict, /Subsidiary listed as excluded by an agency/);
    assert.match(strict, /tab=payments&amp;q=Example%20%26%20Co/);
    assert.doesNotMatch(strict, /Possible Clinic|Ended Clinic|Protected Clinic|Unknown|Check Before Citing/);
    const leads = render('leads');
    assert.match(leads, /Possible Clinic/);
    assert.match(leads, /Unverified Lead — Check Before Citing/);
    assert.doesNotMatch(leads, /as excluded by an agency|Protected Clinic/);
    assert.match(render('open'), /Ended Clinic.*May have ended/);
    // Unfiltered empty view reports withheld records instead of blaming a filter; Jan 1 dates render as year only (VIS-45).
    const emptyUnfiltered = renderToStaticMarkup(
      <ProviderOwnershipTree data={{ activeTab: 'strict', query: '', activeFilter: 'all', rows: [] } as unknown as DashboardExploreResponse} />
    );
    assert.match(emptyUnfiltered, /No links to show here\. We leave out records that still need to be checked, and they could change this\./);
    assert.doesNotMatch(emptyUnfiltered, /No records matched this filter/);
    const emptyFiltered = renderToStaticMarkup(
      <ProviderOwnershipTree data={{ activeTab: 'strict', query: 'Acme', activeFilter: 'all', rows: [] } as unknown as DashboardExploreResponse} />
    );
    assert.match(emptyFiltered, /No records matched this filter/);
    const emptyRole = renderToStaticMarkup(
      <ProviderOwnershipTree data={{ activeTab: 'strict', query: '', activeFilter: 'Manages', rows: [] } as unknown as DashboardExploreResponse} />
    );
    assert.match(emptyRole, /No records matched this filter/);
    const janOne = renderToStaticMarkup(
      <ProviderOwnershipTree data={{ activeTab: 'filings', rows: [row('as-filed', 'Year Only Clinic', { date: '2024-01-01' })] } as unknown as DashboardExploreResponse} />
    );
    assert.match(janOne, /Indirect owner of · 2024/);
    assert.doesNotMatch(janOne, /Jan 1, 2024/);
  });

  it('points to the list of changes, and reports no outage, when no unusual connections were published', () => {
    for (const snapshot of ['unavailable', 'refused', undefined, []] as const) {
      const html = renderToStaticMarkup(<ActivityRadar snapshot={snapshot as Finding[] | undefined} />);
      assert.match(html, /href="#\/entities\/power-diff"/);
      assert.doesNotMatch(html, /unavailable|could not|spike/i);
    }
    const published = renderToStaticMarkup(
      <ActivityRadar snapshot={[{ id: 'official', title: 'Posted by the agency', provenance: 'ASSERTED' }]} />
    );
    assert.match(published, /Unusual new connections.*Posted by the agency/s);
  });

  it('keeps leads out of the default activity DOM and limits stress tests to clusters', async () => {
    const { render, fireEvent } = await import('@testing-library/react');
    const findings: Finding[] = [
      { id: 'official', title: 'Posted by the agency', provenance: 'ASSERTED' },
      { id: 'computed', title: 'Calculated from two filings', provenance: 'DERIVED', cluster: 'cycle' },
      { id: 'possible', title: 'Planted suggestion', provenance: 'HYPOTHESIS_SIGNAL' },
    ];
    const page = render(<Spikes findings={findings} />);
    assert.doesNotMatch(page.container.innerHTML, /Planted suggestion|HYPOTHESIS_SIGNAL|Check Before Citing/);
    assert.equal(page.getAllByText('Check if this holds up').length, 1);
    assert.ok(page.getByText('Official Record'));
    assert.ok(page.getByText('Computed Connection'));
    fireEvent.click(page.getByRole('checkbox'));
    assert.ok(page.getByText('Planted suggestion'));
    assert.ok(page.getByText('Unverified Lead — Check Before Citing'));
    assert.ok(page.getByText('Verify Primary Records'));
    fireEvent.click(page.getByRole('checkbox'));
    assert.doesNotMatch(page.container.innerHTML, /Planted suggestion/);
  });

  it('disables verified copying for a mixed packet and points to the unmodified primary record', () => {
    const witness = { quote: 'Original  wording', page_anchor: 'p.3-4', provenance: 'ASSERTED', source_url: 'https://www.cms.gov/report' };
    const pack = parseWitnessPack({ magic: 'FSPG0001', release_sha256: 'b'.repeat(64), page_anchored_count: 2,
      hypothesis_bleed_count: 0, items: [witness, { ...witness, provenance: 'HYPOTHESIS_SIGNAL' }] }, 'doc');
    const markup = renderToStaticMarkup(<WitnessList pack={pack} />);
    assert.match(markup, /<button [^>]*disabled[^>]*>Copy Verified Citation/);
    assert.match(markup, /Verify Primary Records · p.3-4/);
    assert.match(markup, /Original  wording/);
    assert.match(markup, /Unverified Lead — Check Before Citing/);
  });

  it('limits coverage notices to affected dashboards and renders the links in order', () => {
    assert.equal(DASHBOARD_CATALOG.length, 30);
    assert.equal(getDashboardsInGroup('companies-and-ownership').length, 6);
    const expected = new Map([['awards-and-leases', 'Awards Tab: 7 of 112 Agencies'], ['bankruptcy-filings', '2022 Snapshot'],
      ['medicare-medicaid-drugs', 'Gross Pre-Rebate'],
      ['farm-subsidies-and-food-access', 'Farm coverage is limited to federal crop insurance']]);
    for (const { slug, coverageNote } of DASHBOARD_CATALOG) {
      const markup = renderToStaticMarkup(<CoverageNote note={coverageNote} />);
      assert.equal(coverageNote?.label, expected.get(slug));
      if (slug === 'farm-subsidies-and-food-access') {
        assert.match(markup, /role="note".*Title I .*ARC.*PLC.*Title II.*disaster aid/);
        assert.doesNotMatch(markup, /aria-live/);
      }
      if (!expected.has(slug)) assert.equal(markup, '', slug);
    }
    const law = renderToStaticMarkup(<StatutoryLifecycleRail subject="Endangered Species Act of 1973" textUrl="https://example.gov/law" />);
    assert.match(law, /lg:grid-cols-5/);
    const lawLinks = [...law.matchAll(/<a [^>]+>.*?<\/a>/g)].map((m) => m[0]);
    assert.equal(lawLinks.length, 5);
    assert.match(law, /01.*Text of the law.*02.*Bills.*03.*rule reviews.*04.*Public comments.*05.*Court challenges/);
    assert.match(law, /href="https:\/\/example\.gov\/law"/);
    // External steps open safely in a new tab with screen-reader notice; internal dashboard routes stay same-tab.
    for (const i of [0, 1, 3]) {
      assert.match(lawLinks[i], /target="_blank"/);
      assert.match(lawLinks[i], /rel="noopener noreferrer"/);
      assert.match(lawLinks[i], /\(opens in new tab\)/);
      assert.match(lawLinks[i], /aria-hidden="true"/);
    }
    for (const i of [2, 4]) {
      assert.doesNotMatch(lawLinks[i], /target="_blank"|rel="noopener noreferrer"|opens in new tab/);
    }
    // Rule and case titles leave the year out: 54 reviews name this act, and 2 of them add "of 1973".
    assert.match(law, /federal-rulemaking\?q=Endangered%20Species%20Act"/);
    const subject = renderToStaticMarkup(<StatutoryLifecycleRail subject="Medicare" />);
    assert.match(subject, /lg:grid-cols-4/);
    assert.equal(subject.match(/<a /g)?.length, 4);
    assert.match(subject, /01.*Bills.*04.*Court challenges/);
    for (const unsafeUrl of ['   ', 'javascript:alert(1)', 'data:text/html,<script>alert(1)</script>']) {
      const sanitized = renderToStaticMarkup(<StatutoryLifecycleRail subject="Medicare" textUrl={unsafeUrl} />);
      assert.match(sanitized, /lg:grid-cols-4/);
      assert.doesNotMatch(sanitized, /lg:grid-cols-5|Text of the law|javascript:|data:/);
      assert.equal(sanitized.match(/<a /g)?.length, 4);
    }
  });

  it('keeps current non-election ties ahead of election amounts and omits false empty owner copy on hidden disputed ownership', () => {
    const baseDossier = {
      found: true,
      requestedEntityId: 'org:test',
      resolvedEntityId: 'org:test',
      entityKind: 'organization',
      isTier2Ref: false,
      canonicalName: 'Example Corp',
      resolution: { status: 'canonical', redirectedFrom: [], redirectReason: null, splitSuccessors: [] },
      crosswalk: [],
      lifecycleEvents: [],
      derivedUltimateController: null,
      ownershipTree: { parents: [], subsidiaries: [] },
      relationships: {
        ownership: [{
          family: 'ownership',
          relationshipType: 'affiliated_with',
          direction: 'outgoing',
          counterpartyId: 'org:fund',
          counterpartyName: 'Example Fund',
          counterpartyKind: 'organization',
          roleDetail: null,
          validFrom: null,
          validThrough: null,
          isCurrent: true,
          assumedOpen: false,
          conflict: false,
          assertedBy: null,
          episodeCount: null,
          datePrecision: null,
        }],
        campaigns: [
          {
            family: 'campaign_finance',
            relationshipType: 'spent_on',
            direction: 'outgoing',
            counterpartyId: 'person:old',
            counterpartyName: 'Past Candidate',
            counterpartyKind: 'person',
            roleDetail: '$14 in the 2010 election cycle',
            validFrom: '2010-01-01',
            validThrough: '2010-12-31',
            isCurrent: false,
            assumedOpen: false,
            conflict: false,
            assertedBy: 'fec',
            episodeCount: null,
            datePrecision: null,
          },
          {
            family: 'campaign_finance',
            relationshipType: 'principal_campaign_committee',
            direction: 'outgoing',
            counterpartyId: 'person:now',
            counterpartyName: 'Current Candidate',
            counterpartyKind: 'person',
            roleDetail: null,
            validFrom: '2025-01-03',
            validThrough: null,
            isCurrent: true,
            assumedOpen: false,
            conflict: false,
            assertedBy: 'fec',
            episodeCount: null,
            datePrecision: null,
          },
          {
            family: 'campaign_finance',
            relationshipType: 'spent_on',
            direction: 'outgoing',
            counterpartyId: 'person:ended',
            counterpartyName: 'Ended Tie',
            counterpartyKind: 'person',
            roleDetail: null,
            validFrom: '2008-01-01',
            validThrough: '2008-12-31',
            isCurrent: false,
            assumedOpen: false,
            conflict: false,
            assertedBy: 'fec',
            episodeCount: null,
            datePrecision: null,
          },
        ],
      },
      totals: { ownership: 1, campaigns: 3 },
      hidden: { ownership: 2 },
      hasDisputedOwnership: true,
      connectionsReleaseId: null,
      warnings: [],
      provenance: { releaseId: 'r1', lockSha256: 'a'.repeat(64), publishedAt: '2026-12-29T00:00:00Z', statutoryNotice: '' },
    };
    const html = renderToStaticMarkup(
      <EntityProfile
        manifest={null}
        dossier={baseDossier as unknown as EntityProfileProps['dossier']}
        includeAssumedOpen={false}
        includeHistorical={false}
        isUpdating={false}
        initialEgoNetwork={null}
        initialMatches={null}
        initialNames={null}
        onToggleAssumedOpen={() => {}}
        onToggleHistorical={() => {}}
        onOpenSixDegrees={() => {}}
      />
    );
    const currentIdx = html.indexOf('Current Candidate');
    const amountIdx = html.indexOf('Past Candidate');
    const endedIdx = html.indexOf('Ended Tie');
    assert.ok(currentIdx > -1 && amountIdx > currentIdx && endedIdx > amountIdx, 'expected Current -> $14 -> Ended');
    assert.doesNotMatch(html, /Not linked to this name:.*(?:owners|companies owned)/i);
  });
});
