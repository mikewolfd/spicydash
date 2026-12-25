import test from 'node:test';
import assert from 'node:assert/strict';
import { AI_CATALOG_URL } from '../config/catalogUrls.ts';
import { buildAskAiPrompt, buildProposeDashboardGithubUrl } from './aiPromptBuilder.ts';

test('the prompt names the list of tables and DuckDB, and leaves room for a question typed after pasting', () => {
  const blank = buildAskAiPrompt('  ');
  assert.ok(blank.includes(AI_CATALOG_URL));
  assert.match(blank, /DuckDB/);
  assert.ok(blank.endsWith('My question: '));
  assert.ok(buildAskAiPrompt(' Who runs the FCC? ').endsWith('My question: Who runs the FCC?'));
});

test('buildProposeDashboardGithubUrl generates a valid static GitHub issue draft URL', () => {
  const url = buildProposeDashboardGithubUrl();
  assert.ok(url.startsWith('https://github.com/mikewolfd/spicygov/issues/new?'));
  const parsed = new URL(url);
  assert.equal(parsed.searchParams.get('title'), 'Dashboard idea');
  assert.ok(parsed.searchParams.get('body')?.includes('What question should this dashboard answer?'));
});
