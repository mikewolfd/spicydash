import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { ProviderLink } from '../types/providerOwnership.ts';
import { publicProviderLinks } from './providerOwnership.ts';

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
