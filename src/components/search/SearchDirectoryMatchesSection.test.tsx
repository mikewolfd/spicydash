import { afterEach, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type { LiveSearchMatch } from '../../types/entities';
import { installTestDom, uninstallTestDom } from '../../test/domSetup';
import { mergeSearchMatchesSafely, normalizeDdkSearchResponse } from '../../utils/ddkSearchEngine';

const RAYTHEON_MATCHES: LiveSearchMatch[] = [
  {
    key: 'org:1',
    archetype: 'corporate-family',
    archetypeLabel: 'Company',
    engineGroup: 'organizations',
    title: 'Raytheon Company',
    subtitle: 'Federal contractor (SAM.gov) · UEI MYA7PT4VMGS8 · MA',
    catalog: 'spicyentities',
  },
  {
    key: 'org:2',
    archetype: 'corporate-family',
    archetypeLabel: 'Company',
    engineGroup: 'organizations',
    title: 'Raytheon Company',
    subtitle: 'Federal contractor (SAM.gov) · UEI DK77NFABWLX7 · TX',
    catalog: 'spicyentities',
  },
  {
    key: 'org:3',
    archetype: 'corporate-family',
    archetypeLabel: 'Company',
    engineGroup: 'organizations',
    title: 'Raytheon Company',
    subtitle: 'Federal contractor (SAM.gov) · UEI HEBCLD22EJD1 · AZ',
    catalog: 'spicyentities',
  },
];

describe('SearchDirectoryMatchesSection duplicate corporate grouping (L5)', () => {
  beforeEach(() => {
    installTestDom();
  });

  afterEach(async () => {
    const { cleanup } = await import('@testing-library/react');
    cleanup();
    uninstallTestDom();
  });

  it('groups identical-name corporate-family registrations into one expandable card without claiming identity', async () => {
    const { render, fireEvent, screen } = await import('@testing-library/react');
    const { SearchDirectoryMatchesSection } = await import('./SearchDirectoryMatchesSection');

    const opened: string[] = [];
    render(
      <SearchDirectoryMatchesSection
        query="acme"
        liveMatches={RAYTHEON_MATCHES}
        filteredLiveMatches={RAYTHEON_MATCHES}
        paginatedLiveMatches={RAYTHEON_MATCHES}
        totalDirectoryMatches={3}
        matchTypeBuckets={[]}
        activeTypeFilter="all"
        onSelectTypeFilter={() => undefined}
        onShowMore={() => undefined}
        onOpenArchetype={(_arch, key) => opened.push(key)}
      />
    );

    // One grouped card initially, individual UEIs hidden until expanded
    assert.equal(screen.getAllByText('Raytheon Company').length, 1);
    assert.ok(screen.getByText(/3 separate registrations share this name \(not confirmed as the same legal entity\)/i));
    assert.ok(screen.queryByText(/MYA7PT4VMGS8/) === null);

    const toggle = screen.getByRole('button', { name: /View all 3 registrations/i });
    fireEvent.click(toggle);

    assert.ok(screen.getByText(/MYA7PT4VMGS8/));
    assert.ok(screen.getByText(/DK77NFABWLX7/));
    assert.ok(screen.getByText(/HEBCLD22EJD1/));

    fireEvent.click(screen.getAllByText('Open registration →')[1]);
    assert.equal(opened[0], 'org:2');

    fireEvent.click(screen.getByRole('button', { name: /Hide registrations/i }));
    assert.ok(screen.queryByText(/MYA7PT4VMGS8/) === null);
  });
});

describe('SearchDirectoryMatchesSection linked records', () => {
  beforeEach(() => {
    installTestDom();
  });

  afterEach(async () => {
    const { cleanup } = await import('@testing-library/react');
    cleanup();
    uninstallTestDom();
  });

  async function renderMatches(matches: LiveSearchMatch[]) {
    const { render } = await import('@testing-library/react');
    const { SearchDirectoryMatchesSection } = await import('./SearchDirectoryMatchesSection');
    return render(
      <SearchDirectoryMatchesSection
        query="acme"
        liveMatches={matches}
        filteredLiveMatches={matches}
        paginatedLiveMatches={matches}
        totalDirectoryMatches={matches.length}
        matchTypeBuckets={[]}
        activeTypeFilter="all"
        onSelectTypeFilter={() => undefined}
        onShowMore={() => undefined}
        onOpenArchetype={() => undefined}
      />
    );
  }

  it('shows stage in words, keeps the excerpt separate and links to the source outside the profile', async () => {
    const source = 'https://www.federalregister.gov/documents/2024/05/10/2024-08363';
    const labels = ['Final Rule', 'Proposed Rule', 'Withdrawn', 'Correction', 'Notice', 'Statute', 'CFR'];
    const { candidates } = normalizeDdkSearchResponse({ rows: labels.map((label, i) => ({
      dataset: 'federal-register', title: `Water record ${i}`, key: `rule-${i}`,
      stage: label.toLowerCase().replace(' ', '_'),
      ...(i === 0 && { agency: 'Environmental Protection Agency', publication_date: '2024-05-10',
        updatedAt: '2026-11-18T13:09:55Z', source_url: source, excerpt: 'Sets a new limit.', subtitle: 'Drinking water' }),
    })) });
    const { container, getByRole, getByText } = await renderMatches(mergeSearchMatchesSafely([], candidates));
    for (const label of labels) assert.ok(getByText(label));
    const profile = getByRole('link', { name: /Water record 0.*Open profile/ });
    assert.match(profile.textContent!, /Environmental Protection Agency/);
    assert.match(profile.textContent!, /Drinking water/);
    assert.match(profile.textContent!, /Published 2024-05-10/);
    assert.match(profile.textContent!, /Updated 2026-11-18/);
    assert.doesNotMatch(profile.textContent!, /Published 2026-11-18/);
    assert.equal(getByText('Sets a new limit.').tagName, 'P');
    assert.equal(container.textContent!.split('Sets a new limit.').length, 2);
    const official = getByRole('link', { name: /Official source for Water record 0/ });
    assert.equal(official.getAttribute('href'), source);
    assert.ok(official.parentElement?.closest('a') === null);
    assert.equal(official.getAttribute('rel'), 'noopener noreferrer');
  });

  it('preserves live evidence on a pinned CRS report and never calls an update or a CFR currency date published', async () => {
    const local: LiveSearchMatch = {
      key: 'IF12024', title: 'CRS report IF12024', subtitle: 'Opens the record with this official number',
      catalog: 'spicygov', archetype: 'crs-report', archetypeLabel: 'Report', engineGroup: 'legal-policy',
      identifierMatched: 'IF12024',
    };
    const { candidates } = normalizeDdkSearchResponse({ results: [
      { title: 'Farm Bill Primer', excerpt: 'Conservation title.', source_url: 'https://www.congress.gov/crs-product/IF12024',
        locator: { catalogId: 'spicygov', dataset: 'crs-reports',
          primaryKey: { report_id: 'IF12024', update_date: '2026-11-18T12:24:26Z' } } },
      { title: 'Managed care', stage: 'CFR', asOfDate: '2026-12-02', dateKind: 'asOf', source_url: 'javascript:void(0)',
        locator: { catalogId: 'refspec', dataset: 'cfr-parts', primaryKey: { cfr_title: 42, cfr_part: '438' } } },
    ] });
    const matches = mergeSearchMatchesSafely([local], candidates);
    assert.equal(matches.length, 2);
    const { container, getByRole } = await renderMatches(matches);
    const report = getByRole('link', { name: /IF12024.*Open profile/ });
    assert.match(report.textContent!, /Updated 2026-11-18/);
    assert.match(report.textContent!, /Conservation title/);
    assert.match(getByRole('link', { name: /Managed care/ }).textContent!, /As of 2026-12-02/);
    assert.doesNotMatch(container.textContent!, /Published/);
    assert.equal(container.querySelectorAll('a[target="_blank"]').length, 2);
  });

  it('renders three CBO table links and zero internal dossier links', async () => {
    const datasets = ['cbo_cost_estimates', 'cbo_estimate_cards', 'cbo_ten_year_budget'];
    const { candidates } = normalizeDdkSearchResponse({ rows: datasets.map((dataset) => ({
      dataset, title: 'Budget forecast', key: '118-hjres-116', catalog: 'spicygov',
    })) });
    const { container, getAllByRole } = await renderMatches(mergeSearchMatchesSafely([], candidates));
    assert.equal(container.querySelectorAll('a[href*="#/entity/"]').length, 0);
    const links = getAllByRole('link', { name: /Open source table/ });
    assert.equal(links.length, 3);
    for (const link of links) assert.match(link.getAttribute('href')!, /^https:\/\/catalog\.govdataatlas\.com\/table\?/);
  });

  it('keeps SAM.gov registrations rolled up under a company that shares its name', async () => {
    const { fireEvent, screen } = await import('@testing-library/react');
    const [samRegistration] = RAYTHEON_MATCHES;
    const secFiler: LiveSearchMatch = {
      ...samRegistration,
      key: 'org:sec',
      subtitle: 'SEC filer · CIK 0000101829',
      groupedSamRegistrations: [samRegistration, RAYTHEON_MATCHES[1]],
    };
    const lobbyingClient: LiveSearchMatch = {
      ...samRegistration,
      key: 'org:lda',
      subtitle: 'Lobbying client · VA',
    };
    await renderMatches([secFiler, lobbyingClient]);

    fireEvent.click(screen.getByRole('button', { name: /View all 4 registrations/ }));
    assert.ok(screen.getByText(/CIK 0000101829/));
    assert.ok(screen.getByText(/Lobbying client/));
    assert.ok(screen.getByText(/MYA7PT4VMGS8/));
    assert.ok(screen.getByText(/DK77NFABWLX7/));
  });

  it('links a law to its enacted bill with a separate link', async () => {
    const { screen } = await import('@testing-library/react');
    const law: LiveSearchMatch = {
      key: 'Inflation Reduction Act',
      archetype: 'popular-act',
      archetypeLabel: 'Law',
      engineGroup: 'legal-policy',
      title: 'Inflation Reduction Act',
      subtitle: 'Public Law 117-169',
      catalog: 'refspec',
      relatedLabel: 'Also view enacted bill H.R. 5376 (117th Congress)',
      relatedHref: '#/entity/bill-diff/117-hr-5376',
    };
    await renderMatches([law]);
    const billLink = screen.getByRole('link', { name: law.relatedLabel });
    assert.equal(billLink.getAttribute('href'), law.relatedHref);
    assert.ok(billLink.parentElement?.closest('a') === null);
    assert.equal(screen.getAllByRole('link').length, 2);
  });

  it('opens a match inside this site in place, and says why it matched', async () => {
    const { screen } = await import('@testing-library/react');
    const [company] = RAYTHEON_MATCHES;
    await renderMatches([
      {
        ...company,
        key: 'drug:humira',
        title: 'Humira',
        externalUrl: '#/dashboard/medicare-medicaid-drugs?q=Humira',
        externalLabel: 'Open drug spending',
        matchReason: 'Brand name of a drug in Medicare spending data',
      },
    ]);
    const link = screen.getByRole('link', { name: /Humira/ });
    assert.equal(link.getAttribute('href'), '#/dashboard/medicare-medicaid-drugs?q=Humira');
    assert.equal(link.getAttribute('target'), null);
    assert.match(link.textContent ?? '', /Open drug spending/);
    assert.equal(
      document.querySelector('[data-match-reason]')?.textContent,
      'Why it matched: Brand name of a drug in Medicare spending data'
    );
  });
});
