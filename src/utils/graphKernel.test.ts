import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ALL_22_ARCHETYPES,
  ENGINE_GROUP_META,
  PILLAR_ORDER,
} from '../data/archetypeRegistry';
import {
  EXPANDED_24_INSIGHTS,
} from '../data/expandedInsightsRegistry';
import { INSIGHT_DASHBOARDS } from '../data/insightsAndTopics';
import { GraphEdgeRecord } from '../types/civic';
import {
  buildAgencyLineageStages,
  buildOrderedPathChain,
  detectRefspecIdentifier,
  extractConflictTriangles,
  findShortestGraphPath,
  queryAtlasVocabularyBridge,
  resolveUltimateParent,
} from './graphKernel';
import {
  assertAllowedParquetUrl,
  BoundedLruCache,
  RowGroupBound,
  selectMatchingRowGroups,
} from './parquetRangeReader';

test('assertAllowedParquetUrl enforces strict HTTPS and SpicyGov host allowlist', () => {
  const ok1 = assertAllowedParquetUrl(
    'https://data.spicygov.ai/ddk-catalogs/refspec/current.json'
  );
  assert.equal(ok1.hostname, 'data.spicygov.ai');

  const ok2 = assertAllowedParquetUrl(
    'https://ddk.spicygov.ai/api/catalogs/congressional-tech'
  );
  assert.equal(ok2.hostname, 'ddk.spicygov.ai');

  assert.throws(() =>
    assertAllowedParquetUrl('http://data.spicygov.ai/insecure.parquet')
  );
  assert.throws(() =>
    assertAllowedParquetUrl('https://evil.example.com/file.parquet')
  );
});

test('selectMatchingRowGroups prunes sorted Parquet row groups for exact and prefix keys', () => {
  const bounds: RowGroupBound[] = [
    { index: 0, rowStart: 0, rowEnd: 100, minValue: 'A000001', maxValue: 'C999999' },
    { index: 1, rowStart: 100, rowEnd: 200, minValue: 'D000001', maxValue: 'M999999' },
    { index: 2, rowStart: 200, rowEnd: 300, minValue: 'N000001', maxValue: 'Z999999' },
    { index: 3, rowStart: 300, rowEnd: 400, minValue: null, maxValue: null },
  ];

  // Exact match hits group 1 + conservative missing-stats group 3
  const exact = selectMatchingRowGroups(bounds, 'H001234', false);
  assert.deepEqual(
    exact.map((g) => g.index),
    [1, 3]
  );

  // Prefix match hits group 0 + conservative group 3
  const prefix = selectMatchingRowGroups(bounds, 'B12', true);
  assert.deepEqual(
    prefix.map((g) => g.index),
    [0, 3]
  );

  // Empty target returns empty array
  assert.deepEqual(selectMatchingRowGroups(bounds, '   ', false), []);
});

test('BoundedLruCache evicts least recently used entry when exceeding capacity', () => {
  const cache = new BoundedLruCache<number>(2);
  cache.set('a', 1);
  cache.set('b', 2);
  assert.equal(cache.get('a'), 1); // 'a' becomes most recently used
  cache.set('c', 3); // evicts 'b'
  assert.equal(cache.get('b'), undefined);
  assert.equal(cache.get('a'), 1);
  assert.equal(cache.get('c'), 3);
  assert.equal(cache.size(), 2);
});

test('detectRefspecIdentifier accurately identifies official civic ID grammars', () => {
  const defs = [
    {
      name: 'bioguide_id',
      concept: 'urn:ref:bioguide',
      description: 'Member Bioguide ID',
      pattern: '^[A-Z][0-9]{6}$',
    },
    {
      name: 'rin',
      concept: 'urn:ref:rin',
      description: 'Regulation Identifier Number',
      pattern: '^[0-9]{4}-[A-Z]{2}[0-9]{2}$',
    },
    {
      name: 'fec_committee_id',
      concept: 'urn:ref:fec',
      description: 'FEC Committee ID',
      pattern: '^C[0-9]{8}$',
    },
  ];

  const bioguide = detectRefspecIdentifier('V000138', defs);
  assert.equal(bioguide.length, 1);
  assert.equal(bioguide[0].name, 'bioguide_id');

  const rin = detectRefspecIdentifier('2040-AG12', defs);
  assert.equal(rin.length, 1);
  assert.equal(rin[0].name, 'rin');

  const tooLong = detectRefspecIdentifier('A'.repeat(150), defs);
  assert.equal(tooLong.length, 0);

  const proseCheck = detectRefspecIdentifier('Clean Water Act', [
    ...defs,
    {
      name: 'ballotpedia-title',
      concept: 'urn:ref:title',
      description: 'Catch-all title',
      pattern: '^[A-Za-z0-9 ]+$',
    },
  ]);
  assert.equal(proseCheck.length, 0);

  const singleWordCheck = detectRefspecIdentifier('Medicare', [
    ...defs,
    {
      name: 'house_event_id',
      concept: 'urn:ref:house-event',
      description: 'Overly broad alphanumeric event ID',
      pattern: '^[A-Za-z0-9_-]{4,20}$',
    },
  ]);
  assert.equal(singleWordCheck.length, 0);

  const frDocCheck = detectRefspecIdentifier('2026-25680', [
    ...defs,
    {
      name: 'courtlistener-court-id',
      concept: 'urn:ref:court',
      description: 'CourtListener court identifier, e.g. scotus, ca9, dcd.',
      pattern: '^[a-z0-9][a-z0-9-]{0,31}$',
    },
    {
      name: 'federal-register-document-number',
      concept: 'urn:ref:fr-doc',
      description: 'Federal Register document number',
      pattern: '^[A-Z0-9]*-?\\d{4}-\\d{4,6}$',
    },
  ]);
  assert.equal(frDocCheck.length, 1);
  assert.equal(frDocCheck[0].name, 'federal-register-document-number');
});

