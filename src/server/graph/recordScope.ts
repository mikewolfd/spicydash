import { isPublicRecord, VISIBILITY_COLUMNS } from '../../utils/entities/publicRecords.ts';
/**
 * Which part of the entities release record pages use. The release describes 21 million
 * organizations and 6 million connections, most of them state business registrations and grants.
 * The Entities pages show all of it from files of their own, and record pages list the other kinds
 * of connection from the same files. Only what this module picks is held in memory and published in
 * the directory, which has no room for the rest.
 */
import { BOARD_LINK_TYPES, DIRECTORY_LINK_TYPES, isStateCommitteeSeat } from '../../data/connectionGroups.ts';
import type { CatalogManifestCache } from '../manifestService.ts';
import { asRawString as str } from '../../utils/civicPrimitives.ts';
import { isTier2ReferenceId } from '../../utils/entities/transport.ts';
import { scanReleaseTable } from '../core/parquetSlice.ts';

type Row = Record<string, unknown>;

export function isRecordConnection(row: Row): boolean {
  const type = str(row.relationship_type);
  return isPublicRecord(row) && (DIRECTORY_LINK_TYPES.has(type) || BOARD_LINK_TYPES.has(type)) && !isStateCommitteeSeat(type, row.asserted_by);
}

/** A kind that is gone from the release was probably renamed, and its links would go missing unnoticed. */
export function assertEveryLinkType(rows: readonly Row[]): void {
  const found = new Set(rows.map((row) => str(row.relationship_type)));
  const missing = [...DIRECTORY_LINK_TYPES, ...BOARD_LINK_TYPES].filter((type) => !found.has(type));
  if (missing.length > 0) throw new Error(`The entities release has no ${missing.join(', ')} connections`);
}

export interface RecordConnections {
  rows: Row[];
  /** Every person and organization at an end of `rows`. */
  ends: ReadonlySet<string>;
}

/** Reads the connections that record pages show, without holding the others in memory. */
export async function readRecordConnections(manifest: CatalogManifestCache): Promise<RecordConnections> {
  const rows: Row[] = [];
  const ends = new Set<string>();
  await scanReleaseTable(
    manifest,
    'projected_relationships',
    ['relationship_key', 'as_of', 'relationship_type', 'subject_kind', 'subject_system', 'subject_identifier', 'subject_entity_id', 'object_kind', 'object_system', 'object_identifier', 'object_entity_id', 'role_detail', 'valid_from', 'valid_through', 'date_precision', 'is_current', 'conflict', 'asserted_by'],
    (scanned) => {
      for (const row of scanned) {
        if (!isRecordConnection(row)) continue;
        rows.push(row);
        for (const id of [str(row.subject_entity_id), str(row.object_entity_id)]) if (id) ends.add(id);
      }
    },
    undefined,
    [...VISIBILITY_COLUMNS, 'subject_status', 'object_status', 'subject_withdrawn', 'object_withdrawn']
  );
  assertEveryLinkType(rows);
  return { rows, ends };
}

/**
 * The release marks the organizations that it takes from bulk lists, such as state business
 * registrations, by their ID. One of those has a record page only when a loaded connection names it.
 */
export function isRecordOrganization(row: Row, { ends }: Pick<RecordConnections, 'ends'>): boolean {
  const id = str(row.org_id);
  return isPublicRecord(row) && (ends.has(id) || !isTier2ReferenceId(id));
}
