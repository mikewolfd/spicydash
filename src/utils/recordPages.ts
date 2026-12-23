/**
 * Record pages are put together in the browser from the public Parquet files. That code is
 * large and lives above this layer, so the app hands it over at start, to be loaded on first use.
 */
import type { CatalogTablePreviewResponse } from '../types/catalog.ts';
import type { LiveArchetypeDossier, ShowOpening } from '../types/entities.ts';
import type { EntityArchetypeId } from '../types/navigation.ts';
import type { EntityRelationshipSet } from './relationshipPages.ts';

export interface RecordPages {
  /** Calls showOpening with the title and basic facts when they are known before the rest. */
  buildRecordPage(
    archetype: EntityArchetypeId,
    key: string,
    showOpening?: ShowOpening
  ): Promise<LiveArchetypeDossier>;
  loadRelationships(archetype: EntityArchetypeId, key: string): Promise<EntityRelationshipSet>;
  /** Empty when the publisher has no summary of the bill. */
  loadBillSummary(billId: string): Promise<string>;
  /** Null when the catalog has no such table. */
  previewTable(tableName: string): Promise<CatalogTablePreviewResponse | null>;
}

let load: (() => Promise<RecordPages>) | null = null;

export function provideRecordPages(loader: () => Promise<RecordPages>): void {
  load = loader;
}

export function loadRecordPages(): Promise<RecordPages> {
  if (!load) throw new Error('The app did not say how to build record pages.');
  return load();
}
