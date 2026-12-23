/** What the browser loads the first time a reader opens a record. */
import type { RecordPages } from '../utils/recordPages.ts';
import { getCatalogTablePreview } from './catalogPreviewService.ts';
import { useLookupFiles } from './core/lookupFiles.ts';
import { getBillPublisherSummary } from './dossiers/archetypes/billDiffDossier.ts';
import { getArchetypeDossier } from './dossiers/registry.ts';
import { watchFailedReads } from './logger.ts';
import { getEntityRelationshipSet } from './graph/entityRelationships.ts';

const PREVIEW_ROWS = 20;

useLookupFiles();

export const recordPages: RecordPages = {
  buildRecordPage: async (archetype, key, showOpening) => {
    const stopWatching = watchFailedReads();
    try {
      const dossier = await getArchetypeDossier(archetype, key, 'legal', showOpening);
      const unreadTables = stopWatching();
      return unreadTables.length > 0 ? { ...dossier, unreadTables } : dossier;
    } finally {
      stopWatching();
    }
  },
  loadRelationships: getEntityRelationshipSet,
  loadBillSummary: async (billId) => (await getBillPublisherSummary(billId)).summaryText,
  previewTable: (tableName) => getCatalogTablePreview(tableName, PREVIEW_ROWS),
};
