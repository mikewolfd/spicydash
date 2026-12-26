import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildAppRouteHash,
  buildDestinationHref,
  isPlainLeftClick,
  parseAppHashRoute,
  parseLegacyEntitiesSearch,
  recordTypeHref,
  reportHref,
} from './destinationModel.ts';

test('buildDestinationHref and parseAppHashRoute round-trip all in-app route kinds', () => {
  const archetypeHref = buildDestinationHref({
    kind: 'archetype',
    archetype: 'federal-agency',
    key: 'Environmental Protection Agency',
  });
  assert.equal(
    archetypeHref,
    '#/entity/federal-agency/Environmental%20Protection%20Agency'
  );
  assert.deepEqual(parseAppHashRoute(archetypeHref!), {
    kind: 'archetype',
    archetype: 'federal-agency',
    key: 'Environmental Protection Agency',
  });

  const dashboardHref = buildDestinationHref({
    kind: 'dashboard',
    insightId: 'insight-rulemaking',
  });
  assert.equal(dashboardHref, '#/dashboard/insight-rulemaking');
  assert.deepEqual(parseAppHashRoute(dashboardHref!), {
    kind: 'insight',
    insightId: 'insight-rulemaking',
  });

  const topicHref = buildDestinationHref({
    kind: 'topic',
    topicId: 'energy',
  });
  assert.equal(topicHref, '#/topic/energy');
  assert.deepEqual(parseAppHashRoute(topicHref!), {
    kind: 'topic',
    topicId: 'energy',
  });

  const jumpHref = buildDestinationHref({
    kind: 'jump',
    sectionId: 'agency-oira-rules',
  });
  assert.equal(jumpHref, '#agency-oira-rules');
  // Same-page section jumps do not switch top-level SPA view
  assert.equal(parseAppHashRoute(jumpHref!), null);
});

test('searches and plain none destinations never generate hrefs', () => {
  assert.equal(
    buildDestinationHref({ kind: 'search', query: 'Social Security' }),
    undefined
  );
  assert.equal(buildDestinationHref({ kind: 'none' }), undefined);

  const searchHash = buildAppRouteHash({
    kind: 'results',
    query: 'Social Security',
  });
  assert.equal(searchHash, '#/search?q=Social%20Security');
  assert.deepEqual(parseAppHashRoute(searchHash), {
    kind: 'results',
    query: 'Social Security',
  });

  assert.deepEqual(parseAppHashRoute('#explore-dashboards'), {
    kind: 'dashboards',
  });
  assert.deepEqual(parseAppHashRoute('#recent-activity'), {
    kind: 'activity',
  });
  assert.deepEqual(parseAppHashRoute('#/dashboards'), { kind: 'dashboards' });
  assert.deepEqual(parseAppHashRoute('#/topics'), { kind: 'topics' });
  assert.deepEqual(parseAppHashRoute('#/activity'), { kind: 'activity' });
  assert.equal(buildAppRouteHash({ kind: 'dashboards' }), '#/dashboards');
  assert.equal(buildAppRouteHash({ kind: 'topics' }), '#/topics');
  assert.equal(buildAppRouteHash({ kind: 'activity' }), '#/activity');
  assert.deepEqual(parseAppHashRoute(''), { kind: 'home' });
});

test('isPlainLeftClick allows unmodified primary clicks and defers modifier/middle clicks to browser', () => {
  assert.equal(
    isPlainLeftClick({
      button: 0,
      metaKey: false,
      ctrlKey: false,
      shiftKey: false,
      altKey: false,
    }),
    true
  );
  assert.equal(
    isPlainLeftClick({
      button: 0,
      metaKey: true,
      ctrlKey: false,
      shiftKey: false,
      altKey: false,
    }),
    false
  );
  assert.equal(
    isPlainLeftClick({
      button: 0,
      metaKey: false,
      ctrlKey: true,
      shiftKey: false,
      altKey: false,
    }),
    false
  );
  assert.equal(
    isPlainLeftClick({
      button: 0,
      metaKey: false,
      ctrlKey: false,
      shiftKey: true,
      altKey: false,
    }),
    false
  );
  assert.equal(
    isPlainLeftClick({
      button: 1,
      metaKey: false,
      ctrlKey: false,
      shiftKey: false,
      altKey: false,
    }),
    false
  );
});

