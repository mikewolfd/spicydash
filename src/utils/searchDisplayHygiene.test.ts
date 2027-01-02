import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  cleanCardSnippet,
  cleanRelatedRecordLabel,
  containsRawMachineLeak,
  formatFacetBooleanLabel,
  formatHumanDate,
  hasQuotedPhrase,
  humanizeSourceSlug,
  isHiddenInternalFacetField,
  isHiddenInternalFacetValue,
  normalizeQuotedQuery,
  stripAllQuotes,
  stripInternalIndexArtifacts,
  stripSearchMarkup,
} from './searchDisplayHygiene.ts';

describe('searchDisplayHygiene (ss-1dvx)', () => {
  it('strips full HTML documents, Teams wrapper tags, broken leading > fragments, and decodes entities once', () => {
    const teams =
      '<!DOCTYPE html> <html> <head><title>Hidden</title></head> <body> <p><span data-teams="true">Agency&rsquo;s guidance &amp; standards &amp;#39;kept&amp;#39;.</span></p></body></html>';
    const cleaned = stripSearchMarkup(teams);
    assert.equal(cleaned, 'Agency\u2019s guidance & standards &#39;kept&#39;.');
    assert.equal(containsRawMachineLeak(cleaned), false);

    const broken = '> <html> <head> </head> <body> <p>Updates 23 CFR part 771.</p></body></html>';
    assert.equal(stripSearchMarkup(broken), 'Updates 23 CFR part 771.');
    assert.equal(stripSearchMarkup('> 5% threshold'), '> 5% threshold');
  });

  it('removes 64-char SHA-256 hashes, urn:ref: URNs, mangled urnref tokens, raw token runs, and array indices', () => {
    const raw =
      'urn:ref:atlas-release:v3:0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef urnrefsourceconceptv2abc 202421560 202409 1557af24 Business Combinations · 2025-06008 · 0';
    const cleaned = stripInternalIndexArtifacts(raw);
    assert.equal(cleaned, 'Business Combinations · 2025-06008');
    assert.equal(containsRawMachineLeak(cleaned), false);

    assert.equal(
      cleanRelatedRecordLabel('Federal Register Cfr References · 2025-06008 · 0'),
      'Federal Register Cfr References · 2025-06008'
    );
    assert.equal(cleanCardSnippet('Matched live public records'), '');
    assert.equal(cleanCardSnippet('0.1 MB downloaded so far'), '');
  });

  it('maps internal source slugs, resource-scheme URNs, and booleans to plain English', () => {
    assert.equal(humanizeSourceSlug('mods'), 'GovInfo');
    assert.equal(humanizeSourceSlug('govinfo'), 'GovInfo');
    assert.equal(humanizeSourceSlug('house_xml'), 'House XML');
    assert.equal(humanizeSourceSlug('senate_page'), 'Senate Committee');
    assert.equal(humanizeSourceSlug('congress_gov'), 'Congress.gov');
    assert.equal(humanizeSourceSlug('gao_listing'), 'GAO Listing');
    assert.equal(humanizeSourceSlug('gao_r_package'), 'GAO Report Package');
    assert.equal(humanizeSourceSlug('DOL_EBSA_EIN_PN'), 'DOL Form 5500');
    assert.equal(humanizeSourceSlug('Dol-ebsa-form5500-sch-c'), 'DOL Form 5500 Schedule C');
    assert.equal(humanizeSourceSlug('name_organization'), 'Organization name');
    assert.equal(
      humanizeSourceSlug('urn:ref:atlas-resource-scheme:us-civic-agencies'),
      'U.S. Civic Agencies'
    );
    assert.equal(humanizeSourceSlug('urn:ref:atlas-resource-scheme:cfr-subject-index'), 'CFR Subject Index');
    assert.equal(
      humanizeSourceSlug('urn:ref:atlas-resource-scheme:treasury-account-symbol-structure'),
      'Treasury Account Symbols'
    );
    assert.equal(humanizeSourceSlug('urn:ref:atlas-resource-scheme:usc-popular-names'), 'Popular Act Names');
    assert.equal(humanizeSourceSlug('urn:ref:atlas-release:v3:abc'), '');

    assert.equal(isHiddenInternalFacetField('source_release'), true);
    assert.equal(isHiddenInternalFacetField('agency_code'), false);
    assert.equal(
      isHiddenInternalFacetValue('release', 'urn:ref:atlas-release:v3:' + 'a'.repeat(64)),
      true
    );
    assert.equal(isHiddenInternalFacetValue('hash', 'b'.repeat(64)), true);
    assert.equal(formatFacetBooleanLabel('Significant', 'false'), 'Not economically significant');
    assert.equal(formatFacetBooleanLabel('Significant', 'true'), 'Economically significant');
  });

  it('normalizes duplicate outer quotes and formats human dates', () => {
    assert.equal(normalizeQuotedQuery('""Stafford Act Section 408""'), '"Stafford Act Section 408"');
    assert.equal(stripAllQuotes('""Stafford Act Section 408""'), 'Stafford Act Section 408');
    assert.equal(hasQuotedPhrase('""Stafford Act Section 408""'), true);
    assert.equal(hasQuotedPhrase('Stafford Act Section 408'), false);
    assert.equal(formatHumanDate('2026-03-14'), 'Mar 14, 2026');
  });
});
