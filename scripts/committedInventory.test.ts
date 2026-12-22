import assert from 'node:assert/strict';
import test from 'node:test';
import { checkRepoStandards } from './check-standards.ts';

// In a file of its own because it reads the whole repository, which takes seconds: the time
// limit of `npm test` counts for a whole test file.
test('Rule 17: the committed inventory matches this repository', () => {
  const hits = checkRepoStandards(process.cwd()).violations.filter((v) => v.rule === 'csv-inventory-coverage');
  assert.deepEqual(hits, []);
});