test('Dashboard searches survive Back and reload including empty queries and vocabulary filters', () => {
  for (const explorer of [
    { query: 'Medicare & Medicaid', filter: 'urn:ref:atlas-resource-scheme:crs-legislative-subject-terms' },
    { query: '', filter: 'all' },
    { query: '', filter: 'relationship-conflict' },
  ]) {
    const route = { kind: 'insight' as const, insightId: 'insight-topic-atlas', explorer };
    assert.deepEqual(parseAppHashRoute(buildAppRouteHash(route)), route);
  }
});

test('B1 and B4: home, search, and profile URL states round-trip and unknown paths become not-found', () => {
  const homeRoute = {
    kind: 'home' as const,
    allDashboards: true,
  };
  assert.deepEqual(parseAppHashRoute(buildAppRouteHash(homeRoute)), homeRoute);

  const searchRoute = {
    kind: 'results' as const,
    query: 'pfizer',
    typeFilter: 'Company',
    exact: true,
    limit: 36,
  };
  assert.deepEqual(parseAppHashRoute(buildAppRouteHash(searchRoute)), searchRoute);

  const archetypeRoute = {
    kind: 'archetype' as const,
    archetype: 'member-of-congress' as const,
    key: 'P000197',
    relState: { role: 'sponsored', rq: 'health', page: 2 },
  };
  assert.deepEqual(parseAppHashRoute(buildAppRouteHash(archetypeRoute)), archetypeRoute);

  // Read by a link that no longer means anything; the page opens as usual.
  assert.deepEqual(parseAppHashRoute('#/?pillar=money'), { kind: 'home' });
  assert.deepEqual(parseAppHashRoute('#/activity?stream=nonsense'), { kind: 'activity' });
  assert.equal(parseAppHashRoute('#/topics/extra')?.kind, 'not-found');
  assert.equal(parseAppHashRoute('#/dashboard/%E0%A4%A')?.kind, 'not-found');
  assert.equal(parseAppHashRoute('#/does-not-exist')?.kind, 'not-found');
  assert.equal(parseAppHashRoute('#/entity/not-an-archetype/123')?.kind, 'not-found');
  assert.equal(parseAppHashRoute('#/entity/federal-agency/%E0%A4%A')?.kind, 'not-found');
});

test('a dashboard link and the address bar give the same URL for the same view', () => {
  const views = [
    undefined,
    { query: '', filter: 'all' },
    { query: '', filter: 'VA', tab: 'leases' },
    { query: 'solar ', filter: 'all', sort: 'sqft', dir: 'desc' as const, page: 3 },
  ];
  for (const explorer of views) {
    const link = buildDestinationHref({ kind: 'dashboard', insightId: 'awards-and-leases', explorer });
    assert.equal(buildAppRouteHash({ kind: 'insight', insightId: 'awards-and-leases', explorer }), link);
  }
  assert.equal(
    buildAppRouteHash({ kind: 'insight', insightId: 'awards-and-leases', explorer: { query: '', filter: 'VA' } }),
    '#/dashboard/awards-and-leases?filter=VA'
  );
});

test('a question mark inside a hand-typed address stays in the search text', () => {
  assert.deepEqual(parseAppHashRoute('#/search?q=what is EPA?'), { kind: 'results', query: 'what is EPA?' });
  assert.deepEqual(parseAppHashRoute('#/dashboard/gao-recommendations?q=why?&tab=x'), {
    kind: 'insight',
    insightId: 'gao-recommendations',
    explorer: { query: 'why?', filter: 'all', tab: 'x' },
  });
});

