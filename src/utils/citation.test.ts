import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { buildCitation, citedSourceOfTable } from './citation.ts';

describe('citations', () => {
  const viewedOn = new Date(2026, 11, 3, 23, 30);

  it('gives publisher, source, dates, page, site, link and the day it was read', () => {
    assert.equal(
      buildCitation({
        source: citedSourceOfTable('hearing_transcripts'),
        coverage: 'records from 1961 to Dec 9, 2026',
        title: 'Congressional hearings',
        url: 'https://spicygov.ai/#/x',
        viewedOn,
      }),
      'GovInfo and Congress.gov, Congressional hearing transcripts, records from 1961 to Dec 9, 2026, “Congressional hearings”, via SpicyGov, https://spicygov.ai/#/x, viewed Dec 3, 2026.'
    );
  });

  it('leaves out what is not known instead of guessing', () => {
    assert.equal(citedSourceOfTable('no_such_table'), null);
    assert.equal(
      buildCitation({ source: null, title: 'Page', url: 'https://spicygov.ai/', viewedOn }),
      '“Page”, via SpicyGov, https://spicygov.ai/, viewed Dec 3, 2026.'
    );
  });
});
