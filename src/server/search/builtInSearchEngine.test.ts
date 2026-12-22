import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import test from 'node:test';
import express from 'express';
import { searchAnswer } from '../../test/searchAnswer.ts';
import type { SearchEngine, TopicLens } from '../../types/entities.ts';
import { registerCatalogRoutes } from '../routes/catalogRoutes.ts';
import { describeQueryFormat, matchSitePages } from './builtInSearchEngine.ts';

const topic = (id: string, name: string): TopicLens => ({ id, name, subtitle: '', keywords: [name.toLowerCase()] });
const TOPICS = [
  topic('health', 'Health'),
  topic('environmental-protection', 'Environmental Protection'),
  topic('economics-and-public-finance', 'Economics and Public Finance'),
];

test('a nickname promotes the pages it stands for', () => {
  assert.deepEqual(matchSitePages('climate change', TOPICS).topics, [
    { id: 'environmental-protection', promoted: true },
  ]);
  const drugs = matchSitePages(' Drug prices ', TOPICS);
  assert.deepEqual(drugs.topics, [{ id: 'health', promoted: true }]);
  assert.deepEqual(drugs.dashboards.filter((d) => d.promoted), [{ id: 'medicare-medicaid-drugs', promoted: true }]);
});

test('pages that fit the words are listed without promotion', () => {
  assert.deepEqual(matchSitePages('health', TOPICS).topics, [{ id: 'health' }]);
  assert.ok(matchSitePages('bankruptcy', TOPICS).dashboards.length > 0);
  assert.ok(matchSitePages('bankruptcy', TOPICS).dashboards.every((d) => !d.promoted));
});

test('no page is listed for an empty, one-letter or unsupported query', () => {
  for (const query of ['', ' ', 'h', '20001']) {
    assert.deepEqual(matchSitePages(query, TOPICS), { topics: [], dashboards: [] }, query);
  }
});

test('the ID format is named only when the query has one', () => {
  assert.deepEqual(describeQueryFormat('2060-av09'), { label: 'Regulation ID (RIN)', value: '2060-AV09' });
  assert.equal(describeQueryFormat('clean water'), undefined);
});

test('/api/search passes the query to whichever engine it is given and returns its answer', async () => {
  const asked: unknown[] = [];
  const answer = searchAnswer({ query: 'pfizer', dashboards: [{ id: 'federal-budget' }] });
  const engine: SearchEngine = {
    search: async (query, options) => {
      asked.push([query, options]);
      return answer;
    },
  };
  const app = express();
  registerCatalogRoutes(app, engine);
  const server = app.listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  try {
    const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    assert.deepEqual(await (await fetch(`${base}/api/search?q=pfizer`)).json(), answer);
    await fetch(`${base}/api/search?q=pfizer&exact=1`);
    assert.deepEqual(asked, [['pfizer', { exact: false }], ['pfizer', { exact: true }]]);
  } finally {
    server.closeAllConnections();
    server.close();
  }
});
