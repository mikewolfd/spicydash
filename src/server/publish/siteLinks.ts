/** Finds the links to records inside anything the site publishes, and removes the dead ones. */
import type { EntityArchetypeId } from '../../types/navigation.ts';
import { recordId } from '../../utils/siteData.ts';

export interface RecordLink {
  archetype: EntityArchetypeId;
  key: string;
}

type JsonObject = Record<string, unknown>;

const isObject = (value: unknown): value is JsonObject => typeof value === 'object' && value !== null;

function linkOf(value: JsonObject): RecordLink | null {
  if (value.kind === 'archetype' && typeof value.archetype === 'string' && typeof value.key === 'string') {
    return { archetype: value.archetype as EntityArchetypeId, key: value.key };
  }
  if (typeof value.targetArchetype === 'string' && typeof value.targetKey === 'string') {
    return { archetype: value.targetArchetype as EntityArchetypeId, key: value.targetKey };
  }
  return null;
}

/** "#/entity/bill-diff/119-hr-1" and the same address with more parts after it. */
function linkInText(text: string): RecordLink | null {
  const found = text.match(/^#\/entity\/([a-z0-9-]+)\/([^/?#]+)/);
  if (!found) return null;
  try {
    return { archetype: found[1] as EntityArchetypeId, key: decodeURIComponent(found[2]) };
  } catch {
    // Expected: a stray percent sign. Such an address opens nothing.
    return null;
  }
}

export function visitLinks(value: unknown, visit: (link: RecordLink) => void): void {
  if (typeof value === 'string') {
    if (value.startsWith('#/entity/')) {
      const link = linkInText(value);
      if (link) visit(link);
    }
    return;
  }
  if (!isObject(value)) return;
  const link = linkOf(value);
  if (link) visit(link);
  for (const part of Object.values(value)) {
    if (typeof part === 'object' || typeof part === 'string') visitLinks(part, visit);
  }
}

/** Turns links to records without a page into plain text. Changes `value` itself. */
export function removeDeadLinks(value: unknown, hasPage: (id: string) => boolean): number {
  if (!isObject(value)) return 0;
  let removed = 0;
  for (const [name, part] of Object.entries(value)) {
    if (!isObject(part)) continue;
    const link = linkOf(part);
    if (!link || hasPage(recordId(link.archetype, link.key))) {
      removed += removeDeadLinks(part, hasPage);
      continue;
    }
    removed += 1;
    if (part.kind !== 'archetype') {
      delete part.targetArchetype;
      delete part.targetKey;
    } else if (name === 'rowDestination' || name === 'destination') {
      delete value[name];
    } else {
      value[name] = { kind: 'none' };
    }
  }
  return removed;
}
