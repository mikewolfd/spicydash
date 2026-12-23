import { afterEach, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { installTestDom, mockJsonResponse, uninstallTestDom } from '../test/domSetup';
import {
  archetypeForNodeKind,
  clearTracerUrlState,
  hasTracerUrlState,
  useConnectionTracer,
} from './useConnectionTracer';

const originalFetch = globalThis.fetch;

function pathResult(name: string) {
  return { found: true, from: { id: name, label: name }, to: { id: name, label: name }, hops: [], edges: [] };
}

describe('archetypeForNodeKind', () => {
  it('does not take an organization for a political committee because "PAC" is in its name', () => {
    assert.equal(archetypeForNodeKind('organization', { label: 'Pac Rim Inc' }), 'corporate-family');
    assert.equal(archetypeForNodeKind('organization', { label: 'PAC-12 Conference' }), 'corporate-family');
    assert.equal(archetypeForNodeKind('organization', { label: 'Grid Alliance PAC' }), 'pac-committee');
    assert.equal(archetypeForNodeKind('person', { label: 'Jane PAC' }), 'lobbyist-witness');
  });

  it('takes the type from the stored relationship when the name does not say it', () => {
    assert.equal(
      archetypeForNodeKind('organization', { label: 'Grid Alliance PAC', rel: 'connected_organization' }),
      'pac-committee'
    );
    assert.equal(
      archetypeForNodeKind('organization', { label: 'Pac Rim Inc', rel: 'subsidiary_of' }),
      'corporate-family'
    );
    assert.equal(
      archetypeForNodeKind('organization', { label: 'Friends of Smith', rel: 'principal_campaign_committee' }),
      'pac-committee'
    );
  });
});

describe('useConnectionTracer', () => {
  beforeEach(() => {
    installTestDom();
  });

  afterEach(async () => {
    globalThis.fetch = originalFetch;
    const { cleanup } = await import('@testing-library/react');
    cleanup();
    uninstallTestDom();
  });

  async function renderTracer() {
    const { renderHook } = await import('@testing-library/react');
    const suggestedTargets: never[] = [];
    return renderHook(() => useConnectionTracer({ suggestedTargets })).result;
  }

  it('shows the newest trace even when an older one answers last', async () => {
    const { act, waitFor } = await import('@testing-library/react');
    const answers = new Map<string, (res: Response) => void>();
    globalThis.fetch = ((input: RequestInfo | URL) => {
      const url = new URL(String(input), 'http://localhost');
      if (!url.pathname.endsWith('/path')) return Promise.resolve(mockJsonResponse({ error: 'x' }, 503));
      return new Promise<Response>((resolve) => {
        answers.set(url.searchParams.get('to') ?? '', resolve);
      });
    }) as typeof fetch;
    const tracer = await renderTracer();

    act(() => void tracer.current.runTrace('A', 'B'));
    act(() => void tracer.current.runTrace('C', 'D'));
    await waitFor(() => assert.equal(answers.size, 2));
    await act(async () => {
      answers.get('D')?.(mockJsonResponse(pathResult('newer')));
    });
    await act(async () => {
      answers.get('B')?.(mockJsonResponse(pathResult('older')));
    });
    assert.deepEqual(tracer.current.result, pathResult('newer'));
    assert.equal(tracer.current.loading, false);
  });

  it('returns to the defaults when Back leads to an address without them', async () => {
    const { act } = await import('@testing-library/react');
    globalThis.fetch = (async () => mockJsonResponse({ error: 'x' }, 503)) as typeof fetch;
    window.location.hash = '#/search?q=boeing&tr_h=2&tr_cl=testimony&tr_f=Boeing';
    const tracer = await renderTracer();
    assert.equal(tracer.current.maxHops, 2);

    await act(async () => {
      window.history.replaceState(null, '', '#/search?q=boeing');
      window.dispatchEvent(new Event('popstate'));
    });
    assert.equal(tracer.current.maxHops, 4);
    assert.equal(tracer.current.selectedCluster, 'all');
    assert.equal(tracer.current.fromValue, '');
  });

  it('keeps the chosen records in the address by ID and forgets them when closed', async () => {
    const { act } = await import('@testing-library/react');
    globalThis.fetch = (async () => mockJsonResponse({ error: 'x' }, 503)) as typeof fetch;
    window.location.hash = '#/search?q=boeing';
    const tracer = await renderTracer();
    act(() => {
      tracer.current.setToValue('John Smith');
      tracer.current.setToNodeId('person:77');
    });
    assert.equal(window.location.hash, '#/search?q=boeing&tr_to=John%20Smith&tr_ti=person%3A77');
    assert.equal(hasTracerUrlState(), true);

    clearTracerUrlState();
    assert.equal(window.location.hash, '#/search?q=boeing');
    assert.equal(hasTracerUrlState(), false);
  });
});
