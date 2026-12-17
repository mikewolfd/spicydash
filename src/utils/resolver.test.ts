import test from 'node:test';
import assert from 'node:assert/strict';
import { ALL_CIVIC_RECORDS } from '../data/extendedCivicRecords';
import { INSIGHT_DASHBOARDS, TOPIC_LENSES } from '../data/insightsAndTopics';
import { detectQueryIntent, getUniversalSuggestions } from './resolver';

test('detectQueryIntent identifies official IDs, ZIP codes, and districts accurately', () => {
  assert.equal(detectQueryIntent('43215').kind, 'zip');
  assert.equal(detectQueryIntent('43215-1234').normalized, '43215');
  assert.equal(detectQueryIntent('OH-09').kind, 'district');
  assert.equal(detectQueryIntent('2040-AG12').kind, 'rin');
  assert.equal(detectQueryIntent('RIN 2040-AG12').normalized, '2040-AG12');
  assert.equal(detectQueryIntent('FERC-2026-0148').kind, 'docket');
  assert.equal(detectQueryIntent('EPA-HQ-OW-2026-0042').kind, 'docket');
  assert.equal(detectQueryIntent('C00419822').kind, 'fec_committee');
  assert.equal(detectQueryIntent('S6OH00284').kind, 'fec_candidate');
  assert.equal(detectQueryIntent('V000142').kind, 'bioguide');
  assert.equal(detectQueryIntent('31-1184290').kind, 'ein');
  assert.equal(detectQueryIntent('1497821034').kind, 'npi');
  assert.equal(detectQueryIntent('H.R. 4182').kind, 'bill');
  assert.equal(detectQueryIntent('CIK 0001092481').kind, 'cik');
  assert.equal(detectQueryIntent('K9L4M2N8P1Q6').kind, 'uei');
});

test('getUniversalSuggestions routes ZIP codes to Place dashboard and Topics/Insights cleanly', () => {
  const zipHits = getUniversalSuggestions(
    '43215',
    ALL_CIVIC_RECORDS,
    INSIGHT_DASHBOARDS,
    TOPIC_LENSES
  );
  assert.ok(zipHits.length >= 1);
  assert.equal(zipHits[0].kind, 'record');
  if (zipHits[0].kind === 'record') {
    assert.equal(zipHits[0].record.id, 'place-oh-09');
    assert.equal(zipHits[0].matchHint, 'ZIP 43215');
  }

  const topicHits = getUniversalSuggestions(
    'Energy',
    ALL_CIVIC_RECORDS,
    INSIGHT_DASHBOARDS,
    TOPIC_LENSES
  );
  assert.ok(
    topicHits.some((h) => h.kind === 'topic' && h.topic.id === 'topic-energy')
  );

  const insightHits = getUniversalSuggestions(
    'Revolving Door',
    ALL_CIVIC_RECORDS,
    INSIGHT_DASHBOARDS,
    TOPIC_LENSES
  );
  assert.ok(
    insightHits.some(
      (h) => h.kind === 'insight' && h.insight.id === 'insight-revolving-door'
    )
  );
});
