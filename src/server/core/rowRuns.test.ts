import assert from 'node:assert/strict';
import test from 'node:test';
import { createRunFinder } from './rowRuns.ts';

test('finds where the rows of each key start, also across blocks, and a key whose rows are apart', () => {
  const finder = createRunFinder();
  finder.add(['b', 'b', 'A']);
  finder.add(['a', 'c', 'b']);
  assert.deepEqual([...finder.runs], [['b', [0, 2]], ['a', [2, 2]], ['c', [4, 1]]]);
  assert.deepEqual([...finder.scattered], ['b']);
});
