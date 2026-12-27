import assert from 'node:assert/strict';
import test from 'node:test';
import { buildRepoGraph } from './dagShared.ts';
import { findInventoryViolations } from './reviewInventory.ts';

// In a file of its own because it reads the whole repository, which takes seconds: the time
// limit of `npm test` counts for a whole test file. `check-standards.ts` runs the other rules.
test('Rule 17: the committed inventory matches this repository', () => {
  const root = process.cwd();
  assert.deepEqual(findInventoryViolations(root, buildRepoGraph(root, { includeAssets: true })), []);
});
