import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ALL_ARCHETYPES } from '../../../data/archetypeRegistry.ts';
import { transformDefinedRecord } from './buildDefinedRecord.ts';
import { NONPROFIT } from './nonprofit.ts';

test('a nonprofit shows its money by year and links only grants of nonprofits with a page', () => {
  const spec = ALL_ARCHETYPES.find(({ id }) => id === 'nonprofit');
  assert.ok(spec);
  const row = {
    ein: '131788491', name: 'A Society', city: 'Atlanta', state: 'GA', subsection: '03', field: 'G30', since: '1949', organization: '', end: '2023-12-31', revenue: 9_000_000,
    years: [['2023-12-31', 9_000_000, 8_000_000, 1_000_000, 12], ['2022-12-31', 7_000_000, 6_000_000, 0, 3]],
    recipients: 45, given: [['530196617', 'Large Fund', 500_000, '2023-12-31'], ['', 'Town Library', 20_000, '2022-12-31']], givers: 0, received: [],
  };
  const page = transformDefinedRecord('nonprofit', NONPROFIT, spec, { key: '131788491', row, related: {} }, 'legal');
  assert.equal(page.subtitle, '501(c)(3) charity · Atlanta, GA');
  assert.match(page.plainSummary, /in Atlanta, GA\. In the year that ended on Dec 31, 2023, it took in \$9M and spent \$8M, \$1M of it as grants/);
  assert.deepEqual(page.tables.map(({ id, rows }) => [id, rows.length]), [['nonprofit-years', 2], ['nonprofit-grants-made', 2]]);
  const [linked, plain] = page.tables[1].rows;
  assert.deepEqual([linked.cellDestinations?.name, plain.cellDestinations?.name], [{ kind: 'archetype', archetype: 'nonprofit', key: '530196617' }, undefined]);
  assert.deepEqual(page.tables[0].rows.map(({ cellSubtext }) => cellSubtext?.end), [undefined, 'Covers only 3 months']);
  assert.match(page.tables[1].subtitle ?? '', /2 largest of 45 recipients/);
  assert.equal(page.identifiers.some(({ label }) => label.startsWith('Lobbying')), false);
});

test('missing-year notes ignore malformed years and summarize long gaps instead of listing hundreds', () => {
  const spec = ALL_ARCHETYPES.find(({ id }) => id === 'nonprofit');
  assert.ok(spec);
  const subtitleOf = (years: unknown[][]) => {
    const row = {
      ein: '131788491', name: 'A Society', city: 'Atlanta', state: 'GA', subsection: '03', field: 'G30',
      since: '1949', organization: '', end: '2023-12-31', revenue: 1, years, recipients: 0, given: [], givers: 0, received: [],
    };
    return transformDefinedRecord('nonprofit', NONPROFIT, spec, { key: '131788491', row, related: {} }, 'legal')
      .tables.find(({ id }) => id === 'nonprofit-years')?.subtitle ?? '';
  };
  assert.equal(
    subtitleOf([['2023-12-31', 1, 1, 0, 12], ['0202-12-31', 1, 1, 0, 12]]),
    'From the return that it files with the IRS each year (Form 990).'
  );
  assert.match(subtitleOf([['2023-12-31', 1, 1, 0, 12], ['2020-12-31', 1, 1, 0, 12]]), /We have no return for 2021 and 2022\./);
  assert.match(subtitleOf([['2025-12-31', 1, 1, 0, 12], ['1995-12-31', 1, 1, 0, 12]]), /Only 2 yearly returns are listed between 1995 and 2025\./);
});
