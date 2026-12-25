import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DASHBOARD_CATALOG_26 } from '../data/dashboardCatalog.ts';
import { sisterLinkOfDashboard, sisterLinkOfRecord, sisterLinkOfTopic } from './sisterLinks.ts';

test('a bill links to its own page, from the first Congress that site covers', () => {
  assert.equal(sisterLinkOfRecord('bill-diff', '119-hr-3514')?.url, 'https://congress.spicygov.ai/bills/119/hr3514/');
  assert.equal(sisterLinkOfRecord('bill-diff', '116-hjres-1')?.url, 'https://congress.spicygov.ai/bills/116/hjres1/');
  assert.equal(sisterLinkOfRecord('bill-diff', '111-hr-3590'), undefined);
  assert.equal(sisterLinkOfRecord('bill-diff', 'pl-119-21'), undefined);
});

test('a hearing links to the hearings of its Congress', () => {
  assert.equal(sisterLinkOfRecord('hearing-video', 'CHRG-119hhrg65790')?.url, 'https://congress.spicygov.ai/hearings/119/');
  assert.equal(sisterLinkOfRecord('hearing-video', 'CHRG-115hhrg1'), undefined);
});

test('a state and its districts link to the elections of the state', () => {
  assert.equal(sisterLinkOfRecord('place-district', 'OH')?.url, 'https://vote.civictechdc.org/places/oh/');
  assert.equal(sisterLinkOfRecord('place-district', 'NJ-05')?.question, 'How were elections run in New Jersey?');
  assert.equal(sisterLinkOfRecord('place-district', 'GU-00'), undefined);
  assert.equal(sisterLinkOfRecord('federal-agency', 'OH'), undefined);
});

test('only topics about voting link to the elections site', () => {
  assert.ok(sisterLinkOfTopic('Elections, voting, political campaign regulation'));
  assert.equal(sisterLinkOfTopic('Health'), undefined);
  assert.equal(sisterLinkOfTopic('Selective service'), undefined);
});

test('three dashboards carry a line', () => {
  const slugs = DASHBOARD_CATALOG_26.map(({ slug }) => slug).filter(sisterLinkOfDashboard);
  assert.deepEqual(slugs.sort(), ['campaign-committees-and-groups', 'hearings-and-witnesses', 'lobbying-and-outside-spending']);
});
