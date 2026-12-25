/** Loads the few directory entries that one page needs. */
import type { GraphEdgeRecord } from '../../types/graph.ts';
import { normalizeEntityMatchText } from '../../utils/entityGraphMatching.ts';
import { directoryFileOf, isNotFound, loadSiteFile, type DirectoryFile } from '../../utils/siteData.ts';
import { uniqueCommitteeByName } from './graphIndexBuilders.ts';
import {
  assembleDirectory,
  type DirectoryEntry,
  type LinkLists,
  type PublishedDirectoryLists,
  type RecordDirectory,
  type TopicNames,
} from './recordDirectory.ts';

type EntryFile = DirectoryFile<DirectoryEntry>;

async function loadFileFor(value: string): Promise<EntryFile> {
  try {
    return await loadSiteFile<EntryFile>(directoryFileOf(value));
  } catch (err) {
    // No record happens to share this file.
    if (isNotFound(err)) return { entries: {}, ids: {} };
    throw err;
  }
}

async function loadEntry(id: string): Promise<DirectoryEntry | undefined> {
  return (await loadFileFor(id)).entries[id];
}

/** Links and pages write one official number in several ways. */
function spellingsOf(key: string): string[] {
  const value = key.trim().toLowerCase();
  const withoutSystem = value.replace(/^(?:courtlistener|cik):/, '');
  return [...new Set([value, withoutSystem, value.replace(/^(\d{2})-(\d{7})$/, '$1$2')])].filter(Boolean);
}

async function findEntries(key: string): Promise<DirectoryEntry[]> {
  const found = await Promise.all(
    spellingsOf(key).map(async (value) => {
      const file = await loadFileFor(value);
      const own = Object.hasOwn(file.entries, value) ? [file.entries[value]] : [];
      const ids = Object.hasOwn(file.ids, value) ? file.ids[value] : [];
      return [...own, ...(await Promise.all(ids.map(loadEntry)))];
    })
  );
  return found.flat().filter((entry) => entry !== undefined);
}

export interface DirectoryRequest {
  /** The record a page is about: all its relationships are loaded. */
  about?: readonly string[];
  /** Records that the page only links to. */
  linked?: readonly string[];
  /** Also loads the names of topics, for a page that links to official terms. */
  withTopicNames?: boolean;
  /** Also loads the index of named laws, for a page that links to laws. */
  withPopularActs?: boolean;
}

async function withAllEdges(entry: DirectoryEntry): Promise<DirectoryEntry> {
  if (!entry.edgesFile) return entry;
  return { ...entry, edges: await loadSiteFile<GraphEdgeRecord[]>(entry.edgesFile) };
}

const loadLists = (): Promise<PublishedDirectoryLists> => loadSiteFile('directory-lists');

async function loadTopicNames(): Promise<LinkLists['topicNames']> {
  try {
    return new Map(Object.entries(await loadSiteFile<TopicNames>('topic-names')));
  } catch (err) {
    // A build of some parts only can lack the list. Each term is then looked up on its own.
    if (isNotFound(err)) return undefined;
    throw err;
  }
}

/** The official index of named laws. */
export async function loadPopularActs(): Promise<NonNullable<LinkLists['popularActs']>> {
  return (await loadLists()).popularActs ?? loadSiteFile('popular-acts');
}

/** Committees go by a code or their name and agencies by an address, but both are filed under a directory ID. */
async function findOwnEntries(keys: readonly string[]): Promise<DirectoryEntry[]> {
  if (keys.length === 0) return [];
  const wanted = new Set(keys.map((key) => key.trim().toLowerCase()));
  const { committeeOrgIds, agencyOrgIds, congressionalCommittees } = await loadLists();
  for (const key of keys) {
    const committee = uniqueCommitteeByName(congressionalCommittees, normalizeEntityMatchText(key));
    if (committee) wanted.add(committee.system_code.toLowerCase());
  }
  const orgIds = [...committeeOrgIds, ...agencyOrgIds].flatMap(([key, orgId]) =>
    wanted.has(key.toLowerCase()) ? [orgId] : []
  );
  const found = await Promise.all([...wanted, ...orgIds].map(findEntries));
  return Promise.all([...new Map(found.flat().map((entry) => [entry.id, entry])).values()].map(withAllEdges));
}

export async function loadDirectory({
  about = [],
  linked = [],
  withTopicNames = false,
  withPopularActs = false,
}: DirectoryRequest): Promise<RecordDirectory> {
  const [lists, own, others, topicNames, popularActs] = await Promise.all([
    loadLists(),
    findOwnEntries(about),
    Promise.all(linked.map(findEntries)),
    withTopicNames ? loadTopicNames() : undefined,
    withPopularActs ? loadPopularActs() : undefined,
  ]);
  const owned = new Set(own.map((entry) => entry.id));
  const entries = [
    ...others.flat().flatMap((entry) => (owned.has(entry.id) ? [] : [{ ...entry, edges: undefined }])),
    ...own,
  ];
  return assembleDirectory(lists, entries, { topicNames, popularActs });
}
