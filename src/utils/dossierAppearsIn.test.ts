import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import type { LiveArchetypeDossier } from '../types/entities.ts';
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

test('"Appears in" makes no row-count promise that the linked dashboard cannot keep', () => {
  // The orders tab searches titles, few of which name the agency, so it gets no link
  const items = buildDossierAppearsIn(
    dossier({
      tables: [table('oira_reviews', 6490), table('executive_order_observations', 130)],
    })
  );
  assert.deepEqual(items.map((i) => i.slug), [
    'federal-rulemaking',
  ]);
  for (const item of items) assert.doesNotMatch(item.countLabel, /\d/);
  assert.equal(items[0].href, '#/dashboard/federal-rulemaking?q=Health+and+Human+Services+Department&tab=reviews');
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
  assert.equal(leases.countLabel, 'See Virginia');
});

test('the link opens the tab that holds most of the records', () => {
  const [item] = buildDossierAppearsIn(
    dossier({
      archetype: 'corporate-family',
      tables: [table('oira_reviews', 1), table('oira_meetings', 9)],
    })
  );
  assert.equal(item.tab, 'meetings');
  assert.equal(item.count, 9);
  assert.match(item.href, /tab=meetings/);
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
    dossier({ archetype: 'federal-judge', title: 'Justice Clarence Thomas' }),
  ];
  for (const record of cases) assert.deepEqual(buildDossierPolicyTopics(record), []);
});

test('a search of the meeting log uses the name as the log spells it', () => {
  const [item] = buildDossierAppearsIn(
    dossier({
      archetype: 'corporate-family',
      title: 'Eli Lilly & Co.',
      tables: [table('oira_meetings', 1, [{ id: 'm', cells: { org: 'Eli Lilly and Company' } }])],
    })
  );
  assert.match(decodeURIComponent(item.href.replaceAll('+', ' ')), /Eli Lilly and Company/);
});
