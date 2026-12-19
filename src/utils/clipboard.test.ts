import assert from 'node:assert/strict';
import test from 'node:test';
import { copyTextToClipboard } from './clipboard.ts';

test('copyTextToClipboard returns true only when writeText resolves', async () => {
  let written = '';
  const ok = await copyTextToClipboard('SELECT 1;', {
    writeText: async (value: string) => {
      written = value;
    },
  });
  assert.equal(ok, true);
  assert.equal(written, 'SELECT 1;');
});

test('copyTextToClipboard returns false when clipboard write rejects (never reports false success)', async () => {
  const ok = await copyTextToClipboard('SELECT 1;', {
    writeText: async () => {
      throw new Error('NotAllowedError: Clipboard permission denied');
    },
  });
  assert.equal(ok, false);
});

test('copyTextToClipboard returns false when clipboard API is unavailable', async () => {
  const ok = await copyTextToClipboard('SELECT 1;', null);
  assert.equal(ok, false);
});
