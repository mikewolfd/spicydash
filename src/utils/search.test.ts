import test from 'node:test';
import assert from 'node:assert/strict';
import { CIVIC_RECORDS } from '../data/civicGraph';
import { ALL_CIVIC_RECORDS } from '../data/extendedCivicRecords';
import { INSIGHT_DASHBOARDS, TOPIC_LENSES } from '../data/insightsAndTopics';
import {
  countByBranch,
  countLinksByBranch,
  filterTimelineEvents,
  getAutocompleteSuggestions,
  resolveCrossBranchLinks,
  searchCivicRecords,
} from './search';

test('searchCivicRecords ranks exact official name first', () => {
  const hits = searchCivicRecords('Elena Vance', CIVIC_RECORDS, 'all');
  assert.ok(hits.length > 0);
  assert.equal(hits[0].record.id, 'sen-elena-vance');
});

test('searchCivicRecords matches official cross-registry IDs (Bioguide, FEC, RIN, CMS NPI)', () => {
  assert.equal(
    searchCivicRecords('C00419822', CIVIC_RECORDS)[0]?.record.id,
    'apex-energy-corp'
  );
  assert.equal(
    searchCivicRecords('2040-AG12', CIVIC_RECORDS)[0]?.record.id,
    'epa-agency'
  );
  assert.ok(
    searchCivicRecords('1497821034', CIVIC_RECORDS).some(
      (h) => h.record.id === 'meridian-health-systems'
    )
  );
  assert.equal(
    searchCivicRecords('T000518', CIVIC_RECORDS)[0]?.record.id,
    'rep-marcus-thorne'
  );
});

test('getAutocompleteSuggestions returns bounded ranked matches', () => {
  const suggestions = getAutocompleteSuggestions('Apex', CIVIC_RECORDS, 3);
  assert.ok(suggestions.length >= 2);
  assert.equal(suggestions[0].id, 'apex-energy-corp');
  assert.equal(getAutocompleteSuggestions('   ', CIVIC_RECORDS).length, 0);
});

test('resolveCrossBranchLinks resolves every link across ALL_CIVIC_RECORDS, INSIGHT_DASHBOARDS, and TOPIC_LENSES without broken targets', () => {
  const ids = new Set(ALL_CIVIC_RECORDS.map((r) => r.id));
  for (const record of ALL_CIVIC_RECORDS) {
    const resolved = resolveCrossBranchLinks(record, ALL_CIVIC_RECORDS);
    assert.equal(
      resolved.length,
      record.links.length,
      `Broken cross-branch link in ${record.id}`
    );
  }
  for (const ins of INSIGHT_DASHBOARDS) {
    for (const rid of ins.relatedRecordIds) {
      assert.ok(ids.has(rid), `Broken relatedRecordId "${rid}" in ${ins.id}`);
    }
  }
  for (const topic of TOPIC_LENSES) {
    for (const id of topic.insightIds) {
      assert.ok(INSIGHT_DASHBOARDS.some(ins => ins.id === id), `Unknown dashboard "${id}" in ${topic.id}`);
    }
  }
});

test('countByBranch, countLinksByBranch, and filterTimelineEvents compute exact counts', () => {
  const counts = countByBranch(CIVIC_RECORDS);
  assert.equal(
    counts.legislative + counts.executive + counts.judicial + counts.money,
    counts.all
  );

  const apex = CIVIC_RECORDS.find((r) => r.id === 'apex-energy-corp')!;
  const linkCounts = countLinksByBranch(apex);
  assert.equal(linkCounts.judicial, 1);
  assert.equal(linkCounts.executive, 1);
  assert.equal(linkCounts.legislative, 3);

  const execEvents = filterTimelineEvents(apex.events, 'executive');
  assert.equal(execEvents.length, 1);
  assert.equal(filterTimelineEvents(apex.events, 'all').length, apex.events.length);
});
