/** Lists where the name of an official term, or a bill's subject, leads. */
import { asString } from '../../utils/civicPrimitives.ts';
import { scanReleaseTable } from '../core/parquetSlice.ts';
import type { MultiCatalogDataCache } from '../graph/graphTypes.ts';
import { termKeys, type TopicNames } from '../graph/recordDirectory.ts';
import { getLiveManifest } from '../manifestService.ts';
import { getTopicDirectory } from '../topicDirectory.ts';

export async function readBillSubjects(): Promise<Set<string>> {
  const subjects = new Set<string>();
  await scanReleaseTable(await getLiveManifest(), 'bill_subjects', ['subjects'], (rows) => {
    for (const row of rows) {
      if (Array.isArray(row.subjects)) for (const subject of row.subjects) subjects.add(asString(subject));
    }
  });
  return subjects;
}

export function listTopicNames(
  { atlas }: Pick<MultiCatalogDataCache, 'atlas'>,
  billSubjects: Iterable<string>
): TopicNames {
  const { slugFor } = getTopicDirectory({ atlas });
  const names: TopicNames = {};
  for (const { label, resource } of atlas.search('', 'all', Number.MAX_SAFE_INTEGER)) {
    for (const name of [label, resource]) {
      const slug = slugFor(name);
      if (slug) names[name.trim().toLowerCase()] = slug;
    }
  }
  for (const subject of billSubjects) {
    const name = subject.toLowerCase();
    // Found as the directory files find it, so that a page and its links always agree.
    if (name) names[name] ??= termKeys(atlas.exact(name)).includes(name) ? '' : null;
  }
  return names;
}
