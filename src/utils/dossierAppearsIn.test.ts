import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import type { LiveArchetypeDossier } from '../types/entities.ts';
import type { GraphEdgeRecord } from '../types/graph.ts';
import type { DataTableSection } from '../types/visualizations.ts';
import {
  buildDossierAppearsIn,
  buildDossierPolicyTopics,
  DASHBOARD_BY_SOURCE_TABLE,
} from './dossierAppearsIn.ts';

function dossier(overrides: Partial<LiveArchetypeDossier>): LiveArchetypeDossier {
  return {
    key: 'urn:ref:federal-register-agency:221',
    archetype: 'federal-agency',
    archetypeLabel: 'Federal agency',
    engineGroup: 'organizations',
    title: 'Health and Human Services Department',
    subtitle: 'HHS',
    catalogSources: ['spicygov'],
    servingTable: 'agency_profiles',
    rollupMode: 'parent',
    supportsParentRollup: true,
    conflictCount: 0,
    plainSummary: '',
    whyItMatters: '',
    identifiers: [],
    stats: [],
    relationships: [],
    tables: [],
    ddkTables: [],
    ...overrides,
  };
}

function table(sourceTable: string, totalMatches: number, rows: DataTableSection['rows'] = []): DataTableSection {
  return { id: sourceTable, title: '', subtitle: '', sourceTable, totalMatches, columns: [], rows };
}

function edge(relationshipType: string, index: number): GraphEdgeRecord {
  return {
    key: `${relationshipType}:${index}`,
    relationshipType,
    subjectId: `person:${index}`,
    subjectLabel: `Person ${index}`,
    subjectKind: 'person',
    objectId: 'org:self',
    objectLabel: 'Self',
    objectKind: 'organization',
    conflict: false,
    sourceCatalog: 'spicyentities',
  };
}

test('"Appears in" makes no row-count promise that the linked dashboard cannot keep', () => {
  const items = buildDossierAppearsIn(
    dossier({
      tables: [table('oira_reviews', 6490), table('executive_order_observations', 130)],
      relationships: Array.from({ length: 32 }, (_, i) => edge('testified_representing', i)),
    })
  );
  assert.deepEqual(items.map((i) => i.slug), [
    'federal-rulemaking',
    'executive-orders-and-statements',
    'hearings-and-witnesses',
  ]);
  for (const item of items) assert.doesNotMatch(item.countLabel, /\d/);
  assert.equal(items[0].href, '#/dashboard/federal-rulemaking?q=Health+and+Human+Services+Department&tab=reviews');
  // The orders tab searches titles, and few titles name the agency.
  assert.equal(items[1].href, '#/dashboard/executive-orders-and-statements?tab=orders');
  // This dashboard reads only part of its table, so a name search could come back empty.
  assert.equal(items[2].href, '#/dashboard/hearings-and-witnesses?tab=witnesses');
});

test('a place links to its state\'s leases', () => {
  const [leases] = buildDossierAppearsIn(
    dossier({
      key: 'VA-08',
      archetype: 'place-district',
      title: 'Congressional District 8 (119th Congress), Virginia',
      tables: [table('gsa_iolp_leases', 73), table('fec_election_results', 87)],
    })
  );
  assert.equal(leases.href, '#/dashboard/awards-and-leases?filter=VA&tab=leases');
  assert.equal(leases.countLabel, 'Browse Virginia');
});

test('the link opens the tab that holds most of the records', () => {
  const [item] = buildDossierAppearsIn(
    dossier({
      archetype: 'corporate-family',
      relationships: [edge('ultimate_parent', 0), ...Array.from({ length: 9 }, (_, i) => edge('officer_of', i + 1))],
    })
  );
  assert.equal(item.tab, 'interlocks');
  assert.equal(item.count, 9);
  assert.match(item.href, /tab=interlocks/);
});

test('a profile with no matching records claims no dashboard', () => {
  assert.deepEqual(buildDossierAppearsIn(dossier({ archetype: 'federal-judge', title: 'Thad J. Collins' })), []);
});

test('every source table used by a profile builder is mapped by its exact name', () => {
  const root = join(import.meta.dirname, '../server/dossiers');
  const used = new Set<string>();
  for (const entry of readdirSync(root, { recursive: true, encoding: 'utf8' })) {
    if (!entry.endsWith('.ts') || entry.endsWith('.test.ts')) continue;
    for (const match of readFileSync(join(root, entry), 'utf8').matchAll(/sourceTable: '([^']+)'/g)) {
      used.add(match[1]);
    }
  }
  assert.ok(used.size > 20, `only ${used.size} tables found`);
  assert.deepEqual([...used].filter((name) => !(name in DASHBOARD_BY_SOURCE_TABLE)), []);
});

test('policy topics come from the policy areas on the record\'s own bills', () => {
  const bill = (id: string, policy: string) => ({ id, cells: { policy } });
  const topics = buildDossierPolicyTopics(
    dossier({
      archetype: 'member-of-congress',
      title: 'David McCormick',
      tables: [
        table('congress_bills', 49, [
          bill('1', 'Finance and Financial Sector'),
          bill('2', 'International Affairs'),
          bill('3', 'Finance and Financial Sector'),
          bill('4', '—'),
          bill('5', 'Private Legislation'),
        ]),
      ],
    })
  );
  assert.deepEqual(topics.map((t) => t.href), [
    '#/topic/finance-and-financial-sector',
    '#/topic/international-affairs',
  ]);
});

test('words in a name or summary never produce a policy topic', () => {
  const cases = [
    dossier({ archetype: 'executive-order', title: 'Executive Order 13771: Reducing Regulation and Controlling Regulatory Costs' }),
    dossier({ archetype: 'corporate-family', title: 'Senate Energy Health Bank LLC', plainSummary: 'Medicare drug prices in Congress' }),
    dossier({ archetype: 'lobbyist-witness', title: 'Justice Smith' }),
  ];
  for (const record of cases) assert.deepEqual(buildDossierPolicyTopics(record), []);

  const judge = buildDossierPolicyTopics(dossier({ archetype: 'federal-judge', title: 'Justice Clarence Thomas' }));
  assert.deepEqual(judge.map((t) => t.name), ['Law']);
});

test('an executive order shown as a text still leads to the dashboard that lists it', () => {
  const [item] = buildDossierAppearsIn(dossier({ archetype: 'executive-order', key: '14108', title: 'Executive Order 14108' }));
  assert.equal(item?.slug, 'executive-orders-and-statements');
  assert.equal(item?.tab, 'orders');
});
