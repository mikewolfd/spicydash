import assert from 'node:assert/strict';
import test from 'node:test';
import { DASHBOARD_CATALOG_26 } from '../data/dashboardCatalog.ts';
import type { LiveArchetypeDossier, TopicBriefingPayload } from '../types/entities.ts';
import { aiQuestionsOfDashboard, aiQuestionsOfRecord, aiQuestionsOfTopic, GENERAL_AI_QUESTIONS } from './aiQuestions.ts';
import { buildAskAiPrompt } from './aiPromptBuilder.ts';

const topicOf = (facts: Partial<TopicBriefingPayload>) =>
  aiQuestionsOfTopic({ slug: 'animals', name: 'Animals', rules: null, reports: null, totalBills: 0, ...facts } as TopicBriefingPayload);

test('every dashboard has three different questions of its own', () => {
  for (const { slug } of DASHBOARD_CATALOG_26) {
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
  const withNotes = DASHBOARD_CATALOG_26.flatMap(({ slug }) => aiQuestionsOfDashboard(slug))
    .filter(({ question }) => buildAskAiPrompt(question).includes('fr-docket-links'))
    .map(({ label }) => label);
  assert.ok(withNotes.length > 0);
  assert.ok(withNotes.every((label) => /public comments/.test(label)));
});

test('a topic asks only what its records can answer, starting with who commented', () => {
  assert.deepEqual(topicOf({}), []);
  assert.match(topicOf({ totalBills: 4 })[0].label, /bills/);
  const lobbied = topicOf({ lobbyingSummary: { issueCodes: ['ANI'] } as TopicBriefingPayload['lobbyingSummary'] });
  assert.match(lobbied[0].question, /the issue code ANI\./);
  const health = topicOf({ slug: 'health', name: 'Health', totalBills: 9, rules: {} as TopicBriefingPayload['rules'] });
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
