import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { NameAnswer } from '../../types/nameLookup.ts';
import { answerFileOf, lookupKeyOf, readAnswers } from '../../utils/nameLookup.ts';
import type { RefspecAgencyRow, RefspecPopularActRow } from '../graph/graphTypes.ts';
import { answerAgencies, answerCodes, answerLaws, answerRegulations, fileNameAnswers, type WrittenAnswer } from './nameAnswers.ts';

/** What a reader gets for these words, through the same files that the site publishes. */
function look(all: readonly WrittenAnswer[], query: string): NameAnswer[] {
  const key = lookupKeyOf(query);
  return readAnswers(fileNameAnswers(all).get(answerFileOf(key))!, key);
}

const act = (name: string, row: Partial<RefspecPopularActRow> = {}): RefspecPopularActRow => ({
  name, name_key: name.toLowerCase(), table3_key: '', usc_title: '', usc_section: '', release_point: '119-102',
  statutes_at_large_volume: '', statutes_at_large_page: '', ...row,
});
const seeAlso = (name: string, target: string) => act(name, { see_also: target, see_also_key: target.toLowerCase() });

describe('what a name of a law stands for', () => {
  const laws = answerLaws([
    act('Patient Protection and Affordable Care Act', {
      table3_key: '111-148', usc_title: '42', usc_section: '18001', statutes_at_large_volume: '124', statutes_at_large_page: '119',
    }),
    seeAlso('Obamacare', 'Affordable Care Act'),
    seeAlso('Affordable Care Act', 'Patient Protection and Affordable Care Act'),
    seeAlso('Lost Act', 'An act that is not listed'),
    seeAlso('Round Act', 'Trip Act'),
    seeAlso('Trip Act', 'Round Act'),
    act('Continuing Appropriations Act, 2012', { table3_key: '112-33' }),
    act('Continuing Appropriations Act, 2012', { table3_key: '112-36' }),
  ]);

  it('follows "see" entries to the law, with every official way to write it', () => {
    for (const query of ['obamacare', 'the Affordable Care Act', 'ACA', 'Patient Protection and Affordable Care Act']) {
      const [law, ...others] = look(laws, query);
      assert.equal(others.length, 0, query);
      assert.ok(law.kind === 'law', query);
      assert.deepEqual(
        [law.name, law.otherNames, law.publicLaw, law.usCode, law.statutesAtLarge],
        ['Patient Protection and Affordable Care Act', ['Obamacare', 'Affordable Care Act'], '111-148', '42 U.S.C. § 18001', '124 Stat. 119']
      );
    }
  });

  it('does not call acts of two years one law, however the index sends one name to the other', () => {
    const acts = answerLaws([
      act('Atomic Energy Act of 1954', { usc_title: '42', usc_section: '2011' }),
      seeAlso('Atomic Energy Act of 1946', 'Atomic Energy Act of 1954'),
      seeAlso('McMahon Atomic Energy Act', 'Atomic Energy Act of 1946'),
      seeAlso('Atomic Act', 'Atomic Energy Act of 1954'),
    ]);
    for (const query of ['Atomic Energy Act of 1946', 'McMahon Atomic Energy Act', 'Atomic Energy Act of 1954']) {
      const [law, ...others] = look(acts, query);
      assert.equal(others.length, 0, query);
      assert.ok(law.kind === 'law', query);
      assert.deepEqual(law.otherNames, ['Atomic Act']);
      assert.deepEqual(law.listedUnder, ['Atomic Energy Act of 1946', 'McMahon Atomic Energy Act']);
    }
  });

  it('has no answer for an entry that leads nowhere or in a circle', () => {
    assert.deepEqual([...look(laws, 'Lost Act'), ...look(laws, 'Round Act')], []);
  });

  it('gives each law with the same name an answer of its own', () => {
    assert.deepEqual(look(laws, 'Continuing Appropriations Act, 2012').map((law) => law.kind === 'law' && law.publicLaw), ['112-33', '112-36']);
  });

  it('has no answer for a word that every JavaScript object knows', () => {
    assert.deepEqual(look(laws, 'constructor'), []);
  });
});

