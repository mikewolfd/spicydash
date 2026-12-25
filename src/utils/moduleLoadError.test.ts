import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { uncachedPageUrl } from './moduleLoadError';

describe('uncachedPageUrl', () => {
  it('keeps the page and its filters, and changes only the version', () => {
    assert.equal(uncachedPageUrl('https://example.test/#/topic/health?tab=rules', 'a1'), 'https://example.test/?v=a1#/topic/health?tab=rules');
    assert.equal(uncachedPageUrl('https://example.test/?v=a1&entity=x#/about', 'b2'), 'https://example.test/?v=b2&entity=x#/about');
  });
});
