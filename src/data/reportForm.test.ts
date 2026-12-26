import assert from 'node:assert/strict';
import test from 'node:test';
import { initFormspecEngine } from '@formspec-org/engine/init-formspec-engine';
import { createFormEngine } from '@formspec-org/engine/render';
import type { FormDefinition } from '@formspec-org/types';
import reportForm from './reportForm.json' with { type: 'json' };

await initFormspecEngine();
const openForm = () => createFormEngine(reportForm as unknown as FormDefinition);
const problems = (engine: ReturnType<typeof openForm>) =>
  (engine.getValidationReport({ profile: 'on-submit' })?.results ?? []).map(({ path }) => path);

test('only the description is required, and it starts as a mistake', () => {
  const engine = openForm();
  assert.deepEqual(problems(engine), ['details']);
  engine.setValue('details', 'The total is wrong.');
  assert.deepEqual(problems(engine), []);
  assert.equal(engine.getResponse({ profile: 'off' }).data.kind, 'mistake');
});

test('an idea has nothing to correct, so that question and its answer are left out', () => {
  const engine = openForm();
  engine.setValue('correction', 'It should say 12.');
  engine.setValue('kind', 'idea');
  assert.ok(!('correction' in engine.getResponse({ profile: 'off' }).data));
});

test('an answer that is too long is refused with a reason', () => {
  const engine = openForm();
  engine.setValue('details', 'x'.repeat(4001));
  assert.deepEqual(problems(engine), ['details']);
});
