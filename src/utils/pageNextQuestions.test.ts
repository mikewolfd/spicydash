import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { DASHBOARD_DIRECTORY_26 } from '../data/dashboardDirectory.ts';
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
      'What is the bigger picture behind “Defense Contracting: Actions Needed”?'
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
    const budget = DASHBOARD_DIRECTORY_26.find((d) => d.id === 'federal-budget');
    assert.ok(budget);
    const headline = 'FY 2025 federal spending totaled $7.01T';
    const hintFor = (dataSource: 'live' | 'directory') =>
      buildHomeNextQuestions([{ ...budget, cardHeadline: headline, dataSource }], null).find(
        (q) => q.href === '#/dashboard/federal-budget'
      )?.hint;
    assert.equal(hintFor('live'), headline);
    assert.notEqual(hintFor('directory'), headline);
  });
});

describe('findCloseMatches', () => {
  it('finds a renamed dashboard by the words it shares', () => {
    const [first] = findCloseMatches('insight-medicare-drug', DASHBOARD_DIRECTORY_26, []);
    assert.equal(first.href, '#/dashboard/medicare-medicaid-drugs');
  });

  it('suggests nothing when no word matches', () => {
    assert.deepEqual(findCloseMatches('#/zzzqqq', DASHBOARD_DIRECTORY_26, []), []);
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
