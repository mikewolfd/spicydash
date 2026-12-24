import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { answer, matchNames, namesOfRecords, type SearchName } from './siteSearch.ts';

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

describe('records that search finds by name', () => {
  it('finds a nonprofit from the file of record names, next to the names of the directory', () => {
    const names = [EPA, ...namesOfRecords({ nonprofit: [['951985500', 'AARP', '501(c)(4) social welfare group · Washington, DC']] })];
    const [match] = answer('aarp', names);
    assert.deepEqual([match.archetype, match.key, match.title, match.archetypeLabel], ['nonprofit', '951985500', 'AARP', 'Nonprofit']);
  });
});
