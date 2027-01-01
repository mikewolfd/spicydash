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
        url: 'https://govdataatlas.com/#/x',
        viewedOn,
      }),
      'GovInfo and Congress.gov, Congressional hearing transcripts, records from 1961 to Dec 9, 2026, “Congressional hearings”, via GovData Atlas, https://govdataatlas.com/#/x, viewed Dec 3, 2026.'
    );
  });

  it('leaves out what is not known instead of guessing', () => {
    assert.equal(citedSourceOfTable('no_such_table'), null);
    assert.equal(
      buildCitation({ source: null, title: 'Page', url: 'https://govdataatlas.com/', viewedOn }),
      '“Page”, via GovData Atlas, https://govdataatlas.com/, viewed Dec 3, 2026.'
    );
  });
});
