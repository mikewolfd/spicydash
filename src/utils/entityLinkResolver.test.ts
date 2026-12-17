import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildDestinationHref,
  isFederalBillString,
  isIdentifierLikeQuery,
  isNonLinkableValue,
  resolveVerifiedDestination,
} from './entityLinkResolver.ts';

test('returns plain none for loose labels, ambiguous abbreviations, cohorts, and bare 5-digit IDs', () => {
  const plainCases: Array<{ text: string; colKey?: string; colLabel?: string }> = [
    { text: 'Eliquis', colKey: 'drug', colLabel: 'Drug' },
    { text: 'VA', colKey: 'agency', colLabel: 'Agency' },
    { text: 'CMS cohorts', colKey: 'cohort', colLabel: 'Cohort' },
    { text: 'Board Directors', colKey: 'entity', colLabel: 'Organization' },
    { text: '12345', colKey: 'lobbyist_id', colLabel: 'LDA Lobbyist ID' },
    { text: '43215' },
    { text: 'Lockheed Martin Corp', colKey: 'entity', colLabel: 'Organization' },
    { text: 'Jane Doe', colKey: 'official', colLabel: 'Official / Subject' },
    { text: 'Acme Broadband Coalition', colKey: 'filer', colLabel: 'Filer' },
    { text: '24-30', colKey: 'proceeding', colLabel: 'Proceeding' },
    { text: 'H.R. 8883, Test Act', colKey: 'bill', colLabel: 'Bill' },
    { text: '2024 Main Edition', colKey: 'edition', colLabel: 'Code Edition' },
  ];

  for (const tc of plainCases) {
    assert.deepEqual(
      resolveVerifiedDestination(tc.text, {
        colKey: tc.colKey,
        colLabel: tc.colLabel,
      }),
      { kind: 'none' },
      `Expected "${tc.text}" (${tc.colLabel ?? 'no col'}) to stay plain text`
    );
  }
});

test('honors explicit destinations and canonical typed identifiers', () => {
  assert.deepEqual(
    resolveVerifiedDestination('EPA', {
      destination: {
        kind: 'archetype',
        archetype: 'federal-agency',
        key: 'EPA',
      },
    }),
    { kind: 'archetype', archetype: 'federal-agency', key: 'EPA' }
  );

  assert.deepEqual(
    resolveVerifiedDestination('Clean Water Act', {
      explicitArchetype: 'popular-act',
      explicitKey: 'Clean Water Act',
    }),
    { kind: 'archetype', archetype: 'popular-act', key: 'Clean Water Act' }
  );

  assert.deepEqual(
    resolveVerifiedDestination(
      'urn:ref:federal-register-agency:environmental-protection-agency'
    ),
    {
      kind: 'archetype',
      archetype: 'federal-agency',
      key: 'urn:ref:federal-register-agency:environmental-protection-agency',
    }
  );

  assert.deepEqual(resolveVerifiedDestination('org:abcdef123456'), {
    kind: 'archetype',
    archetype: 'corporate-family',
    key: 'org:abcdef123456',
  });

  assert.deepEqual(resolveVerifiedDestination('person:abcdef123456'), {
    kind: 'archetype',
    archetype: 'lobbyist-witness',
    key: 'person:abcdef123456',
  });

  assert.deepEqual(resolveVerifiedDestination('EO 14443'), {
    kind: 'archetype',
    archetype: 'executive-order',
    key: '14443',
  });

  assert.deepEqual(resolveVerifiedDestination('Executive Order 12866'), {
    kind: 'archetype',
    archetype: 'executive-order',
    key: '12866',
  });

  assert.deepEqual(
    resolveVerifiedDestination('Rulemaking & Regulation', {
      targetRecordId: 'insight-rulemaking',
    }),
    { kind: 'dashboard', insightId: 'insight-rulemaking' }
  );

  const topicDest = resolveVerifiedDestination('Energy & Clean Grid');
  assert.equal(topicDest.kind, 'topic');
});

