import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { SourceCoverage, SourceGuide } from '../types/sources.ts';
import {
  buildYearChart,
  describeSourceLead,
  describeSourcesLead,
  describeSpan,
  findDateGaps,
  missingYearRanges,
  regularSince,
  yearLevels,
} from './sourceCoverage.ts';

const ASOF = '2026-12-22';
const GUIDE: SourceGuide = {
  id: 'votes',
  name: 'Votes',
  publisher: 'Clerk',
  groupId: 'congress-and-laws',
  about: 'Votes.',
  records: { table: 'roll_call_votes', dateColumn: 'vote_day', singular: 'vote', plural: 'votes' },
  otherTables: [],
  knownLimits: ['x'],
  dashboards: [],
};

function coverage(counts: Record<number, number>, over: Partial<SourceCoverage> = {}): SourceCoverage {
  const years = Object.entries(counts).map(([year, count]) => ({ year: Number(year), count }));
  return {
    id: 'votes',
    recordCount: years.reduce((sum, y) => sum + y.count, 0),
    dateState: years.length > 0 ? 'dated' : 'no-dates',
    years,
    newest: years.length > 0 ? '2026-12-21' : null,
    unusableDates: 0,
    publishedOn: null,
    newerCopyPublished: false,
    ...over,
  };
}

describe('source coverage', () => {
  it('separates empty, thin and regular years, and never calls the current year thin', () => {
    const { years } = coverage({ 2022: 100, 2023: 5, 2025: 100, 2026: 1 });
    assert.deepEqual(
      yearLevels(years, 2022, 2026, 2026).map((y) => y.level),
      ['regular', 'thin', 'none', 'regular', 'regular']
    );
  });

  it('finds the year from which coverage is steady', () => {
    assert.equal(regularSince(coverage({ 1799: 1, 2022: 90, 2023: 100, 2024: 95, 2025: 100, 2026: 9 }).years, 2026), 2022);
    assert.equal(regularSince(coverage({ 2023: 100, 2024: 100, 2025: 1 }).years, 2026), null);
    assert.equal(regularSince([], 2026), null);
  });

  it('names the years that are missing in between', () => {
    assert.deepEqual(missingYearRanges(coverage({ 1990: 1, 1992: 1, 1996: 1 }).years), ['1991', '1993 to 1995']);
  });

  it('says how far back the records go and when they become steady', () => {
    assert.equal(
      describeSourceLead(GUIDE, coverage({ 1799: 1, 2023: 100, 2024: 100, 2025: 100, 2026: 50 }), ASOF),
      'GovData Atlas has 351 votes, from 1799 to Dec 21, 2026, but nothing for 1800 to 2022.'
    );
    // One full year is not a steady record
    assert.equal(
      describeSourceLead(GUIDE, coverage({ 2015: 20, 2025: 41, 2026: 46 }), ASOF),
      'GovData Atlas has 107 votes, from 2015 to Dec 21, 2026, but nothing for 2016 to 2024.'
    );
    assert.equal(
      describeSourceLead(GUIDE, coverage({ 2024: 7 }, { newest: '2024' }), ASOF),
      'GovData Atlas has 7 votes, all from 2024.'
    );
    assert.equal(describeSourceLead(GUIDE, coverage({}, { recordCount: 1 }), ASOF), 'GovData Atlas has 1 vote.');
    // The one limit that dates cannot show is part of the opening
    assert.equal(
      describeSourceLead({ ...GUIDE, mainLimit: 'Only one chamber is covered.' }, coverage({ 2024: 7 }, { newest: '2024' }), ASOF),
      'GovData Atlas has 7 votes, all from 2024. Only one chamber is covered.'
    );
  });

  it('turns the dates into limits a reader should know', () => {
    assert.deepEqual(findDateGaps(GUIDE, coverage({ 2025: 10, 2026: 10 }), ASOF), []);
    assert.deepEqual(
      findDateGaps(GUIDE, coverage({ 2020: 4, 2022: 4 }, { newest: '2022-09-19', unusableDates: 1 }), ASOF),
      [
        'There are no votes for 2021.',
        'Nothing here is newer than Sep 19, 2022.',
        '1 vote has a blank or impossible date and is not counted by year.',
      ]
    );
    assert.match(findDateGaps(GUIDE, coverage({}, { dateState: 'too-large' }), ASOF)[0], /too large/);
  });

  it('warns when the latest full years are nearly empty', () => {
    const judges = coverage({ 2018: 2300, 2019: 2254, 2020: 1759, 2021: 14, 2022: 12 }, { newest: '2022' });
    assert.ok(findDateGaps(GUIDE, judges, ASOF).includes('Only a few votes are held for 2021 to 2022.'));
  });

  it('describes the time span in few words', () => {
    assert.equal(describeSpan(coverage({ 1990: 1, 2026: 1 })), '1990 to Dec 21, 2026');
    assert.equal(describeSpan(coverage({ 2024: 1 }, { newest: '2024' })), '2024');
    assert.equal(describeSpan(coverage({})), 'No usable dates');
  });

  it('leads the index with current, longest and furthest behind', () => {
    const sources = [
      coverage({ 1990: 1, 2026: 1 }),
      coverage({ 2000: 1, 2022: 1 }, { id: 'judges', newest: '2022' }),
      coverage({}, { id: 'cards' }),
    ];
    assert.equal(
      describeSourcesLead(sources, (id) => id, ASOF),
      '1 of these 3 sources have a record from the last 30 days. Of those we can count by year, judges stops earliest, in 2022. votes goes back the furthest, to 1990.'
    );
    assert.equal(describeSourcesLead([coverage({})], (id) => id, ASOF), null);
  });

  it('draws at most 25 years, with empty years as zero, and says what it left out', () => {
    const chart = buildYearChart(GUIDE, coverage({ 1950: 3, 2002: 2, 2026: 5 }), ASOF);
    assert.equal(chart?.points.length, 25);
    assert.equal(chart?.points[1].primaryValue, 0);
    assert.equal(chart?.points.at(-1)?.primaryLabel, '5 so far');
    assert.match(chart?.subtitle ?? '', /Another 3 votes from 1950 to 2001 are not drawn/);
    assert.equal(buildYearChart(GUIDE, coverage({ 2024: 5 }), ASOF), null);
  });
});
