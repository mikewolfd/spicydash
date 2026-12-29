import assert from 'node:assert/strict';
import test from 'node:test';
import { readConnectionCount } from './connectionCount.ts';

test('states the number of connections in words, and nothing when it is missing', () => {
  assert.equal(readConnectionCount({ connections: 8_312_345 }), '8.3 million');
  assert.equal(readConnectionCount({ connections: 0 }), null);
  assert.equal(readConnectionCount(null), null);
});
