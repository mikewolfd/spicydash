import { afterEach, beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { installTestDom, uninstallTestDom } from '../test/domSetup';
import { searchAnswer } from '../test/searchAnswer';
import type { LiveSearchMatch } from '../types/entities';
import { reconcilePinnedRows, useProgressivePinnedResults } from './useProgressivePinnedResults';

beforeEach(() => { installTestDom(); });
afterEach(async () => {
  Object.defineProperty(window, 'scrollY', { value: 0, configurable: true });
  (await import('@testing-library/react')).cleanup();
  uninstallTestDom();
});

const record = (key: string): LiveSearchMatch => ({
  key, title: key, subtitle: 'Published record', catalog: 'spicygov', dataset: 'federal-register',
  engineGroup: 'legal-policy', archetype: 'federal-rule', archetypeLabel: 'Federal rule',
});

test('control #6 — a versioned table link upgrades in place, retaining both credits and the edition count', () => {
  const first = record('2026-01234');
  const previous: LiveSearchMatch = {
    ...record('2024-08363::2024-05-10'), catalog: 'spicyregs', dataset: 'federal-register-documents',
    externalUrl: '#/table', groupId: 'edition', groupSize: 8, duplicateCount: 5,
    credits: [{ license: 'CC-BY-NC-4.0', group: '7' }],
  };
  const native: LiveSearchMatch = { ...record('2024-08363'), credits: [{ license: 'CC0-1.0' }] };
  const lower = record('lower');
  const upgraded = reconcilePinnedRows([first, previous], [native, first, lower]);
  assert.equal(upgraded.newCount, 0);
  assert.deepEqual(upgraded.matches.map((m) => m.key), [first.key, native.key, lower.key]);
  const row = upgraded.matches[1];
  assert.equal(row.catalog, 'spicygov');
  assert.equal(row.externalUrl, undefined);
  assert.equal(row.groupSize, 8);
  assert.equal(row.duplicateCount, 5);
  assert.deepEqual(row.credits, [...native.credits!, ...previous.credits!]);
  const distinct = { ...native, dataset: 'unified-agenda', externalUrl: '#/different' };
  assert.equal(reconcilePinnedRows([first, previous], [distinct, native, first, lower]).newCount, 1);
  assert.deepEqual(reconcilePinnedRows([first, previous], [first, lower]).matches.map((m) => m.key), [first.key, lower.key]);
});

test('control #6 — one grace window, append lower matches, hold higher matches until Update, reset on a new request', async (t) => {
  const { act, renderHook } = await import('@testing-library/react');
  Object.defineProperty(window, 'scrollY', { value: 240, configurable: true });
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const props = (key: string, ids: string[], livePending = true) => ({
    key, answer: searchAnswer({ query: 'water', matches: ids.map(record), livePending }),
  });
  const { result, rerender } = renderHook(({ key, answer }) =>
    useProgressivePinnedResults(key, answer, 3, 190), { initialProps: props('first', ['a']) });
  act(() => t.mock.timers.tick(100));
  rerender(props('first', ['b', 'a']));
  act(() => t.mock.timers.tick(89));
  assert.equal(result.current.matches.length, 0);
  act(() => t.mock.timers.tick(1));
  const keys = () => result.current.matches.map((m) => m.key);
  assert.deepEqual(keys(), ['b', 'a']);
  rerender(props('first', ['new', 'a', 'b', 'tail', 'below']));
  assert.deepEqual(keys(), ['b', 'a', 'tail', 'below']);
  assert.equal(result.current.newCount, 1);
  rerender(props('first', ['new', 'a', 'b', 'tail', 'below'], false));
  assert.equal(result.current.newCount, 1);
  act(() => result.current.applyRanking());
  assert.deepEqual(keys(), ['new', 'a', 'b', 'tail', 'below']);
  assert.equal(result.current.newCount, 0);
  rerender(props('retry', ['different']));
  assert.deepEqual(keys(), []);
  rerender(props('retry', ['done'], false));
  assert.deepEqual(keys(), ['done']);
});

test('auto-merges higher streaming matches smoothly while scrolled to the top', async (t) => {
  const { act, renderHook } = await import('@testing-library/react');
  Object.defineProperty(window, 'scrollY', { value: 0, configurable: true });
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const props = (key: string, ids: string[], livePending = true) => ({
    key, answer: searchAnswer({ query: 'water', matches: ids.map(record), livePending }),
  });
  const { result, rerender } = renderHook(({ key, answer }) =>
    useProgressivePinnedResults(key, answer, 3, 190), { initialProps: props('top', ['a']) });
  act(() => t.mock.timers.tick(190));
  assert.deepEqual(result.current.matches.map((m) => m.key), ['a']);
  rerender(props('top', ['new', 'a', 'b']));
  assert.deepEqual(result.current.matches.map((m) => m.key), ['new', 'a', 'b']);
  assert.equal(result.current.newCount, 0);
});
