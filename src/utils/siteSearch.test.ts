import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { matchNames, type SearchName } from './siteSearch.ts';

const EPA: SearchName = {
  match: { archetype: 'federal-agency', archetypeLabel: 'Federal agency', engineGroup: 'organizations', catalog: 'refspec', key: 'epa', title: 'Environmental Protection Agency', subtitle: '' },
  also: ['EPA'],
  codes: ['EPA'],
};

describe('why a search result matched', () => {
  it('says so for an official code', () => {
    const [match] = matchNames([EPA], 'epa');
    assert.equal(match.matchReason, 'Its official code or short name is “EPA”');
  });

  it('says so for a name', () => {
    const [match] = matchNames([EPA], 'environmental protection');
    assert.equal(match.matchReason, 'Name');
  });
});
