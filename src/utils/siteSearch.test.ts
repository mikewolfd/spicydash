import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { answer, fileSearchNames, matchNames, namesOfRecords, wordFilesFor, type SearchName } from './siteSearch.ts';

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

describe('names that a search loads by word', () => {
  const law = (title: string): SearchName => ({
    match: { archetype: 'popular-act', archetypeLabel: 'Federal law', engineGroup: 'legal-policy', catalog: 'refspec', key: title, title, subtitle: '' },
  });
  const member = (key: string, title: string, currentlyServing: boolean): SearchName => ({
    match: { archetype: 'member-of-congress', archetypeLabel: 'Member of Congress', engineGroup: 'people', catalog: 'spicyentities', key, title, subtitle: '', rank: { bioguide: key, currentlyServing } },
    codes: [key],
  });
  const all = [EPA, law('Clean Water Act'), law('Foreign Intelligence Surveillance Act of 1978'), member('H000609', 'William Hill', false), member('P000197', 'Nancy Pelosi', true)];
  const { always, byWord } = fileSearchNames(all);
  // A search for words that no name has finds an empty file, not a missing one.
  for (const file of wordFilesFor('zzzznonexistent99999')) assert.deepEqual(byWord.get(file), []);

  it('always loads the agencies and the sitting members, and files the rest', () => {
    assert.deepEqual(always.map(({ match }) => match.title), ['Environmental Protection Agency', 'Nancy Pelosi']);
  });

  it('gives the same answers as the whole list', () => {
    const answers = ['clean wat', 'clean water act', 'hill william', 'H000609', 'fisa', 'pelosi', 'epa'];
    for (const query of answers) {
      const names = [...always, ...wordFilesFor(query).flatMap((file) => byWord.get(file) ?? [])];
      const keysOf = (from: SearchName[]) => answer(query, from).map(({ key }) => key);
      assert.ok(keysOf(all).length > 0, query);
      assert.deepEqual(keysOf(names), keysOf(all), query);
    }
  });
});