test('resolves self-describing official identifiers to substantiated external source links', () => {
  const rin = resolveVerifiedDestination('2040-AG12');
  assert.equal(rin.kind, 'external');
  if (rin.kind === 'external') {
    assert.ok(rin.url.includes('federalregister.gov'));
  }

  const gao = resolveVerifiedDestination('GAO-26-107952');
  assert.equal(gao.kind, 'external');
  if (gao.kind === 'external') {
    assert.equal(gao.url, 'https://www.gao.gov/products/gao-26-107952');
  }

  const chrg = resolveVerifiedDestination('CHRG-119hhrg58123');
  assert.equal(chrg.kind, 'external');
  if (chrg.kind === 'external') {
    assert.equal(
      chrg.url,
      'https://www.govinfo.gov/app/details/CHRG-119hhrg58123'
    );
  }

  const crpt = resolveVerifiedDestination('CRPT-119hrpt412');
  assert.equal(crpt.kind, 'external');
  if (crpt.kind === 'external') {
    assert.equal(
      crpt.url,
      'https://www.govinfo.gov/app/details/CRPT-119hrpt412'
    );
  }

  const fec = resolveVerifiedDestination('C00123456');
  assert.equal(fec.kind, 'external');
  if (fec.kind === 'external') {
    assert.equal(fec.url, 'https://www.fec.gov/data/committees/?q=C00123456');
  }

  const bioguide = resolveVerifiedDestination('S000148');
  assert.equal(bioguide.kind, 'external');
  if (bioguide.kind === 'external') {
    assert.equal(
      bioguide.url,
      'https://bioguide.congress.gov/search/bio/S000148'
    );
  }

  const docket = resolveVerifiedDestination('EPA-HQ-OW-2026-0118');
  assert.equal(docket.kind, 'external');
  if (docket.kind === 'external') {
    assert.equal(
      docket.url,
      'https://www.regulations.gov/docket/EPA-HQ-OW-2026-0118'
    );
  }
});

test('keeps pure metrics, currency, percentages, dates, and generic status strings non-linkable', () => {
  const nonLinkables = [
    '$4.42B',
    '$125,000',
    '68 days',
    '42.5%',
    '2026-10-29',
    'FY 2025',
    'Dec 11, 2026',
    'N/A',
    'Conflict Flagged',
    'Recorded',
    '14 votes',
    'Board Directors',
    'CMS cohorts',
  ];

  for (const val of nonLinkables) {
    assert.equal(
      isNonLinkableValue(val),
      true,
      `Expected ${val} to be non-linkable`
    );
    assert.deepEqual(
      resolveVerifiedDestination(val),
      { kind: 'none' },
      `Expected resolveVerifiedDestination(${val}) to return none`
    );
  }
});

test('classifies identifiers and federal bills accurately and builds canonical hash hrefs', () => {
  assert.equal(isIdentifierLikeQuery('24-30'), true);
  assert.equal(isIdentifierLikeQuery('111-pn-220'), true);
  assert.equal(isIdentifierLikeQuery('CHRG-119hhrg58123'), true);
  assert.equal(isIdentifierLikeQuery('Clean Water Act'), false);

  assert.equal(isFederalBillString('H.R. 8883, Test Act'), true);
  assert.equal(isFederalBillString('S. 1042, Clean Air Modernization Act'), true);
  assert.equal(isFederalBillString('Clean Water Act'), false);

  assert.equal(
    buildDestinationHref({
      kind: 'archetype',
      archetype: 'corporate-family',
      key: 'org:abcdef123456',
    }),
    '#/entity/corporate-family/org%3Aabcdef123456'
  );
  assert.equal(
    buildDestinationHref({ kind: 'dashboard', insightId: 'insight-rulemaking' }),
    '#/dashboard/insight-rulemaking'
  );
  assert.equal(
    buildDestinationHref({ kind: 'search', query: 'Social Security' }),
    undefined
  );
});
