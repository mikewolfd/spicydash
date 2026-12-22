import type { ParsedAppRoute } from '../utils/destinationModel';

/** An earlier page in the Back trail, with the name the reader saw on it. */
export type TrailEntry = ParsedAppRoute & { pageTitle?: string };

export interface HistoryEntryMeta {
  civicEntryId: string;
  civicTrail: TrailEntry[];
  civicScrollY?: number;
}

let entrySeq = 0;
export function nextEntryId(): string {
  entrySeq += 1;
  return `cl-${Date.now()}-${entrySeq}`;
}

/** What this app saved on the current browser history entry, or null for an entry made by a plain link. */
export function readSavedHistoryMeta(): HistoryEntryMeta | null {
  if (typeof window === 'undefined') return null;
  const raw = window.history.state as Partial<HistoryEntryMeta> | null;
  if (!raw || typeof raw.civicEntryId !== 'string') return null;
  return {
    civicEntryId: raw.civicEntryId,
    civicTrail: Array.isArray(raw.civicTrail) ? raw.civicTrail : [],
    civicScrollY: typeof raw.civicScrollY === 'number' ? raw.civicScrollY : undefined,
  };
}

export function writeHistoryState(meta: HistoryEntryMeta, hash?: string, replace = false): void {
  if (typeof window === 'undefined') return;
  const targetUrl = hash !== undefined ? hash : window.location.hash || '#/';
  try {
    if (replace) window.history.replaceState(meta, '', targetUrl);
    else window.history.pushState(meta, '', targetUrl);
  } catch {
    // Expected: restricted iframe history API fallback
    if (hash !== undefined && window.location.hash !== hash) window.location.hash = hash;
  }
}