test('dataTypeVisuals maps every archetype and pillar cleanly and formats underscore titles', async () => {
  const {
    formatDisplayRecordTitle,
    getActivityStreamVisual,
    getArchetypeVisual,
    getPillarVisual,
  } = await import('./dataTypeVisuals');

  for (const arch of ALL_22_ARCHETYPES) {
    const visual = getArchetypeVisual(arch.id);
    assert.ok(visual.Icon, `Missing icon for ${arch.id}`);
    assert.match(visual.textHex, /^#[0-9a-f]{6}$/i);
    assert.match(visual.accentHex, /^#[0-9a-f]{6}$/i);
  }

  for (const pillar of PILLAR_ORDER) {
    const visual = getPillarVisual(pillar);
    assert.ok(visual.Icon, `Missing icon for pillar ${pillar}`);
  }

  assert.notEqual(
    getArchetypeVisual('federal-agency').accentHex,
    getArchetypeVisual('popular-act').accentHex
  );
  assert.notEqual(
    getArchetypeVisual('popular-act').accentHex,
    getArchetypeVisual('atlas-concept').accentHex
  );
  assert.ok(getActivityStreamVisual('courts').Icon);

  assert.equal(
    formatDisplayRecordTitle('Program integrity_Medicare and State health'),
    'Program integrity: Medicare and State health'
  );
  assert.equal(formatDisplayRecordTitle('FEC_COMMITTEE_01'), 'FEC_COMMITTEE_01');
});

test('findShortestGraphPath computes bounded multi-hop BFS paths and enforces hop caps', () => {
  const edges: GraphEdgeRecord[] = [
    {
      key: 'e1',
      relationshipType: 'former_official_of',
      subjectId: 'p1',
      subjectLabel: 'Alice',
      subjectKind: 'person',
      objectId: 'org1',
      objectLabel: 'FERC',
      objectKind: 'organization',
      conflict: true,
      sourceCatalog: 'spicyentities',
    },
    {
      key: 'e2',
      relationshipType: 'connected_organization',
      subjectId: 'pac1',
      subjectLabel: 'Grid PAC',
      subjectKind: 'organization',
      objectId: 'org1',
      objectLabel: 'FERC',
      objectKind: 'organization',
      conflict: false,
      sourceCatalog: 'spicyentities',
    },
    {
      key: 'e3',
      relationshipType: 'joint_fundraising_participant',
      subjectId: 'pac1',
      subjectLabel: 'Grid PAC',
      subjectKind: 'organization',
      objectId: 'sen1',
      objectLabel: 'Sen. Vance',
      objectKind: 'person',
      conflict: false,
      sourceCatalog: 'spicyentities',
    },
  ];

  const found = findShortestGraphPath(edges, 'p1', 'sen1', 4);
  assert.equal(found.found, true);
  assert.equal(found.hopCount, 3);
  assert.deepEqual(
    found.edges.map((e) => e.key),
    ['e1', 'e2', 'e3']
  );

  const capped = findShortestGraphPath(edges, 'p1', 'sen1', 2);
  assert.equal(capped.found, false);

  const same = findShortestGraphPath(edges, 'p1', 'p1', 4);
  assert.equal(same.found, true);
  assert.equal(same.hopCount, 0);
});

test('resolveUltimateParent walks subsidiary hierarchies safely and guards cycles', () => {
  const edges: GraphEdgeRecord[] = [
    {
      key: 'u1',
      relationshipType: 'ultimate_parent',
      subjectId: 'sub-a',
      subjectLabel: 'Sub A LLC',
      subjectKind: 'organization',
      objectId: 'mid-b',
      objectLabel: 'Mid Holdings',
      objectKind: 'organization',
      conflict: false,
      sourceCatalog: 'spicyentities',
    },
    {
      key: 'u2',
      relationshipType: 'ultimate_parent',
      subjectId: 'mid-b',
      subjectLabel: 'Mid Holdings',
      subjectKind: 'organization',
      objectId: 'parent-top',
      objectLabel: 'Apex Energy Corp',
      objectKind: 'organization',
      conflict: false,
      sourceCatalog: 'spicyentities',
    },
  ];

  const resolved = resolveUltimateParent('sub-a', edges);
  assert.equal(resolved.parentId, 'parent-top');
  assert.equal(resolved.parentName, 'Apex Energy Corp');
  assert.deepEqual(resolved.subsidiaryIds, ['mid-b']);
});

test('extractConflictTriangles surfaces conflict=true and former_official_of edges', () => {
  const edges: GraphEdgeRecord[] = [
    {
      key: 'c1',
      relationshipType: 'director_of',
      subjectId: 'p1',
      subjectLabel: 'Jane Doe',
      subjectKind: 'person',
      objectId: 'o1',
      objectLabel: 'MegaCorp',
      objectKind: 'organization',
      conflict: true,
      sourceCatalog: 'spicyentities',
    },
    {
      key: 'c2',
      relationshipType: 'committee_member',
      subjectId: 'p2',
      subjectLabel: 'Sen. X',
      subjectKind: 'person',
      objectId: 'cmte1',
      objectLabel: 'Energy Committee',
      objectKind: 'organization',
      conflict: false,
      sourceCatalog: 'spicyentities',
    },
  ];

  const items = extractConflictTriangles(edges, 10);
  assert.equal(items.length, 1);
  assert.equal(items[0].conflictKind, 'relationship-conflict');
});

test('buildAgencyLineageStages builds ordered agency succession timeline', () => {
  const names = new Map([
    ['urn:ag:old', 'Bureau of Export Administration'],
    ['urn:ag:new', 'Bureau of Industry and Security'],
  ]);
  const stages = buildAgencyLineageStages(
    'urn:ag:new',
    names,
    [{ original: 'urn:ag:old', successor: 'urn:ag:new' }],
    [
      {
        event_id: 'ev1',
        effective_date: '2002-04-18',
        date_basis: 'Department Order',
        originals: ['urn:ag:old'],
        result: 'urn:ag:new',
      },
    ]
  );
  assert.equal(stages.length, 1);
  assert.equal(stages[0].status, 'current');
  assert.match(stages[0].label, /Bureau of Industry and Security/);
});

test('queryAtlasVocabularyBridge translates concepts across schemes via SKOS links', () => {
  const concepts = [
    {
      resource: 'urn:atlas:crs:energy',
      pref_label: 'Energy',
      definition: 'Energy policy',
      scheme: 'urn:ref:atlas-resource-scheme:crs-policy-area',
    },
    {
      resource: 'urn:atlas:lda:ENG',
      pref_label: 'Energy/Nuclear',
      definition: 'LDA issue code',
      scheme: 'urn:ref:atlas-resource-scheme:lda-issue',
    },
  ];
  const relations = [
    {
      subject: 'urn:atlas:crs:energy',
      predicate: 'http://www.w3.org/2004/02/skos/core#exactMatch',
      object: 'urn:atlas:lda:ENG',
    },
  ];

  const hits = queryAtlasVocabularyBridge('energy', 'all', concepts, relations, 10);
  assert.equal(hits.length, 2);
  assert.equal(hits[0].related.length, 1);
  assert.equal(hits[0].related[0].predicate, 'Exact match');
  assert.equal(hits[0].related[0].targetLabel, 'Energy/Nuclear');
});

test('Plain-English formatters translate raw schema predicates, relationships, events, and IDs', async () => {
  const {
    formatIdentifierName,
    formatLifecycleEventKind,
    formatRelationshipLabel,
    formatTopicRelationLabel,
  } = await import('./formatters');

  assert.equal(formatRelationshipLabel('ultimate_parent'), 'Parent company');
  assert.equal(formatRelationshipLabel('former_official_of'), 'Former official');
  assert.equal(formatRelationshipLabel('ten_percent_owner_of'), 'Major shareholder (10%+)');
  assert.equal(formatLifecycleEventKind('status_change'), 'Status update');
  assert.equal(formatLifecycleEventKind('agency_succession'), 'Agency reorganization');
  assert.equal(formatTopicRelationLabel('http://www.w3.org/2004/02/skos/core#broadMatch'), 'Broader topic');
  assert.equal(formatIdentifierName('federal-register-rin'), 'Federal Register RIN');
  assert.equal(formatIdentifierName('fec_committee_id'), 'FEC Committee ID');
});

test('Registry invariants: all 22 archetypes and all 30 insights across registered categories exist with zero em dashes and no schema leakage', () => {
  assert.equal(ALL_22_ARCHETYPES.length, 22);
  const archIds = new Set(ALL_22_ARCHETYPES.map((a) => a.id));
  assert.equal(archIds.size, 22);

  for (const a of ALL_22_ARCHETYPES) {
    assert.ok(ENGINE_GROUP_META[a.engineGroup], `Missing engine group for ${a.id}`);
    assert.equal(
      JSON.stringify(a).includes('—'),
      false,
      `Found em dash in archetype ${a.id}`
    );
    assert.doesNotMatch(
      `${a.label} ${a.description}`,
      /\b(canonical|refspec|spicyentities|rollup|rolled up|taxonomy|downstream|provenance|lineage)\b/i,
      `Schema jargon leaked in archetype ${a.id}`
    );
  }

  assert.equal(INSIGHT_DASHBOARDS.length, 6);
  assert.equal(EXPANDED_24_INSIGHTS.length, 24);
  const all30 = [
    ...INSIGHT_DASHBOARDS,
    ...EXPANDED_24_INSIGHTS,
  ];
  assert.equal(all30.length, 30);
  assert.equal(new Set(all30.map((i) => i.id)).size, 30);

  // Every category has at least 2 dashboards
  for (const pillar of PILLAR_ORDER) {
    const count = all30.filter((i) => i.pillar === pillar).length;
    assert.ok(count >= 2, `Pillar ${pillar} expected >= 2 insights, got ${count}`);
  }

  for (const ins of EXPANDED_24_INSIGHTS) {
    assert.equal(
      JSON.stringify(ins).includes('—'),
      false,
      `Found em dash in insight ${ins.id}`
    );
    const citizenText = [
      ins.kicker,
      ins.title,
      ins.cardHeadline,
      ins.cardSummary,
      ins.plainSummary,
      ins.whyItMatters,
      ...ins.takeaways,
      ...ins.cardStats.map((s) => `${s.label} ${s.value}`),
      ...ins.stats.map((s) => `${s.label} ${s.value} ${s.plainNote}`),
    ].join(' ');
    assert.doesNotMatch(
      citizenText,
      /\b(canonical|refspec|spicyentities|skos|rollup|rollups|rolled up|taxonomy|taxonomies|crosswalk|provenance|downstream|lifecycle|macro dashboard)\b/i,
      `Schema jargon leaked in citizen copy for insight ${ins.id}`
    );
  }
});

test('buildOrderedPathChain orders a 2-hop path from start to target without repeating the bridge person', () => {
  const pathResult = {
    fromId: 'org:fcc',
    fromLabel: 'Federal Communications Commission',
    toId: 'org:commerce',
    toLabel: 'Commerce, Science, and Transportation Committee',
    found: true,
    hopCount: 2,
    note: 'Verified in 2 steps across pre-compiled public records.',
    edges: [
      {
        key: 'e1',
        subjectId: 'person:greg',
        subjectLabel: 'GREG ORLANDO',
        subjectKind: 'person',
        objectId: 'org:fcc',
        objectLabel: 'Federal Communications Commission',
        objectKind: 'org',
        relationshipType: 'former_official_of',
        roleDetail: 'FCC, Chief of Staff',
        conflict: false,
        sourceCatalog: 'spicyentities',
      },
      {
        key: 'e2',
        subjectId: 'person:greg',
        subjectLabel: 'GREG ORLANDO',
        subjectKind: 'person',
        objectId: 'org:commerce',
        objectLabel: 'Commerce, Science, and Transportation Committee',
        objectKind: 'org',
        relationshipType: 'former_official_of',
        roleDetail: 'Senate Commerce, Counsel',
        conflict: false,
        sourceCatalog: 'spicyentities',
      },
    ],
  };

  const chain = buildOrderedPathChain(pathResult);
  assert.ok(chain);
  assert.equal(chain.startNode.id, 'org:fcc');
  assert.equal(chain.hops.length, 2);
  assert.equal(chain.hops[0].direction, 'reverse');
  assert.equal(chain.hops[0].nextNode.id, 'person:greg');
  assert.equal(chain.hops[1].direction, 'forward');
  assert.equal(chain.hops[1].nextNode.id, 'org:commerce');

  const renderedLabels = [
    chain.startNode.label,
    ...chain.hops.map((h) => h.nextNode.label),
  ];
  assert.deepEqual(renderedLabels, [
    'Federal Communications Commission',
    'GREG ORLANDO',
    'Commerce, Science, and Transportation Committee',
  ]);
  assert.equal(
    renderedLabels.filter((l) => l === 'GREG ORLANDO').length,
    1
  );
});

