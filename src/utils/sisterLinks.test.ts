import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DAD_POINTER_URL } from '../config/catalogUrls.ts';
import { isAllowedDdkEndpointUrl } from './api.ts';
import { DASHBOARD_CATALOG } from '../data/dashboardCatalog.ts';
import { sisterLinkOfDashboard, sisterLinkOfRecord, sisterLinkOfTopic } from './sisterLinks.ts';

test('a bill links to its own page, from the first Congress that site covers', () => {
  assert.equal(sisterLinkOfRecord({ archetype: 'bill-diff', key: '119-hr-3514' })?.url, 'https://congress.govdataatlas.com/bills/119/hr3514/');
  assert.equal(sisterLinkOfRecord({ archetype: 'bill-diff', key: '116-hjres-1' })?.url, 'https://congress.govdataatlas.com/bills/116/hjres1/');
  assert.equal(sisterLinkOfRecord({ archetype: 'bill-diff', key: '111-hr-3590' }), undefined);
  assert.equal(sisterLinkOfRecord({ archetype: 'bill-diff', key: 'pl-119-21' }), undefined);
});

test('a hearing links to its own page when its meeting is known, else to the hearings of its Congress', () => {
  assert.equal(
    sisterLinkOfRecord({ archetype: 'hearing-video', key: 'CHRG-119hhrg65790', congressEventId: '119508' })?.url,
    'https://congress.govdataatlas.com/hearings/119508/'
  );
  assert.equal(sisterLinkOfRecord({ archetype: 'hearing-video', key: 'CHRG-119hhrg65790' })?.url, 'https://congress.govdataatlas.com/hearings/119/');
  assert.equal(sisterLinkOfRecord({ archetype: 'hearing-video', key: 'CHRG-115hhrg1' }), undefined);
});

test('district links preserve the district and state links stay at the state level', () => {
  assert.equal(sisterLinkOfRecord({ archetype: 'place-district', key: 'OH' })?.url, 'https://vote.civictechdc.org/places/oh/');
  assert.equal(sisterLinkOfRecord({ archetype: 'place-district', key: 'NJ-05' })?.question, 'How were elections run in New Jersey?');
  assert.equal(sisterLinkOfRecord({ archetype: 'place-district', key: 'GU-00' }), undefined);
  for (const key of ['OH-01', 'oh-1', 'OH-3901']) {
    assert.equal(sisterLinkOfRecord({ archetype: 'place-district', key })?.url,
      'https://vote.civictechdc.org/places/oh/districts/1');
  }
  assert.equal(sisterLinkOfRecord({ archetype: 'place-district', key: 'OH-99' }), undefined);
});

test('at-large districts use their published slug and Puerto Rico has only a territory page', () => {
  for (const [key, path] of [
    ['AK-00', 'ak/districts/at-large'],
    ['AK-AL', 'ak/districts/at-large'],
    ['DC-00', 'dc/districts/at-large'],
    ['DC-AL', 'dc/districts/at-large'],
    ['PR', 'pr/'],
    ['PR-00', 'pr/'],
  ]) {
    assert.equal(sisterLinkOfRecord({ archetype: 'place-district', key })?.url,
      `https://vote.civictechdc.org/places/${path}`, key);
  }
});

test('only topics about voting link to the elections site', () => {
  assert.ok(sisterLinkOfTopic('Elections, voting, political campaign regulation'));
  assert.equal(sisterLinkOfTopic('Health'), undefined);
  assert.equal(sisterLinkOfTopic('Selective service'), undefined);
});

test('three dashboards carry a line', () => {
  const slugs = DASHBOARD_CATALOG.map(({ slug }) => slug).filter(sisterLinkOfDashboard);
  assert.deepEqual(slugs.sort(), ['campaign-committees-and-groups', 'hearings-and-witnesses', 'lobbying-and-outside-spending']);
});

test('sister links use known routes, encode references, and never widen the DDK host allowlist', () => {
  assert.equal(isAllowedDdkEndpointUrl(DAD_POINTER_URL), true);
  assert.equal(isAllowedDdkEndpointUrl('https://dad.spicygov.ai.example.com/'), false);
  assert.equal(isAllowedDdkEndpointUrl('http://dad.spicygov.ai/'), false);
  assert.equal(sisterLinkOfRecord({ archetype: 'member-of-congress', key: 'B001319' })?.url,
    'https://congress.govdataatlas.com/lawmakers/B001319/');
  assert.equal(sisterLinkOfRecord({ archetype: 'member-of-congress', key: '../x' }), undefined);
  assert.equal(sisterLinkOfRecord({ archetype: 'federal-rule', key: '2070-AL33' })?.url,
    'https://govdataatlas.com/rules/rin/2070-AL33');
  assert.equal(sisterLinkOfRecord({ archetype: 'federal-rule', key: 'not-a-rin' })?.url,
    'https://govdataatlas.com/rules/');
  assert.equal(sisterLinkOfRecord({ archetype: 'corporate-family', key: 'org:1' }), undefined);
  assert.equal(sisterLinkOfRecord({ archetype: 'corporate-family', key: 'local-only' }), undefined);
  for (const archetype of ['popular-act', 'federal-agency', 'atlas-concept'] as const) {
    assert.equal(sisterLinkOfRecord({ archetype, key: 'A & B' })?.url, 'https://ref.formspec.org/search/?q=A%20%26%20B');
  }
  assert.equal(sisterLinkOfRecord({ archetype: 'federal-agency', key: 'urn:ref:agency:1' })?.url,
    'https://ref.formspec.org/record/?id=urn%3Aref%3Aagency%3A1');
});
