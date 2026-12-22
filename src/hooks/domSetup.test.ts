import { afterEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { installTestDom, uninstallTestDom } from '../test/domSetup';

describe('test DOM', () => {
  afterEach(() => {
    uninstallTestDom();
  });

  it('undoes overrides of the clipboard, scroll position and page size', () => {
    installTestDom();
    const originalClipboard = navigator.clipboard;
    const originalInnerHeight = window.innerHeight;
    Object.defineProperty(navigator, 'clipboard', { value: undefined, configurable: true });
    Object.defineProperty(window, 'scrollY', { get: () => 1500, configurable: true });
    Object.defineProperty(window, 'innerHeight', { get: () => 123, configurable: true });
    Object.defineProperty(document.documentElement, 'scrollHeight', { get: () => 4000, configurable: true });
    uninstallTestDom();

    installTestDom();
    assert.equal(navigator.clipboard, originalClipboard);
    assert.equal(window.scrollY, 0);
    assert.equal(window.innerHeight, originalInnerHeight);
    assert.notEqual(document.documentElement.scrollHeight, 4000);
  });

  it('starts each test on a fresh history entry', () => {
    installTestDom();
    window.history.pushState({ civicEntryId: 'old' }, '', '#/topics');
    uninstallTestDom();

    installTestDom();
    assert.equal(window.history.state, null);
    assert.equal(window.location.hash, '');
  });
});
