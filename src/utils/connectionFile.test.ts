import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { GraphEdgeRecord } from '../types/graph.ts';
import {
  describeNeighborhood,
  indexConnections,
  neighborhoodFileOf,
  packConnections,
  packNeighborhoods,
} from './connectionFile.ts';

const edge = (subjectId: string, objectId: string): GraphEdgeRecord => ({
  key: `${subjectId}-${objectId}`,
  relationshipType: 'worked_at',
  subjectId, subjectLabel: `Name of ${subjectId}`, subjectKind: 'person',
  objectId, objectLabel: `Name of ${objectId}`, objectKind: 'organization',
  conflict: false,
  sourceCatalog: 'lda',
});

test('every record with a relationship has its connections in its own small file', () => {
  const file = packConnections(
    [edge('person:Ann', 'org:epa'), edge('person:Ann', 'org:acme'), edge('person:bo', 'org:epa'), edge('person:bo', 'org:acme')],
    [],
    (id) => ({ label: `Name of ${id}`, destination: id.startsWith('org:') ? { kind: 'archetype', archetype: 'corporate-family', key: id } : { kind: 'none' } })
  );
  const files = new Map(packNeighborhoods(file));
  const index = indexConnections(file);
  for (const id of ['person:Ann', 'person:bo', 'org:epa', 'org:acme']) {
    assert.deepEqual(files.get(neighborhoodFileOf(id))?.[id.toLowerCase()], describeNeighborhood(index, id), id);
  }
  const epa = files.get(neighborhoodFileOf('org:epa'))!['org:epa'];
  assert.deepEqual(epa.strongestLinks.map(({ target, sharedBridgeCount }) => [target.id, sharedBridgeCount]), [['org:acme', 2]]);
  assert.deepEqual(epa.destinations?.['org:acme'], { kind: 'archetype', archetype: 'corporate-family', key: 'org:acme' });
  assert.ok(files.has(neighborhoodFileOf('org:not-there')), 'a record without relationships still has a file, so it is not a failed read');
});
