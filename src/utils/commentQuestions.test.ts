import assert from 'node:assert/strict';
import test from 'node:test';
import { buildAskAiPrompt } from './aiPromptBuilder.ts';
import { commentStarterOfRecord, commentStarterOfTopic } from './commentQuestions.ts';

const COMMENTS = { label: 'Public comments', value: '1,234', plainNote: '', stafferNote: '' };

test('a rule or docket is named by the number that finds it in the tables', () => {
  const ask = (archetype: 'docket' | 'federal-rule' | 'court', key: string, stats = [COMMENTS]) =>
    commentStarterOfRecord({ archetype, key, title: 'Power plants', stats })?.question;
  assert.match(ask('docket', 'EPA-HQ-OAR-2023-0072') ?? '', /^Who commented on docket EPA-HQ-OAR-2023-0072, “Power plants”\?/);
  assert.match(ask('federal-rule', '2026-12345') ?? '', /\(Federal Register document 2026-12345\)/);
  assert.match(ask('federal-rule', '2060-AV09') ?? '', /\(RIN 2060-AV09\)/);
  assert.equal(ask('docket', 'EPA-1', []), undefined);
  assert.equal(ask('court', 'scotus'), undefined);
});

test('the written questions bring the notes on the comments table into the prompt', () => {
  assert.match(buildAskAiPrompt(commentStarterOfTopic('Health').question), /fr-docket-links/);
});
