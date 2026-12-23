/** What the browser loads the first time a reader opens a record. */
import type { RecordPages } from '../utils/recordPages.ts';
import { getCatalogTablePreview } from './catalogPreviewService.ts';
import { useLookupFiles } from './core/lookupFiles.ts';
import { getBillPublisherSummary } from './dossiers/archetypes/billDiffDossier.ts';
import { getArchetypeDossier } from './dossiers/registry.ts';
import { getEntityRelationshipSet } from './graph/entityRelationships.ts';

const PREVIEW_ROWS = 20;

useLookupFiles();

export const recordPages: RecordPages = {
  buildRecordPage: (archetype, key) => getArchetypeDossier(archetype, key, 'legal'),
  loadRelationships: getEntityRelationshipSet,
  loadBillSummary: async (billId) => (await getBillPublisherSummary(billId)).summaryText,
  previewTable: (tableName) => getCatalogTablePreview(tableName, PREVIEW_ROWS),
};
