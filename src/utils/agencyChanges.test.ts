import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { agencyStanding, buildAgencyHistory, oneRowPerSuccessor, type RecordedEvent } from './agencyChanges.ts';

const event = (event_id: string, effective_date: string, originals: string[], result: string): RecordedEvent => ({
  event_id, effective_date, originals, result, records: [{ citation: `Record of ${event_id}`, url: 'https://example.gov/' }],
});
const EVENTS = [
  event('combined', '2026-07-10', ['BOEM', 'BSEE'], 'MMA'),
  event('split', '2011-10-01', ['BOEMRE'], 'BOEM'),
  event('split', '2011-10-01', ['BOEMRE'], 'BSEE'),
  event('renamed', '2010-06-18', ['MMS'], 'BOEMRE'),
  event('customs', '2003-03-01', ['Customs'], 'ICE'),
  event('customs', '2003-03-01', ['Customs'], 'CBP'),
  event('immigration', '2003-03-01', ['INS'], 'CBP'),
  event('immigration', '2003-03-01', ['INS'], 'USCIS'),
];
const history = (agency: string) => buildAgencyHistory(agency, EVENTS, (name) => ({ name }));
const periods = (agency: string) =>
  history(agency)?.periods.map(({ since, agencies }) => [since, agencies.map(({ name }) => name).join(' ')]);

describe('the history of an agency', () => {
  it('is the same whole story on the page of every agency in it', () => {
    for (const agency of ['MMS', 'BOEMRE', 'BOEM', 'BSEE', 'MMA']) {
      assert.deepEqual(periods(agency), [
        [undefined, 'MMS'], ['2010-06-18', 'BOEMRE'], ['2011-10-01', 'BOEM BSEE'], ['2026-07-10', 'MMA'],
      ], agency);
    }
    assert.deepEqual(history('MMA')?.changes[1], {
      date: '2011-10-01', from: ['BOEMRE'], to: ['BOEM', 'BSEE'], record: { citation: 'Record of split', url: 'https://example.gov/' },
    });
  });

  it('puts changes of the same day in one period', () => {
    assert.deepEqual(periods('CBP'), [[undefined, 'Customs INS'], ['2003-03-01', 'ICE CBP USCIS']]);
  });

  it('is left out for an agency without a recorded change', () => {
    assert.equal(history('EPA'), undefined);
  });

  it('ends when the records go round in a circle', () => {
    const circle = [event('a', '2001-01-01', ['A'], 'B'), event('b', '2002-01-01', ['B'], 'A')];
    assert.equal(buildAgencyHistory('A', circle, (name) => ({ name }))?.changes.length, 2);
  });
});

describe('the rows of the change table', () => {
  it('names a merged agency once, however many agencies went into it', () => {
    const [merger] = EVENTS;
    assert.deepEqual(oneRowPerSuccessor([merger, merger]), [merger]);
    assert.deepEqual(
      oneRowPerSuccessor([event('m', '2026-07-10', ['BOEM'], 'MMA'), event('m', '2026-07-10', ['BSEE'], 'MMA')]),
      [event('m', '2026-07-10', ['BOEM', 'BSEE'], 'MMA')]
    );
  });
  it('keeps every agency that a split led to', () => {
    assert.deepEqual(oneRowPerSuccessor(EVENTS), EVENTS);
  });
});

describe('whether an agency is historical', () => {
  const standing = (iri: string, successors: string[], now: string) =>
    agencyStanding({ resource_iri: iri, current_successors: successors }, EVENTS, new Date(now));
  it('is not said while the change is recent, because the agency can still be handing over', () => {
    assert.equal(standing('BOEM', ['MMA'], '2026-12-29'), 'changing');
    assert.equal(standing('BOEM', ['MMA'], '2028-08-01'), 'historical');
  });
  it('is said of an agency whose work moved long ago, or on an unrecorded date', () => {
    assert.equal(standing('INS', ['USCIS'], '2026-12-29'), 'historical');
    assert.equal(standing('UNDATED', ['MMA'], '2026-12-29'), 'historical');
  });
  it('is not said of an agency that has no successor', () => {
    assert.equal(standing('MMA', [], '2026-12-29'), 'current');
  });
});
