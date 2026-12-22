import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ALL_22_ARCHETYPES as ALL_ARCHETYPES,
  ENGINE_GROUP_META,
  PILLAR_ORDER,
} from '../data/archetypeRegistry';
import {
  CORE_INSIGHT_IDS,
  DASHBOARD_DIRECTORY_30,
} from '../data/dashboardDirectory.ts';
import {
  EXPANDED_24_INSIGHTS,
} from '../data/expandedInsightsRegistry';
import type { GraphEdgeRecord } from '../types/graph';
import {
  buildAgencyLineageStages,
  buildOrderedPathChain,
  countConflictRecords,
  createAtlas,
  detectRefspecIdentifier,
  extractConflictTriangles,
  resolveUltimateParent,
} from './graphKernel';
import {
  assertAllowedParquetUrl,
  BoundedLruCache,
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
    getArchetypeVisual,
    getPillarVisual,
  } = await import('./dataTypeVisuals');

  for (const arch of ALL_ARCHETYPES) {
    const visual = getArchetypeVisual(arch.id);
    assert.ok(visual.Icon, `Missing icon for ${arch.id}`);
    assert.ok(visual.shortLabel.length > 0, `Missing shortLabel for ${arch.id}`);
    assert.ok(visual.family.length > 0, `Missing family for ${arch.id}`);
  }

  for (const pillar of PILLAR_ORDER) {
    const visual = getPillarVisual(pillar);
    assert.ok(visual.Icon, `Missing icon for pillar ${pillar}`);
    assert.ok(visual.shortLabel.length > 0);
  }

  assert.notEqual(
    getArchetypeVisual('federal-agency').family,
    getArchetypeVisual('popular-act').family
  );
  assert.notEqual(
    getArchetypeVisual('popular-act').family,
    getArchetypeVisual('atlas-concept').family
  );

  assert.equal(
    formatDisplayRecordTitle('Program integrity_Medicare and State health'),
    'Program integrity: Medicare and State health'
  );
  assert.equal(formatDisplayRecordTitle('FEC_COMMITTEE_01'), 'FEC_COMMITTEE_01');
});

test('resolveUltimateParent walks subsidiary hierarchies to the top parent', () => {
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

function parentEdge(childId: string, parentId: string, childLabel = childId, parentLabel = parentId): GraphEdgeRecord {
  return {
    key: `${childId}>${parentId}`,
    relationshipType: 'ultimate_parent',
    subjectId: childId,
    subjectLabel: childLabel,
    subjectKind: 'organization',
    objectId: parentId,
    objectLabel: parentLabel,
    objectKind: 'organization',
    conflict: false,
    sourceCatalog: 'spicyentities',
  };
}

test('resolveUltimateParent claims no parent when companies name each other', () => {
  const edges = [parentEdge('a', 'b', 'Alpha Co', 'Beta Co'), parentEdge('b', 'a', 'Beta Co', 'Alpha Co'), parentEdge('c', 'a', 'Gamma Co', 'Alpha Co')];
  for (const [id, name] of [['a', 'Alpha Co'], ['b', 'Beta Co'], ['c', 'Gamma Co']]) {
    assert.deepEqual(resolveUltimateParent(id, edges), { parentId: id, parentName: name, subsidiaryIds: [] });
  }
});

test('resolveUltimateParent names a top-level company, and never shows a raw ID', () => {
  const top = 'org:4d85ec915cdd5494';
  const named = resolveUltimateParent(top, [parentEdge('org:1111111111', top, 'NAPA', 'Genuine Parts Company')]);
  assert.deepEqual(named, { parentId: top, parentName: 'Genuine Parts Company', subsidiaryIds: ['org:1111111111'] });
  const unnamed = resolveUltimateParent(top, [parentEdge('org:1111111111', top, 'NAPA', top)]);
  assert.equal(unnamed.parentName, 'Organization name not listed');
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

  edges.push({
    ...edges[1],
    key: 'c3',
    relationshipType: 'former_official_of',
    subjectLabel: 'Pat Ray',
    objectLabel: 'State Department',
  });
  const items = extractConflictTriangles(edges, 10);
  assert.deepEqual(items.map((i) => [i.id, i.conflictKind]), [
    ['c1', 'relationship-conflict'],
    ['c3', 'revolving-door'],
  ]);
  // The total follows the same rule as the list, with or without a filter or a limit.
  assert.equal(countConflictRecords(edges), 2);
  assert.equal(countConflictRecords(edges, 'revolving-door'), 1);
  assert.equal(extractConflictTriangles(edges, 1).length, 1);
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

test('agency history shows a short label, keeps the research note apart, and never prints an ID', () => {
  const note =
    "the effective date of 91 FR 37779's revision; USDA's own instrument refused the fetch (HTTP 403) and was not read";
  const known = 'urn:ref:federal-register-agency:625';
  const [stage] = buildAgencyLineageStages(known, new Map([[known, 'Food and Nutrition Administration']]), [], [
    { event_id: 'e', effective_date: '2026-06-24', date_basis: note, originals: ['urn:ref:federal-register-agency:99'], result: known },
  ]);
  assert.equal(stage.label, 'An agency not in the current directory → Food and Nutrition Administration');
  assert.equal(stage.detail, 'Recorded in the federal agency registry');
  assert.equal(stage.sourceNote, note);

  const [successor] = buildAgencyLineageStages('urn:ag:old', new Map(), [{ original: 'urn:ag:old', successor: known }], []);
  assert.equal(successor.label, 'Succeeded by an agency not in the current directory');
});

test('createAtlas translates concepts across schemes via SKOS links', () => {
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

  const hits = createAtlas(concepts, relations).search('energy', 'all', 10);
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

test('Registry invariants: all 23 archetypes and all 30 insights across registered categories exist with zero em dashes and no schema leakage', () => {
  assert.equal(ALL_ARCHETYPES.length, 23);
  const archIds = new Set(ALL_ARCHETYPES.map((a) => a.id));
  assert.equal(archIds.size, 23);

  for (const a of ALL_ARCHETYPES) {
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

  const coreInsights = DASHBOARD_DIRECTORY_30.filter((d) => CORE_INSIGHT_IDS.has(d.id));
  assert.equal(coreInsights.length, 6);
  assert.equal(EXPANDED_24_INSIGHTS.length, 24);
  const all30 = DASHBOARD_DIRECTORY_30;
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

