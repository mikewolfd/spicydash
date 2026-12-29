import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { PUBLISHED_DASHBOARDS } from '../data/dashboardDirectory.ts';
import type { LiveActivityItem } from '../types/entities.ts';
import { isModuleLoadError } from './moduleLoadError.ts';
import {
  buildActivityNextQuestions,
  buildHomeNextQuestions,
  findCloseMatches,
  withGeneralQuestions,
} from './pageNextQuestions.ts';

const GAO_ITEM: LiveActivityItem = {
  id: 'gao-1',
  date: '2026-06-02',
  branch: 'legislative',
  stream: 'oversight',
  title: 'Defense Contracting: Actions Needed',
  entityName: 'Department of Defense',
  entitySubtitle: 'Agency',
  outcome: 'Open',
  tone: 'neutral',
  plainDetail: '',
  stafferCitation: '',
  ddkTable: 'gao_recommendations',
  targetInsightId: 'gao-recommendations',
  targetArchetype: 'federal-agency',
  targetKey: 'DOD',
};

describe('next questions', () => {
  it('asks about the records on the activity page', () => {
    const questions = buildActivityNextQuestions([GAO_ITEM]);
    assert.equal(questions.length, 3);
    assert.equal(
      questions[0].question,
      'What else is in “Recommendations from the government’s watchdog (GAO)”?'
    );
    assert.equal(questions[1].question, 'What else is on record for Department of Defense?');
    assert.equal(questions[1].href, '#/entity/federal-agency/DOD');
  });

  it('never points a page at itself and holds no typed-in counts', () => {
    for (const href of ['#/topics', '#/activity', '#/']) {
      const questions = withGeneralQuestions([], href);
      assert.equal(questions.length, 3);
      assert.ok(questions.every((q) => q.href !== href));
      assert.ok(questions.every((q) => !/\d/.test(`${q.question} ${q.hint}`)));
    }
  });

  it('uses a dashboard figure on the home page only when it is live', () => {
    const court = PUBLISHED_DASHBOARDS.find((d) => d.id === 'supreme-court-cases');
    assert.ok(court);
    const headline = 'Since the 2020 term, 24.9% of Supreme Court decisions split 6–3, up from 9.6% in Chief Justice Roberts’s earlier terms';
    const courtLink = (dataSource: 'live' | 'directory') =>
      buildHomeNextQuestions([{ ...court, cardHeadline: headline, dataSource }]).find(
        (q) => q.href === '#/dashboard/supreme-court-cases'
      );
    assert.equal(courtLink('live')?.hint, headline);
    assert.match(courtLink('live')?.question ?? '', /split 6–3/);
    assert.notEqual(courtLink('directory')?.hint, headline);
  });
});

describe('findCloseMatches', () => {
  it('finds a renamed dashboard by the words it shares', () => {
    const [first] = findCloseMatches('insight-medicare-drug', PUBLISHED_DASHBOARDS, []);
    assert.equal(first.href, '#/dashboard/medicare-medicaid-drugs');
  });

  it('suggests nothing when no word matches', () => {
    assert.deepEqual(findCloseMatches('#/zzzqqq', PUBLISHED_DASHBOARDS, []), []);
  });
});

describe('isModuleLoadError', () => {
  it('knows the wording of each browser and leaves other faults alone', () => {
    for (const message of [
      'Failed to fetch dynamically imported module: https://example.test/a.js',
      'error loading dynamically imported module: https://example.test/a.js',
      'Importing a module script failed.',
    ]) {
      assert.equal(isModuleLoadError(new TypeError(message)), true, message);
    }
    assert.equal(isModuleLoadError(new TypeError("Cannot read properties of undefined (reading 'map')")), false);
  });
});
