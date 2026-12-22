import test from 'node:test';
import assert from 'node:assert/strict';
import {
  mergeCompatiblePopularActRows,
  isPopularActAliasRow,
  type PopularActRowLike,
} from './popularActsMerge.ts';

function makeRow(overrides: Partial<PopularActRowLike>): PopularActRowLike {
  return {
    name: 'Test Act',
    name_key: 'test act',
    content_type: 'cite',
    table3_key: '',
    usc_title: '',
    usc_section: '',
    see_also: '',
    see_also_key: '',
    release_point: '119-102',
    statutes_at_large_volume: '',
    statutes_at_large_page: '',
    ...overrides,
  };
}

test('merges Clean Water Act of 1977 split cite and short-title-ref rows into one complete citation', () => {
  const rows: PopularActRowLike[] = [
    makeRow({
      name: 'Clean Water Act of 1977',
      name_key: 'clean water act of 1977',
      content_type: 'short-title-ref',
      usc_title: '33',
      usc_section: '1251',
    }),
    makeRow({
      name: 'Clean Water Act of 1977',
      name_key: 'clean water act of 1977',
      content_type: 'cite',
      table3_key: '95-217',
      statutes_at_large_volume: '91',
      statutes_at_large_page: '1566',
    }),
  ];

  const merged = mergeCompatiblePopularActRows(rows);
  assert.equal(merged.length, 1);
  assert.equal(merged[0].name, 'Clean Water Act of 1977');
  assert.equal(merged[0].usc_title, '33');
  assert.equal(merged[0].usc_section, '1251');
  assert.equal(merged[0].statutes_at_large_volume, '91');
  assert.equal(merged[0].statutes_at_large_page, '1566');
  assert.equal(merged[0].table3_key, '95-217');
});

test('preserves bare Clean Water Act see_also alias distinct from Clean Water Act of 1977 and subsumes partial FWPCA duplicate', () => {
  const rows: PopularActRowLike[] = [
    makeRow({
      name: 'Clean Water Act',
      name_key: 'clean water act',
      content_type: 'see-also',
      see_also: 'Federal Water Pollution Control Act',
      see_also_key: 'federal water pollution control act',
    }),
    makeRow({
      name: 'Federal Water Pollution Control Act',
      name_key: 'federal water pollution control act',
      content_type: 'cite',
      usc_title: '33',
      usc_section: '1251',
      statutes_at_large_volume: '86',
      statutes_at_large_page: '816',
      table3_key: '1948:758',
    }),
    makeRow({
      name: 'Federal Water Pollution Control Act',
      name_key: 'federal water pollution control act',
      content_type: 'short-title-ref',
      usc_title: '33',
      usc_section: '1251',
    }),
  ];

  const merged = mergeCompatiblePopularActRows(rows);
  assert.equal(merged.length, 2);

  const cwaAlias = merged.find((r) => r.name === 'Clean Water Act');
  assert.ok(cwaAlias);
  assert.equal(isPopularActAliasRow(cwaAlias), true);
  assert.equal(cwaAlias.see_also, 'Federal Water Pollution Control Act');
  assert.equal(cwaAlias.table3_key, '');

  const fwpca = merged.filter(
    (r) => r.name === 'Federal Water Pollution Control Act'
  );
  assert.equal(fwpca.length, 1);
  assert.equal(fwpca[0].statutes_at_large_volume, '86');
  assert.equal(fwpca[0].statutes_at_large_page, '816');
  assert.equal(fwpca[0].table3_key, '1948:758');
});

test('never guesses when multiple distinct Statutes at Large citations exist for the same act', () => {
  const rows: PopularActRowLike[] = [
    makeRow({
      name: 'Multi Amendment Act',
      name_key: 'multi amendment act',
      usc_title: '42',
      usc_section: '100',
    }),
    makeRow({
      name: 'Multi Amendment Act',
      name_key: 'multi amendment act',
      usc_title: '42',
      usc_section: '200',
    }),
    makeRow({
      name: 'Multi Amendment Act',
      name_key: 'multi amendment act',
      statutes_at_large_volume: '90',
      statutes_at_large_page: '100',
      table3_key: '94-100',
    }),
    makeRow({
      name: 'Multi Amendment Act',
      name_key: 'multi amendment act',
      statutes_at_large_volume: '95',
      statutes_at_large_page: '200',
      table3_key: '97-200',
    }),
  ];

  const merged = mergeCompatiblePopularActRows(rows);
  assert.equal(merged.length, 4);
  assert.equal(merged.filter((r) => r.usc_title && r.table3_key).length, 0);
});

test('never fabricates a Public Law number when table3_key is absent', () => {
  const rows: PopularActRowLike[] = [
    makeRow({
      name: 'Statute Without Table3 Key',
      name_key: 'statute without table3 key',
      usc_title: '16',
      usc_section: '1531',
    }),
    makeRow({
      name: 'Statute Without Table3 Key',
      name_key: 'statute without table3 key',
      statutes_at_large_volume: '87',
      statutes_at_large_page: '884',
      table3_key: '',
    }),
  ];

  const merged = mergeCompatiblePopularActRows(rows);
  assert.equal(merged.length, 1);
  assert.equal(merged[0].usc_title, '16');
  assert.equal(merged[0].usc_section, '1531');
  assert.equal(merged[0].statutes_at_large_volume, '87');
  assert.equal(merged[0].statutes_at_large_page, '884');
  assert.equal(merged[0].table3_key, '');
});

test('a "see also" note survives when its row is folded into another', () => {
  const act = { name: 'Oil Pollution Act', name_key: 'oil pollution act' };
  const seeAlso = {
    see_also: 'Federal Water Pollution Control Act',
    see_also_key: 'federal water pollution control act',
  };
  const code = makeRow({ ...act, usc_title: '33', usc_section: '2701' });
  const statute = makeRow({
    ...act,
    ...seeAlso,
    statutes_at_large_volume: '104',
    statutes_at_large_page: '484',
    table3_key: '101-380',
  });

  const [combined, ...rest] = mergeCompatiblePopularActRows([code, statute]);
  assert.equal(rest.length, 0);
  assert.equal(combined.usc_section, '2701');
  assert.equal(combined.table3_key, '101-380');
  assert.equal(combined.see_also, seeAlso.see_also);
  assert.equal(combined.see_also_key, seeAlso.see_also_key);

  // Same rule when a partial duplicate is folded into a row that is already complete.
  const complete = { ...code, ...statute, usc_title: '33', usc_section: '2701', see_also: '', see_also_key: '' };
  const folded = mergeCompatiblePopularActRows([complete, { ...code, ...seeAlso }]);
  assert.equal(folded.length, 1);
  assert.equal(folded[0].see_also, seeAlso.see_also);
});

test('a "see also" note already on the U.S. Code row is kept', () => {
  const [merged] = mergeCompatiblePopularActRows([
    makeRow({ usc_title: '33', usc_section: '1', see_also: 'First Act', see_also_key: 'first act' }),
    makeRow({ table3_key: '95-217', see_also: 'Second Act', see_also_key: 'second act' }),
  ]);
  assert.equal(merged.see_also, 'First Act');
});
