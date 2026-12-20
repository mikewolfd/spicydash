import assert from 'node:assert/strict';
import test from 'node:test';
import { exportKeyFigures, exportVisibleRows } from './ddkBridge.ts';
import { groupDirectoryMatches } from './searchMatching.ts';
import { formatDashboardCard } from './homepageFormatting.ts';
import { DASHBOARD_DIRECTORY_30 } from '../data/dashboardDirectory.ts';
import { TOPIC_LENSES } from '../data/insightsAndTopics.ts';
import type { LiveSearchMatch } from '../types/entities.ts';

test('A directory filter contains precisely the entries counted, including explicit identifiers', () => {
  const topic: LiveSearchMatch = {
    key: 'Medicare', archetype: 'atlas-concept', archetypeLabel: 'Policy topic',
    title: 'Medicare', subtitle: '', engineGroup: 'legal-policy', catalog: 'refspec',
  };
  const named = { ...topic, key: 'Medicare Advantage' };
  const identifier = { ...topic, key: 'id123', identifierMatched: 'id123' };
  const buckets = groupDirectoryMatches([topic, identifier, named]);
  assert.deepEqual(buckets.map(b => b.label), ['Policy topic', 'Official ID']);
  assert.deepEqual(buckets[0].matches, [topic, named]);
  assert.deepEqual(buckets[1].matches, [identifier]);
});

test('Two separate time frames do not imply continuous coverage', () => {
  const card = formatDashboardCard({
    title: 'Payments', cardHeadline: '2010 recipient cohort', cardSummary: '2024 disclosures',
    updatedDate: '2026', dataSource: 'live', ddkTables: [{ tableName: 'cms_open_payments_summaries' }],
  });
  assert.equal(card.sourceAndPeriod, 'CMS Open Payments');
});

test('Key figures carry the release and scope. Table exports follow visible column and row order.', () => {
  const csv = exportKeyFigures({ id: 'case', releaseId: 'snapshot', stats: [
    { label: 'Filings', value: '1,069', plainNote: 'All years', scopeNote: 'Source rows', stafferNote: '' },
  ] });
  assert.equal(csv.split('\n')[1], 'case,Filings,"1,069",,All years,Source rows,snapshot');
  const rows = ['a', 'b', 'c'].map(id => ({ id, cells: { id, hidden: 'omit' } }));
  assert.equal(exportVisibleRows({
    id: 'records', title: 'Records', subtitle: '', columns: [{ key: 'id', label: 'ID' }], rows,
  }, [rows[2], rows[0]]), 'dataset,ID\nrecords,c\nrecords,a');
});

test('Every TOPIC_LENSES insightId resolves to a live dashboard in DASHBOARD_DIRECTORY_30', () => {
  const liveIds = new Set(DASHBOARD_DIRECTORY_30.map((d) => d.id));
  for (const topic of TOPIC_LENSES) {
    for (const id of topic.insightIds) {
      assert.ok(liveIds.has(id), `Unknown dashboard "${id}" in ${topic.id}`);
    }
  }
});
