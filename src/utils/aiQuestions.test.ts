import assert from 'node:assert/strict';
import test from 'node:test';
import { DASHBOARD_CATALOG } from '../data/dashboardCatalog.ts';
import type { LiveArchetypeDossier, TopicBriefingPayload } from '../types/entities.ts';
import {
  ABOUT_AI_QUESTIONS,
  aiQuestionsOfDashboard,
  aiQuestionsOfRecord,
  aiQuestionsOfTopic,
  GENERAL_AI_QUESTIONS,
  HOME_AI_QUESTIONS,
} from './aiQuestions.ts';
import { buildAskAiPrompt } from './aiPromptBuilder.ts';

const topicOf = (facts: Partial<TopicBriefingPayload>) =>
  aiQuestionsOfTopic({ slug: 'animals', name: 'Animals', rules: null, reports: null, movingBills: [], ...facts } as TopicBriefingPayload);

test('every dashboard has three different questions of its own', () => {
  for (const { slug } of DASHBOARD_CATALOG) {
    const questions = aiQuestionsOfDashboard(slug);
    assert.notEqual(questions, GENERAL_AI_QUESTIONS, slug);
    assert.equal(new Set(questions.map(({ label }) => label)).size, 3, slug);
    for (const { label, question } of questions) {
      assert.match(label, /^[A-Z].*\?$/, slug);
      assert.ok(question.startsWith(label), slug);
    }
  }
  assert.equal(aiQuestionsOfDashboard('no-such-dashboard'), GENERAL_AI_QUESTIONS);
});

test('only questions about public comments bring the notes on the comments table', () => {
  const withNotes = DASHBOARD_CATALOG.flatMap(({ slug }) => aiQuestionsOfDashboard(slug))
    .filter(({ question }) => buildAskAiPrompt(question).includes('fr-docket-links'))
    .map(({ label }) => label);
  assert.ok(withNotes.length > 0);
  assert.ok(withNotes.every((label) => /public comments/.test(label)));
});

test('Home and About each offer three distinct starter questions, with comments notes only where relevant', () => {
  for (const [name, questions] of [
    ['HOME_AI_QUESTIONS', HOME_AI_QUESTIONS],
    ['ABOUT_AI_QUESTIONS', ABOUT_AI_QUESTIONS],
  ] as const) {
    assert.equal(questions.length, 3, name);
    assert.equal(new Set(questions.map(({ label }) => label)).size, 3, name);
    for (const { label, question } of questions) {
      assert.match(label, /^[A-Z].*\?$/, name);
      assert.ok(question.startsWith(label), name);
    }
  }
  const rulesQuestion = HOME_AI_QUESTIONS.find(({ label }) => /public comments/.test(label));
  assert.ok(rulesQuestion, 'HOME_AI_QUESTIONS includes RULES_WITH_MOST_COMMENTS');
  assert.ok(buildAskAiPrompt(rulesQuestion.question).includes('My question is about public comments'));
  assert.ok(buildAskAiPrompt(rulesQuestion.question).includes('fr-docket-links'));
  for (const { label, question } of [...HOME_AI_QUESTIONS, ...ABOUT_AI_QUESTIONS]) {
    if (question === rulesQuestion.question) continue;
    assert.ok(!buildAskAiPrompt(question).includes('fr-docket-links'), label);
  }
});

test('a topic asks only what its records can answer, starting with who commented', () => {
  assert.deepEqual(topicOf({}), []);
  assert.match(topicOf({ movingBills: [{}] as TopicBriefingPayload['movingBills'] })[0].label, /bills/);
  const lobbied = topicOf({ lobbyingSummary: { issueCodes: ['ANI'] } as TopicBriefingPayload['lobbyingSummary'] });
  assert.match(lobbied[0].question, /the issue code ANI\./);
  const health = topicOf({ slug: 'health', name: 'Health', movingBills: [{}] as TopicBriefingPayload['movingBills'], rules: {} as TopicBriefingPayload['rules'] });
  assert.match(health[0].label, /^Who commented on a rule about “Health”/);
  assert.match(health[1].label, /Medicare/);
});

test('a record’s question names it as the tables do', () => {
  const [own, ...others] = aiQuestionsOfRecord({
    archetype: 'bill-diff', key: '119-hr-1', title: 'H.R. 1: One Big Beautiful Bill Act',
  } as LiveArchetypeDossier);
  assert.match(own.question, /the bill “H\.R\. 1: One Big Beautiful Bill Act” \(119-hr-1\)/);
  assert.equal(others.length, 2);
  // Questions about a person who holds no public office never name them.
  const provider = aiQuestionsOfRecord({ archetype: 'healthcare-provider', key: '1', title: 'Pat Doe' } as LiveArchetypeDossier);
  assert.ok(provider.every(({ question }) => !question.includes('Pat Doe')));
});
