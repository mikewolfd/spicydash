import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildAiCodingPrompt,
  buildProposeDashboardGithubUrl,
  DEFAULT_AI_QUESTION,
  FEDERATION_POINTER_URL,
  isDefaultGaoQuestion,
} from './aiPromptBuilder.ts';

test('buildAiCodingPrompt includes resolved catalog.ddk.json, federation pointer, and listed_open=true only for default GAO question', () => {
  const catalogUrl =
    'https://data.spicygov.ai/ddk-catalogs/spicy-regs/releases/abc123/catalog.ddk.json';

  assert.equal(isDefaultGaoQuestion(DEFAULT_AI_QUESTION), true);
  assert.equal(
    isDefaultGaoQuestion('Which agencies have the most open GAO recommendations?'),
    true
  );
  assert.equal(
    isDefaultGaoQuestion('Compare Medicare Part D and Medicaid drug spending for 2024'),
    false
  );

  const defaultPrompt = buildAiCodingPrompt({
    question: DEFAULT_AI_QUESTION,
    catalogDdkUrl: catalogUrl,
    releaseShortId: 'abc123',
  });
  assert.ok(defaultPrompt.includes(catalogUrl));
  assert.ok(defaultPrompt.includes(FEDERATION_POINTER_URL));
  assert.ok(defaultPrompt.includes('listed_open=true'));
  assert.ok(defaultPrompt.includes('gao_reports'));
  assert.ok(defaultPrompt.includes('release ID'));
  // The release hash stays inside the link; it is never written out for the reader.
  assert.doesNotMatch(defaultPrompt.replaceAll(catalogUrl, ''), /abc123/);

  const customQuestion = 'Which federal agencies have the longest OIRA review times?';
  const customPrompt = buildAiCodingPrompt({
    question: customQuestion,
    catalogDdkUrl: catalogUrl,
  });
  assert.ok(customPrompt.includes(customQuestion));
  assert.ok(customPrompt.includes(catalogUrl));
  assert.ok(customPrompt.includes(FEDERATION_POINTER_URL));
  assert.ok(!customPrompt.includes('listed_open=true'));
  assert.ok(!customPrompt.includes('gao_reports'));
});

test('buildProposeDashboardGithubUrl generates a valid static GitHub issue draft URL', () => {
  const url = buildProposeDashboardGithubUrl();
  assert.ok(url.startsWith('https://github.com/mikewolfd/spicygov/issues/new?'));
  const parsed = new URL(url);
  assert.equal(parsed.searchParams.get('title'), 'Dashboard idea');
  assert.ok(parsed.searchParams.get('body')?.includes('What question should this dashboard answer?'));
});