describe('what became of an agency', () => {
  const agency = (id: string, name: string, short_name = ''): RefspecAgencyRow => ({
    resource_iri: id, fr_id: id, slug: id, name, short_name, parent: '', regulations_gov_codes: [], current_successors: [],
  });
  const event = (event_id: string, effective_date: string, originals: string[], result: string) => ({
    event_id, effective_date, date_basis: '', originals, result, records: [],
  });
  const agencies = answerAgencies(
    [
      agency('289', 'Minerals Management Service', 'MMS'),
      agency('568', 'Ocean Energy Management, Regulation, and Enforcement Bureau', 'BOEMRE'),
      agency('575', 'Ocean Energy Management Bureau', 'BOEM'),
      agency('576', 'Safety and Environmental Enforcement Bureau', 'BSEE'),
      agency('627', 'Marine Minerals Administration', 'MMA'),
      agency('1', 'First Office', 'OFF'),
      agency('2', 'Second Office', 'OFF'),
    ],
    [
      event('c', '2026-07-10', ['575', '576'], '627'),
      event('c', '2026-07-10', ['575', '576'], '627'),
      event('b', '2011-10-01', ['568'], '575'),
      event('b', '2011-10-01', ['568'], '576'),
      event('a', '2010-06-18', ['289'], '568'),
      event('d', '2001-01-01', ['1'], '2'),
    ]
  );

  it('tells the whole story from any agency in it, oldest first', () => {
    for (const query of ['MMS', 'boem', 'Safety and Environmental Enforcement Bureau']) {
      const [answer] = look(agencies, query);
      assert.ok(answer?.kind === 'agency', query);
      assert.deepEqual(answer.changes, [
        { date: '2010-06-18', from: ['Minerals Management Service'], to: ['Ocean Energy Management, Regulation, and Enforcement Bureau'] },
        { date: '2011-10-01', from: ['Ocean Energy Management, Regulation, and Enforcement Bureau'], to: ['Ocean Energy Management Bureau', 'Safety and Environmental Enforcement Bureau'] },
        { date: '2026-07-10', from: ['Ocean Energy Management Bureau', 'Safety and Environmental Enforcement Bureau'], to: ['Marine Minerals Administration'] },
      ]);
    }
  });

  it('has no answer for an agency that only took on the work of others', () => {
    assert.deepEqual(look(agencies, 'MMA'), []);
  });

  it('does not guess which agency shared initials mean', () => {
    assert.deepEqual(look(agencies, 'OFF'), []);
    assert.equal(look(agencies, 'First Office').length, 1);
  });
});

describe('what a part of the federal rule book is about', () => {
  const scheme = 'urn:ref:atlas-resource-scheme:cfr-subject-index';
  const concept = (resource: string, pref_label: string, conceptScheme = scheme) => ({
    resource, pref_label, scheme: conceptScheme, notation: '', notations_json: '', kind: '', definition: '', alt_labels: [], hidden_labels: [],
  });
  const link = (subject: string, object: string) => ({
    statement_id: `${subject} ${object}`, subject, object, predicate: 'https://refspec.org/ns/atlas/v3#hasIndexedSubject', relation_class: '', evidence_tier: '',
  });

  it('lists its subjects, the rarest first, however the citation is written', () => {
    const parts = answerRegulations({
      atlasConcepts: [
        concept('urn:ref:cfr-part:40:60', 'Standards of performance for new stationary sources'),
        concept('urn:ref:cfr-part:40:61', 'National emission standards'),
        concept('urn:ref:cfr-part:40:62', 'A part without subjects'),
        concept('air', 'Air pollution control', 'thesaurus'),
        concept('cement', 'Cement industry', 'thesaurus'),
      ],
      atlasRelations: [
        link('urn:ref:cfr-part:40:60', 'air'), link('urn:ref:cfr-part:40:60', 'cement'), link('urn:ref:cfr-part:40:61', 'air'),
      ],
      topicSlugFor: (resource) => (resource === 'air' ? 'air-pollution-control' : undefined),
    });
    for (const query of ['40 CFR Part 60', '40 cfr 60']) {
      const [answer] = look(parts, query);
      assert.ok(answer?.kind === 'regulation', query);
      assert.deepEqual(answer.subjects, [
        { label: 'Cement industry', parts: 1 },
        { label: 'Air pollution control', topicId: 'air-pollution-control', parts: 2 },
      ]);
    }
    assert.deepEqual(look(parts, '40 CFR Part 62'), []);
  });
});

describe('what a code can mean', () => {
  const definition = (name: string, examples: string[]) => ({
    name, concept: '', description: '', pattern: null, multiplicity: '', examples,
  });

  it('answers only for a code that official definitions use for several things', () => {
    const codes = answerCodes([
      definition('county-fips-2020', ['01001', '09001']),
      definition('zcta5', ['01001', '20746']),
      definition('fdic-cert', ['01001']),
    ]);
    const [answer] = look(codes, '01001');
    assert.ok(answer?.kind === 'code');
    assert.deepEqual(answer.meanings.map(({ title }) => title), ['A county, 2020 Census', 'A ZIP Code area']);
    assert.deepEqual([...look(codes, '09001'), ...look(codes, '20746')], []);
  });
});
