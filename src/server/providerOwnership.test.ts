import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { ProviderLink } from '../types/providerOwnership.ts';
import { providerTabs, publicProviderLinks } from './providerOwnership.ts';

test('provider counts and names use the same public endpoints, regardless of duplicate row order', async () => {
  const name = (entity_id: string) => ({ entity_id, canonical_name: entity_id, audience: 'publishable' });
  async function* blocks() {
    yield [name('owner'), name('public'), name('late'), { ...name('early'), status: 'withdrawn' }];
    yield [{ ...name('late'), withdrawn: true }, name('early'), { ...name('restricted'), audience: 'restricted' }];
  }
  const link = (to: string, props: Partial<ProviderLink> = {}): ProviderLink => ({
    from: 'owner', to, role: 'Indirect owner of', date: '', grade: 'E1', assumedOpen: false, ...props,
  });
  const indirect = 'cms_indirect_owner_of';
  const transfers = 'cms_chow_successor_of';
  const groups = new Map([
    [indirect, [link('public'), link('missing'), link('early'), link('late'), link('restricted'),
      link('public', { assumedOpen: true }), link('public', { grade: 'E4' })]],
    [transfers, [link('public', { from: 'late' })]],
  ]);
  const { names, counts, links } = await publicProviderLinks(groups, blocks(), new Set(['public']));
  assert.deepEqual([...names.keys()], ['owner', 'public']);
  assert.deepEqual([...counts], [[indirect, 1], [transfers, 0]]);
  assert.deepEqual(links.map(({ to }) => to), ['public', 'public', 'public']);
  assert.equal(links[0].excluded, true);
  assert.equal(links[2].excluded, undefined);
});

test('the dashboard opens on a list that has records and offers no empty list', () => {
  const link = (props: Partial<ProviderLink>): ProviderLink => ({
    from: 'owner', to: 'facility', role: 'Manages', date: '', grade: 'as-filed', assumedOpen: false, ...props,
  });
  // The release of 2026-12-26 held filings only, and the page opened on an empty list.
  const filed = providerTabs([link({})]);
  assert.equal(filed.activeTab, 'filings');
  assert.deepEqual(filed.tabs.map(({ id }) => id), ['filings']);
  assert.equal(providerTabs([link({})], 'leads').activeTab, 'filings');
  const both = [link({}), link({ grade: 'E1' }), link({ grade: 'E4' })];
  assert.equal(providerTabs(both).activeTab, 'strict');
  assert.equal(providerTabs(both, 'leads').activeTab, 'leads');
  // A possible match is never what a reader sees first, and the empty default tab stays visible so the tab bar renders.
  const leadsOnly = providerTabs([link({ grade: 'E4' })]);
  assert.equal(leadsOnly.activeTab, 'strict');
  assert.deepEqual(leadsOnly.tabs.map(({ id }) => id), ['strict', 'leads']);
  const leadsSelected = providerTabs([link({ grade: 'E4' })], 'leads');
  assert.equal(leadsSelected.activeTab, 'leads');
  assert.deepEqual(leadsSelected.tabs.map(({ id }) => id), ['strict', 'leads']);
});
