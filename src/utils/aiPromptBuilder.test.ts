import test from 'node:test';
import assert from 'node:assert/strict';
import { AI_CATALOG_URL } from '../config/catalogUrls.ts';
import { AI_SKILL_MESSAGE, buildAskAiPrompt, buildProposeDashboardGithubUrl } from './aiPromptBuilder.ts';

test('the prompt names the list of tables and DuckDB, and leaves room for a question typed after pasting', () => {
  const blank = buildAskAiPrompt('  ');
  assert.ok(blank.includes(AI_CATALOG_URL));
  assert.match(blank, /DuckDB/);
  assert.ok(blank.endsWith('My first question: '));
  assert.ok(buildAskAiPrompt(' Who runs the FCC? ').endsWith('My first question: Who runs the FCC?'));
});

test('the prompt holds for later questions, and explains the comments table only when asked about comments', () => {
  const plain = buildAskAiPrompt('Who runs the FCC?');
  assert.match(plain, /every question I ask after it in this chat/);
  assert.doesNotMatch(plain, /comments-index/);
  const comments = buildAskAiPrompt('Who commented on this rule?');
  assert.match(comments, /comments-index/);
  assert.match(comments, /Don't name private people/);
});

test('the prompt asks for claims to be checked with queries, and says what may be worked out', () => {
  const prompt = buildAskAiPrompt('Who runs the FCC?');
  assert.match(prompt, /Match each one to a query result from this question/);
  assert.match(prompt, /You can add up, compare and group/);
  assert.match(prompt, /projections/);
});

test('the prompt and the skill message both say where to look before calling something missing', () => {
  for (const text of [buildAskAiPrompt('Who runs the FCC?'), AI_SKILL_MESSAGE]) {
    for (const table of ['congress-bills', 'cbo-spending-detail', 'hearing-transcripts']) assert.ok(text.includes(`"${table}"`));
    assert.match(text, /search the list again with other words/);
  }
});

test('buildProposeDashboardGithubUrl generates a valid static GitHub issue draft URL', () => {
  const url = buildProposeDashboardGithubUrl();
  assert.ok(url.startsWith('https://github.com/mikewolfd/spicygov/issues/new?'));
  const parsed = new URL(url);
  assert.equal(parsed.searchParams.get('title'), 'Dashboard idea');
  assert.ok(parsed.searchParams.get('body')?.includes('What question should this dashboard answer?'));
});