test('source pages and the About page keep one address in links, the address bar and reloads', () => {
  for (const route of [{ kind: 'about' }, { kind: 'about', page: 'use-ai' }, { kind: 'about', page: 'more-help' }, { kind: 'sources' }, { kind: 'source', sourceId: 'federal-register' }] as const) {
    assert.deepEqual(parseAppHashRoute(buildAppRouteHash(route)), route);
  }
  assert.equal(parseAppHashRoute('#/source')?.kind, 'not-found');
  assert.equal(parseAppHashRoute('#/sources/extra')?.kind, 'not-found');
  assert.equal(parseAppHashRoute('#/about/extra')?.kind, 'not-found');
});

test('every record type has a page, topics have theirs, and an unknown type has none', () => {
  assert.equal(recordTypeHref('gao-report'), '#/records/gao-report');
  assert.deepEqual(parseAppHashRoute('#/records/gao-report'), { kind: 'records', archetype: 'gao-report' });
  assert.equal(buildAppRouteHash({ kind: 'records', archetype: 'court' }), '#/records/court');
  assert.equal(recordTypeHref('atlas-concept'), '#/topics');
  assert.deepEqual(parseAppHashRoute('#/records/atlas-concept'), { kind: 'topics' });
  for (const hash of ['#/records', '#/records/nothing', '#/records/court/1']) assert.equal(parseAppHashRoute(hash)?.kind, 'not-found', hash);
});

test('Entities explorer routes round-trip canonical hashes and preserve legacy query links', () => {
  const canonicalRoutes = [
    { kind: 'entities' as const, tab: 'dossier' as const },
    { kind: 'entities' as const, tab: 'dossier' as const, entityId: 'org:acme_corp' },
    { kind: 'entities' as const, tab: 'six-degrees' as const },
    { kind: 'entities' as const, tab: 'six-degrees' as const, src: 'org:a', dst: 'person:b' },
    { kind: 'entities' as const, tab: 'power-diff' as const },
  ];
  for (const route of canonicalRoutes) {
    assert.deepEqual(parseAppHashRoute(buildAppRouteHash(route)), route);
  }
  assert.equal(buildAppRouteHash({ kind: 'entities', tab: 'dossier', entityId: 'org:acme_corp' }), '#/entities/org%3Aacme_corp');
  assert.deepEqual(parseAppHashRoute('#/entities?id=org%3Aacme_corp'), {
    kind: 'entities',
    tab: 'dossier',
    entityId: 'org:acme_corp',
  });
  assert.deepEqual(parseAppHashRoute('#/entities?view=paths&src=org%3Aa&dst=org%3Ab'), {
    kind: 'entities',
    tab: 'six-degrees',
    src: 'org:a',
    dst: 'org:b',
  });
  assert.deepEqual(parseAppHashRoute('#/entities?view=diff'), {
    kind: 'entities',
    tab: 'power-diff',
  });
  assert.deepEqual(parseLegacyEntitiesSearch('?id=ref_org%3Act_001'), {
    kind: 'entities',
    tab: 'dossier',
    entityId: 'ref_org:ct_001',
  });
  assert.deepEqual(parseLegacyEntitiesSearch('?view=paths&src=org%3A1&dst=org%3A2'), {
    kind: 'entities',
    tab: 'six-degrees',
    src: 'org:1',
    dst: 'org:2',
  });
  assert.deepEqual(parseLegacyEntitiesSearch('?view=diff'), {
    kind: 'entities',
    tab: 'power-diff',
  });
  assert.equal(parseAppHashRoute('#/entities/a/b')?.kind, 'not-found');
});

test('the report form names the page the reader came from, and only a page of this site', () => {
  const from = '#/dashboard/federal-budget?q=NASA&page=2';
  const view = parseAppHashRoute(from);
  assert.ok(view);
  const opened = parseAppHashRoute(reportHref(view));
  assert.deepEqual(opened, { kind: 'report', from });
  assert.ok(opened);
  assert.equal(reportHref(opened), buildAppRouteHash(opened));
  assert.equal(reportHref({ kind: 'home' }), '#/report');
  assert.deepEqual(parseAppHashRoute('#/report?about=idea'), { kind: 'report', idea: true });
  assert.deepEqual(parseAppHashRoute('#/report?from=https://example.com'), { kind: 'report' });
});
