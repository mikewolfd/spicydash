/**
 * Which connections and organizations of the entities release the build holds in memory.
 *
 * The release also lists millions of grants, subsidiaries and state business registrations. A
 * build that loads them all runs out of memory, and a Map cannot hold that many names. The
 * other kinds reach pages through the files of publish/entityConnections.ts, which are made in batches.
 */
import { BOARD_LINK_TYPES, DIRECTORY_LINK_TYPES } from '../../data/connectionGroups.ts';
import { asRawString as str } from '../../utils/civicPrimitives.ts';
import { isTier2ReferenceId } from '../../utils/entities/transport.ts';

type Row = Record<string, unknown>;

const STATE_COMMITTEES = 'openstates:committees';

export function isLoadedLink(row: Row): boolean {
  const type = str(row.relationship_type);
  // Pages describe every committee seat as one from the rosters of the House and Senate.
  if (type === 'committee_member') return !JSON.stringify(row.asserted_by ?? '').includes(STATE_COMMITTEES);
  return DIRECTORY_LINK_TYPES.has(type) || BOARD_LINK_TYPES.has(type);
}

/** A kind that is gone from the release was probably renamed, and its links would go missing unnoticed. */
export function assertEveryLinkType(rows: readonly Row[]): void {
  const found = new Set(rows.map((row) => str(row.relationship_type)));
  const missing = [...DIRECTORY_LINK_TYPES, ...BOARD_LINK_TYPES].filter((type) => !found.has(type));
  if (missing.length > 0) throw new Error(`The entities release has no ${missing.join(', ')} connections`);
}

/**
 * The release marks the organizations that it takes from bulk lists, such as state business
 * registrations, by their ID. One of those has a page here only when a loaded link names it.
 */
export const isDirectoryOrganization = (orgId: string, isLinked: boolean): boolean => isLinked || !isTier2ReferenceId(orgId);
