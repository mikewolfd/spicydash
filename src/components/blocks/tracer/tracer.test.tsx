import { afterEach, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { useState, type ReactElement } from 'react';
import type {
  GraphNeighborhoodAnalysis,
  GraphNodeSummary,
  GraphPathResult,
  WeightedNetworkLink,
} from '../../../types/graph';
import { GRAPH_PATHS_URL } from '../../../config/catalogUrls';
import type { PublicationV2Manifest } from '../../../types/spicyEntities';
import { queryDdkGraphPaths } from '../../../utils/entities/ddkGraphClient';
import type { CorridorDisplayItem } from '../../../utils/corridorGrouping';
import {
  installTestDom,
  mockJsonResponse,
  uninstallTestDom,
} from '../../../test/domSetup';
import { resolveNodeDestination, type NodeDestinations } from './TracerNodeLink';

const originalFetch = globalThis.fetch;

const AGENCY_ID = 'org:0000000000000001';
const COMMITTEE_ID = 'org:0000000000000002';
const PERSON_ID = 'person:0000000000000003';

const DESTINATIONS: NodeDestinations = {
  [AGENCY_ID]: {
    kind: 'archetype',
    archetype: 'federal-agency',
    key: 'urn:ref:federal-register-agency:12',
  },
};

function node(id: string, label: string, kind = 'organization'): GraphNodeSummary {
  return { id, label, kind, degree: 4 };
}

function link(target: GraphNodeSummary, sharedBridgeCount: number, relativeStrength: number): WeightedNetworkLink {
  return {
    target,
    clusterId: 'revolving_door',
    clusterLabel: 'Former officials',
    sharedBridgeCount,
    adamicAdarScore: 1,
    relativeStrength,
    isClosedTriangle: false,
    crossDomain: false,
    hasConflict: false,
    bridges: [],
  };
}

function analysisOf(
  links: WeightedNetworkLink[],
  weightedPartnersCount = links.length
): GraphNeighborhoodAnalysis {
  return {
    found: true,
    anchor: node('org:anchor', 'Environmental Protection Agency'),
    narrativeHighlight: '',
    summary: {
      directConnections: 200,
      weightedPartnersCount,
      multiBridgePartnersCount: 0,
      closedTrianglesCount: 0,
      keystoneCount: 0,
      scannedNeighbors: 200,
      skippedSuperHubs: 0,
      hubDegreeThreshold: 400,
    },
    clusters: [
      { id: 'revolving_door', label: 'Former officials', description: '', count: links.length, totalSharedBridges: 1 },
    ],
    strongestLinks: links,
    keystoneBridges: [],
  };
}

async function renderNode(ui: ReactElement) {
  const rtl = await import('@testing-library/react');
  return { ...rtl, ...rtl.render(ui) };
}

beforeEach(() => {
  installTestDom('http://localhost:3000/#/entity/federal-agency/epa');
});

afterEach(async () => {
  globalThis.fetch = originalFetch;
  const { cleanup } = await import('@testing-library/react');
  cleanup();
  uninstallTestDom();
});

describe('record links in the tracer', () => {
  it('uses the checked address and never guesses a page type for an organization', () => {
    assert.deepEqual(resolveNodeDestination(node(AGENCY_ID, 'Agriculture Department'), DESTINATIONS), DESTINATIONS[AGENCY_ID]);
    assert.deepEqual(resolveNodeDestination(node(COMMITTEE_ID, 'Energy and Commerce Committee'), DESTINATIONS), { kind: 'none' });
    assert.deepEqual(resolveNodeDestination(node(PERSON_ID, 'Jane Doe', 'person'), undefined), {
      kind: 'archetype',
      archetype: 'lobbyist-witness',
      key: PERSON_ID,
    });
  });

  const PATH: GraphPathResult & { destinations: NodeDestinations } = {
    fromId: AGENCY_ID,
    fromLabel: 'Agriculture Department',
    toId: COMMITTEE_ID,
    toLabel: 'Energy and Commerce Committee',
    found: true,
    hopCount: 1,
    note: 'One shared record.',
    destinations: DESTINATIONS,
    edges: [
      {
        key: 'e1',
        relationshipType: 'testified_representing',
        subjectId: AGENCY_ID,
        subjectLabel: 'Agriculture Department',
        subjectKind: 'organization',
        objectId: COMMITTEE_ID,
        objectLabel: 'Energy and Commerce Committee',
        objectKind: 'organization',
        conflict: false,
        sourceCatalog: 'sample',
      },
    ],
  };

  const PATH_TAB_PROPS = {
    isAnchored: false,
    fromValue: 'Agriculture Department',
    toValue: 'Energy and Commerce Committee',
    maxHops: 4,
    loading: false,
    result: PATH,
    error: null,
    summary: null,
    quickTargets: [],
    onFromTextChange: () => undefined,
    onSelectFromNode: () => undefined,
    onToTextChange: () => undefined,
    onSelectToNode: () => undefined,
    onMaxHopsChange: () => undefined,
    onRunTrace: () => undefined,
    onPickQuickTarget: () => undefined,
    onPickDemoPair: () => undefined,
  };

  it('uses the selected hop limit and opens the filings from a published route', async () => {
    const { TracerPathTab } = await import('./TracerPathTab');
    const paths = (found: boolean) => queryDdkGraphPaths(GRAPH_PATHS_URL, {
      srcEntityId: 'org:agency', dstEntityId: 'org:committee', maxHops: 3,
    }, { fetchImpl: async () => Response.json({ paths: found ? [{
      start: { key: ['org:agency'], label: 'Agency' },
      hops: [{ direction: 'out', edgeId: 'test:officer_of', target: { dataset: 'entities', key: ['org:committee'], label: 'Committee' } }],
    }] : [] }) });
    const missing = { ...PATH, found: false, edges: [], receipts: await paths(false) };
    const { container, fireEvent, getByRole, findByText, rerender } = await renderNode(
      <TracerPathTab {...PATH_TAB_PROPS} result={missing} maxHops={3} />
    );
    assert.match(container.textContent ?? '', /No connection found under current filters within 3 steps/);
    const manifest = { tables: {} } as PublicationV2Manifest;
    const found = { ...PATH, edges: [], receipts: await paths(true), manifest };
    rerender(<TracerPathTab {...PATH_TAB_PROPS} result={found} maxHops={3} />);
    fireEvent.click(getByRole('button', { name: /Filings about Committee/ }));
    assert.ok(await findByText(/We could not find the filing in the data loaded here/));
  });

  it('links an agency in a path to its agency page and leaves an unchecked committee as text', async () => {
    const { TracerPathTab } = await import('./TracerPathTab');
    const { container, screen } = await renderNode(<TracerPathTab {...PATH_TAB_PROPS} />);
    assert.match(
      screen.getByRole('link', { name: 'Agriculture Department' }).getAttribute('href') ?? '',
      /^#\/entity\/federal-agency\//
    );
    assert.ok(screen.queryByRole('link', { name: 'Energy and Commerce Committee' }) === null);
    assert.doesNotMatch(container.innerHTML, /corporate-family/);
  });

  it('hides an earlier answer under a new error and while a new search runs', async () => {
    const { TracerPathTab } = await import('./TracerPathTab');
    const { screen, rerender } = await renderNode(<TracerPathTab {...PATH_TAB_PROPS} />);
    assert.ok(screen.getByText('Connected in 1 step'));
    rerender(<TracerPathTab {...PATH_TAB_PROPS} error="The search timed out." />);
    assert.ok(screen.getByText('Could not trace this connection'));
    assert.ok(screen.queryByText('Connected in 1 step') === null);
    rerender(<TracerPathTab {...PATH_TAB_PROPS} loading />);
    assert.ok(screen.queryByText('Connected in 1 step') === null);
  });

  it('hides an earlier answer once a name is changed', async () => {
    const { TracerPathTab } = await import('./TracerPathTab');
    const { screen, fireEvent } = await renderNode(<TracerPathTab {...PATH_TAB_PROPS} />);
    fireEvent.change(screen.getByRole('combobox', { name: 'Second person or organization' }), {
      target: { value: 'Housing' },
    });
    assert.ok(screen.queryByText('Connected in 1 step') === null);
  });

  it('blocks a second quick target while a search runs', async () => {
    const { TracerPathTab } = await import('./TracerPathTab');
    const { screen } = await renderNode(
      <TracerPathTab
        {...PATH_TAB_PROPS}
        isAnchored
        loading
        quickTargets={[node('org:9', 'Holland & Knight')]}
      />
    );
    assert.ok(screen.getByRole('button', { name: 'Holland & Knight' }).hasAttribute('disabled'));
  });
});

describe('shared connections', () => {
  const LINKS = [
    link(node(AGENCY_ID, 'Agriculture Department'), 5, 100),
    link(node(COMMITTEE_ID, 'Energy and Commerce Committee'), 5, 86),
    link(node('org:5', 'Health and Human Services'), 2, 22),
  ];

  async function renderTab(props: {
    items: CorridorDisplayItem[];
    analysis: GraphNeighborhoodAnalysis;
    selectedCluster?: 'all' | 'testimony';
  }) {
    const { TracerCorridorsTab } = await import('./TracerCorridorsTab');
    return renderNode(
      <TracerCorridorsTab
        displayAnchor="Environmental Protection Agency"
        analysis={props.analysis}
        analysisLoading={false}
        corridorItems={props.items}
        allGroupedCorridorCount={LINKS.length}
        groupedCountByCluster={new Map()}
        selectedCluster={props.selectedCluster ?? 'all'}
        expandedTargetId={null}
        showAllCorridors={false}
        onSelectCluster={() => undefined}
        onToggleExpand={() => undefined}
        onToggleShowAll={() => undefined}
        onSwitchToTrace={() => undefined}
        onOpenInTracer={() => undefined}
      />
    );
  }

  const ITEMS = LINKS.map((l): CorridorDisplayItem => ({ kind: 'corridor', id: l.target.id, link: l }));

  it('draws equal bars for equal connector counts', async () => {
    const { container } = await renderTab({ items: ITEMS, analysis: analysisOf(LINKS) });
    assert.deepEqual(
      [...container.querySelectorAll('[data-connector-bar]')].map((b) => Number(b.getAttribute('width'))),
      [260, 260, 104]
    );
  });

  it('says how many connections the listed ones were picked from', async () => {
    const { container } = await renderTab({ items: ITEMS, analysis: analysisOf(LINKS, 50) });
    assert.match(container.textContent ?? '', /3 strongest of 50 shared connections/);
  });

  it('moves focus to the first connection that "Show more" adds', async () => {
    const { TracerCorridorsTab } = await import('./TracerCorridorsTab');
    const links = Array.from({ length: 8 }, (_, i) => link(node(`org:${i}`, `Partner ${i}`), 2, 20));
    function Tab() {
      const [showAll, setShowAll] = useState(false);
      return (
        <TracerCorridorsTab
          displayAnchor="Environmental Protection Agency"
          analysis={analysisOf(links)}
          analysisLoading={false}
          corridorItems={links.map((l) => ({ kind: 'corridor', id: l.target.id, link: l }))}
          allGroupedCorridorCount={links.length}
          groupedCountByCluster={new Map()}
          selectedCluster="all"
          expandedTargetId={null}
          showAllCorridors={showAll}
          onSelectCluster={() => undefined}
          onToggleExpand={() => undefined}
          onToggleShowAll={() => setShowAll(!showAll)}
          onSwitchToTrace={() => undefined}
          onOpenInTracer={() => undefined}
        />
      );
    }
    const { screen, fireEvent } = await renderNode(<Tab />);
    fireEvent.click(screen.getByRole('button', { name: 'Show 2 more rows' }));
    assert.match(document.activeElement?.textContent ?? '', /^Partner 6/);
    fireEvent.click(screen.getByRole('button', { name: 'Show first 6 rows' }));
    assert.equal(document.activeElement?.textContent, 'Show 2 more rows');
  });

  it('keeps the group buttons when the chosen group is empty', async () => {
    const { container, screen } = await renderTab({
      items: [],
      analysis: analysisOf(LINKS),
      selectedCluster: 'testimony',
    });
    assert.ok(screen.getByRole('button', { name: /All groups/ }));
    assert.doesNotMatch(container.textContent ?? '', /No notable two-step connections/);
  });

  it('shows the full count on the tab, and tabs are toggle buttons', async () => {
    const { ConnectionTracerBlock } = await import('../ConnectionTracerBlock');
    globalThis.fetch = (async (url: string) =>
      mockJsonResponse(
        String(url).includes('neighborhood')
          ? analysisOf(LINKS, 50)
          : { totalEdges: 10, nodeCount: 5 }
      )) as typeof fetch;
    const { screen, container } = await renderNode(
      <ConnectionTracerBlock anchorKey="org:anchor" anchorLabel="Environmental Protection Agency" />
    );
    const tab = await screen.findByRole('button', { name: /Shared connections\s*50/ });
    assert.equal(tab.getAttribute('aria-pressed'), 'true');
    assert.ok(container.querySelector('[role="tab"], [role="tablist"]') === null);
  });
});

describe('name suggestions', () => {
  async function renderBox(onSelect: (n: GraphNodeSummary) => void = () => undefined) {
    const { TracerNodeAutocomplete } = await import('./TracerNodeAutocomplete');
    function Harness() {
      const [value, setValue] = useState('');
      return (
        <TracerNodeAutocomplete
          id="box"
          label="Target"
          value={value}
          placeholder=""
          onChangeText={setValue}
          onSelectNode={onSelect}
        />
      );
    }
    const view = await renderNode(<Harness />);
    const input = view.screen.getByRole('combobox', { name: 'Target' });
    view.fireEvent.focus(input);
    view.fireEvent.change(input, { target: { value: 'agri' } });
    return { ...view, input };
  }

  it('announces suggestions and lets the keyboard choose one', async () => {
    globalThis.fetch = (async () =>
      mockJsonResponse({
        nodes: [node(AGENCY_ID, 'Agriculture Department'), node('org:7', 'Agri Holdings')],
      })) as typeof fetch;
    const chosen: string[] = [];
    const { screen, fireEvent, input } = await renderBox((n) => chosen.push(n.label));
    const optionCount = (await screen.findAllByRole('option')).length;
    assert.equal(optionCount, 2);
    assert.equal(input.getAttribute('aria-expanded'), 'true');
    assert.match(screen.getByRole('status').textContent ?? '', /2 suggestions/);
    fireEvent.keyDown(input, { key: 'ArrowDown' });
    fireEvent.keyDown(input, { key: 'ArrowDown' });
    const active = screen.getByRole('option', { selected: true });
    assert.equal(input.getAttribute('aria-activedescendant'), active.id);
    fireEvent.keyDown(input, { key: 'Enter' });
    assert.deepEqual(chosen, ['Agri Holdings']);
    assert.ok(screen.queryByRole('listbox') === null);
  });

  it('keeps a key press that comes the moment the suggestions appear', async () => {
    globalThis.fetch = (async () =>
      mockJsonResponse({ nodes: [node(AGENCY_ID, 'Agriculture Department')] })) as typeof fetch;
    const { screen, fireEvent, input } = await renderBox();
    await new Promise<void>((resolve) => {
      const observer = new MutationObserver(() => {
        if (!screen.queryByRole('option')) return;
        observer.disconnect();
        fireEvent.keyDown(input, { key: 'ArrowDown' });
        resolve();
      });
      observer.observe(document.body, { childList: true, subtree: true });
    });
    await new Promise((resolve) => setTimeout(resolve, 20));
    assert.ok(screen.getByRole('option', { selected: true }));
  });

  it('tells a misspelling apart from an outage', async () => {
    globalThis.fetch = (async () => mockJsonResponse({ nodes: [] })) as typeof fetch;
    const first = await renderBox();
    assert.ok(await first.screen.findByText(/No indexed match for “agri”/));
    first.unmount();
    globalThis.fetch = (async () => mockJsonResponse({ error: 'down' }, 500)) as typeof fetch;
    const second = await renderBox();
    assert.ok(await second.screen.findByText(/Suggestions are unavailable right now/));
  });
});
