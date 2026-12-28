import { safeRecordTree } from './entities/publicRecords.ts';
/**
 * Every published relationship in one compact file, for the connection finder. Names and types
 * are written once and relationships point to them, because the plain list is many times larger.
 */
import type { GraphEdgeRecord, GraphNeighborhoodAnalysis } from '../types/graph.ts';
import type { CivicDestination, EntityArchetypeId } from '../types/navigation.ts';
import { buildCsrGraphIndex, type CsrGraphIndex } from './csrGraphIndex.ts';
import { shardOf } from './siteData.ts';

/** The parts of a relationship that repeat, as places in `ConnectionFile.words`. */
const WORD_FIELDS = [
  'relationshipType',
  'roleDetail',
  'validFrom',
  'validThrough',
  'scheduledEnd',
  'lastConfirmed',
  'datePrecision',
  'sourceCatalog',
] as const satisfies readonly (keyof GraphEdgeRecord)[];

export interface ConnectionFile {
  ids: string[];
  labels: string[];
  /** 1 for a person, 0 for an organization. */
  people: number[];
  /** Page of each record: a place in `archetypes`, or -1 for none. */
  pages: number[];
  archetypes: EntityArchetypeId[];
  /** Page keys that differ from the ID, by place in `ids`. */
  keys: Record<number, string>;
  words: string[];
  subjects: number[];
  objects: number[];
  /** 1 current, 2 conflict, 4 "current" is not reported. */
  flags: number[];
  fields: Record<(typeof WORD_FIELDS)[number], number[]>;
  aliases: [alias: string, target: string][];
}

export interface ConnectionIndex {
  graph: CsrGraphIndex;
  destinationOf: (id: string) => CivicDestination;
}

export function packConnections(
  edges: readonly GraphEdgeRecord[],
  aliases: Iterable<[string, string]>,
  describe: (id: string) => { label: string; destination: CivicDestination }
): ConnectionFile {
  const nodes = new Map<string, number>();
  const words = new Map<string, number>([['', 0]]);
  const file: ConnectionFile = {
    ids: [], labels: [], people: [], pages: [], archetypes: [], keys: {}, words: [],
    subjects: [], objects: [], flags: [],
    fields: {
      relationshipType: [], roleDetail: [], validFrom: [], validThrough: [],
      scheduledEnd: [], lastConfirmed: [], datePrecision: [], sourceCatalog: [],
    },
    aliases: [...aliases],
  };
  const nodeOf = (id: string, filedLabel: string, kind: string): number => {
    const known = nodes.get(id);
    if (known !== undefined) return known;
    const place = file.ids.length;
    nodes.set(id, place);
    const { label, destination } = describe(id);
    file.ids.push(id);
    file.labels.push(label || filedLabel);
    file.people.push(kind === 'person' ? 1 : 0);
    if (destination.kind !== 'archetype') {
      file.pages.push(-1);
      return place;
    }
    if (!file.archetypes.includes(destination.archetype)) file.archetypes.push(destination.archetype);
    file.pages.push(file.archetypes.indexOf(destination.archetype));
    if (destination.key !== id) file.keys[place] = destination.key;
    return place;
  };
  const wordOf = (word: string): number => {
    const known = words.get(word);
    if (known !== undefined) return known;
    words.set(word, words.size);
    return words.size - 1;
  };
  for (const edge of edges) {
    if (!safeRecordTree(edge)) continue;
    file.subjects.push(nodeOf(edge.subjectId, edge.subjectLabel, edge.subjectKind));
    file.objects.push(nodeOf(edge.objectId, edge.objectLabel, edge.objectKind));
    file.flags.push(
      (edge.isCurrent ? 1 : 0) + (edge.conflict ? 2 : 0) + (edge.isCurrent === undefined ? 4 : 0)
    );
    for (const field of WORD_FIELDS) file.fields[field].push(wordOf(edge[field] ?? ''));
  }
  file.words = [...words.keys()];
  return file;
}

