import assert from 'node:assert/strict';
import { afterEach, describe, it, mock } from 'node:test';
import { forgetSiteFiles, isNotFound, loadSiteFile } from './siteData.ts';

/** Answers each request with the next status; a 200 carries `{ ok: true }`. */
function answerWith(...statuses: number[]) {
  return mock.method(globalThis, 'fetch', async () => {
    const status = statuses.shift() ?? 500;
    return new Response(status === 200 ? '{"ok":true}' : 'no', {
      status,
      headers: { 'content-type': status === 200 ? 'application/json' : 'text/html' },
    });
  });
}

describe('loading a published file', () => {
  afterEach(() => {
    mock.restoreAll();
    forgetSiteFiles();
  });

  it('asks again when the host refuses for a moment', async () => {
    const fetched = answerWith(503, 200);
    assert.deepEqual(await loadSiteFile('topics'), { ok: true });
    assert.equal(fetched.mock.callCount(), 2);
  });

  it('does not ask again for a file that does not exist', async () => {
    const fetched = answerWith(404, 200);
    await assert.rejects(loadSiteFile('topics'), isNotFound);
    assert.equal(fetched.mock.callCount(), 1);
  });

  it('names the build of the page, so that no cache answers with a file of an earlier one', async () => {
    const fetched = answerWith(200);
    const holder = globalThis as { document?: unknown };
    const before = holder.document;
    holder.document = { querySelector: () => ({ content: 'abc1' }) };
    try {
      await loadSiteFile('topics');
    } finally {
      if (before === undefined) delete holder.document;
      else holder.document = before;
    }
    assert.match(String(fetched.mock.calls[0].arguments[0]), /topics\.json\.gz\?build=abc1$/);
  });
});
