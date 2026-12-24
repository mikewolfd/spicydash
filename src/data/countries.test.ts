import assert from 'node:assert/strict';
import { test } from 'node:test';
import { countryKeyOf, countryNameOf, listCountries } from './countries.ts';

test('reads a country by its code and by the names that sources use', () => {
  assert.deepEqual(['EGY', 'egypt', 'KOREA SOUTH', 'COTE D\'IVOIRE (IVORY COAST)', 'Burma', 'ZAIRE', 'GEORGIA', 'CS-KM', 'USSR'].map(countryKeyOf), ['egy', 'egy', 'kor', 'civ', 'mmr', 'cod', 'geo', 'cs-km', undefined]);
  assert.equal(countryNameOf('KOR'), 'South Korea');
});

test('no two countries share a name', () => {
  const names = listCountries().flatMap(({ name, also }) => [name, ...also].map((n) => n.toLowerCase()));
  assert.equal(new Set(names).size, names.length);
});