export function unpackConnections(file: ConnectionFile): GraphEdgeRecord[] {
  const { ids, labels, people, words, subjects, objects, flags, fields } = file;
  const kindOf = (node: number) => (people[node] ? 'person' : 'organization');
  return subjects.map((subject, i) => {
    const object = objects[i];
    const optional = (field: (typeof WORD_FIELDS)[number]) => words[fields[field][i]] || undefined;
    return {
      key: String(i),
      relationshipType: words[fields.relationshipType[i]],
      subjectId: ids[subject],
      subjectLabel: labels[subject],
      subjectKind: kindOf(subject),
      objectId: ids[object],
      objectLabel: labels[object],
      objectKind: kindOf(object),
      roleDetail: optional('roleDetail'),
      validFrom: optional('validFrom'),
      validThrough: optional('validThrough'),
      scheduledEnd: optional('scheduledEnd'),
      lastConfirmed: optional('lastConfirmed'),
      datePrecision: optional('datePrecision'),
      isCurrent: flags[i] & 4 ? undefined : Boolean(flags[i] & 1),
      conflict: Boolean(flags[i] & 2),
      sourceCatalog: words[fields.sourceCatalog[i]],
    };
  });
}

export function indexConnections(file: ConnectionFile): ConnectionIndex {
  const places = new Map(file.ids.map((id, place) => [id, place]));
  return {
    graph: buildCsrGraphIndex(unpackConnections(file), { aliases: new Map(file.aliases) }),
    destinationOf: (id) => {
      const place = places.get(id) ?? -1;
      const archetype = file.archetypes[file.pages[place] ?? -1];
      return archetype
        ? { kind: 'archetype', archetype, key: file.keys[place] ?? id }
        : { kind: 'none' };
    },
  };
}

/** Page of each record named in an answer, by record ID. `kind: 'none'` means it has no page. */
export function destinationsOf(index: ConnectionIndex, ids: Iterable<string>): Record<string, CivicDestination> {
  return Object.fromEntries(Array.from(new Set(ids), (id) => [id, index.destinationOf(id)]));
}

/** The connections of several records, by record ID in lower case. Every ID with a relationship is in its file. */
export type NeighborhoodFile = Record<string, GraphNeighborhoodAnalysis>;

const NEIGHBORHOOD_FILES = 8192;

export const neighborhoodFileOf = (id: string): string =>
  `neighborhoods/${shardOf(id.toLowerCase(), NEIGHBORHOOD_FILES)}`;

/** What the connection section of a record page shows before the reader asks for more. */
export function describeNeighborhood(index: ConnectionIndex, id: string): GraphNeighborhoodAnalysis {
  const analysis = index.graph.analyzeNeighborhood(id, { maxLinks: 12, maxKeystones: 6 });
  const nodes = [
    ...analysis.strongestLinks.flatMap((link) => [link.target, ...link.bridges]),
    ...analysis.keystoneBridges.flatMap((bridge) => [bridge.node, ...bridge.topConnections]),
  ];
  return { ...analysis, destinations: destinationsOf(index, nodes.map((node) => node.id)) };
}

/** One file after another, because together they are far larger than the relationships themselves. */
export function* packNeighborhoods(file: ConnectionFile): Generator<[name: string, content: NeighborhoodFile]> {
  const index = indexConnections(file);
  const idsByFile = new Map(
    Array.from({ length: NEIGHBORHOOD_FILES }, (_, n): [string, string[]] => [`neighborhoods/${n.toString(16).padStart(4, '0')}`, []])
  );
  for (const id of file.ids) idsByFile.get(neighborhoodFileOf(id))?.push(id);
  for (const [name, ids] of idsByFile) {
    yield [name, Object.fromEntries(ids.map((id) => [id.toLowerCase(), describeNeighborhood(index, id)]))];
  }
}
