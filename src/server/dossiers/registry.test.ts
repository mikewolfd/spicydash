import assert from 'node:assert/strict';
import test from 'node:test';
import { ALL_ARCHETYPES } from '../../data/archetypeRegistry.ts';
import { parseAppHashRoute } from '../../utils/destinationModel.ts';
import { DIRECTORY_RECORDS, STANDALONE_RECORDS } from './registry.ts';

test('P1 every server record type parses as a valid frontend route', () => {
  const registryIds = Object.keys({ ...DIRECTORY_RECORDS, ...STANDALONE_RECORDS });
  const specIds = ALL_ARCHETYPES.map((a) => a.id);
  assert.ok(registryIds.includes('court'), 'The registry must include court');
  assert.ok(specIds.includes('court'), 'ALL_ARCHETYPES must include court');

  for (const id of new Set([...registryIds, ...specIds])) {
    const parsed = parseAppHashRoute(`#/entity/${id}/org%3A6c6ab6a741ef4ab8`);
    assert.deepEqual(
      parsed,
      { kind: 'archetype', archetype: id, key: 'org:6c6ab6a741ef4ab8' },
      `Archetype "${id}" must parse cleanly as a frontend route`
    );
  }
});
