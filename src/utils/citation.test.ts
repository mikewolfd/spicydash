import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { buildCitation, buildCitationFormats, citedSourceOfTable } from './citation.ts';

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

  it('builds APA, Chicago, and BibTeX formats with optional SHA-256 without inventing metadata', () => {
    const sha256 = 'ab'.repeat(32);
    const out = buildCitationFormats({
      source: citedSourceOfTable('cms_part_d_drug_spending'),
      coverage: '2019 to 2023',
      title: 'Medicare Part D spending',
      url: 'https://govdataatlas.com/#/dashboard/medicare-medicaid-drugs',
      viewedOn,
      sha256,
    });
    assert.match(
      out.apa,
      /^Centers for Medicare & Medicaid Services\. \(n\.d\.\)\. Medicare Part D spending/
    );
    assert.match(out.apa, /Retrieved December 3, 2026/);
    assert.match(out.apa, /SHA-256: abababababab/);
    assert.match(out.chicago, /“Medicare Part D spending\.”/);
    assert.match(out.chicago, /Accessed December 3, 2026/);
    assert.match(out.bibtex, /@misc\{govdataatlas_medicare_part_d_spending_2026,/);
    assert.match(out.bibtex, /SHA-256: ababababababababababababababababababababababababababababababab/);
  });

  it('leaves out what is not known instead of guessing', () => {
    assert.equal(citedSourceOfTable('no_such_table'), null);
    assert.equal(
      buildCitation({ source: null, title: 'Page', url: 'https://govdataatlas.com/', viewedOn }),
      '“Page”, via GovData Atlas, https://govdataatlas.com/, viewed Dec 3, 2026.'
    );
  });
});
