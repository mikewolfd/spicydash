/**
 * Which part of the entities release record pages use. The release describes 21 million
 * organizations and 6 million connections, most of them state business registrations and grants.
 * The Entities pages show all of it from files of their own. Record pages, search and dashboards
 * are about the federal government, and the published directory has no room for the rest.
 */
import type { CatalogManifestCache } from '../manifestService.ts';
import { asRawString as str } from '../../utils/civicPrimitives.ts';
import { scanReleaseTable } from '../core/parquetSlice.ts';

type Row = Record<string, unknown>;

const CONNECTION_TYPES: ReadonlySet<string> = new Set([
  'appointed_by',
  'appointed_to',
  'authorized_committee',
  'committee_member',
  'connected_organization',
  'director_of',
  'former_official_of',
  'joint_fundraising_participant',
  'judge_of',
  'leadership_pac_sponsor',
  'linked_candidate_committee',
  'officer_of',
  'principal_campaign_committee',
  'ten_percent_owner_of',
  'testified_representing',
  'ultimate_parent',
]);

const STATE_LEGISLATURES = 'openstates:committees';

/** Company officers and directors by the ten thousand. Only the Entities pages list them. */
const INSIDER_TYPES: ReadonlySet<string> = new Set(['director_of', 'officer_of']);

const PERSON_ROLES: ReadonlySet<string> = new Set([
  'executive_official',
  'federal_candidate',
  'hearing_witness',
  'judge',
  'legislator',
  'lobbyist',
  'non_article_iii_judge',
]);

const ORGANIZATION_KINDS: ReadonlySet<string> = new Set([
  'congressional_committee',
  'court',
  'education_organization',
  'fdic_insured_institution',
  'fec_noncommittee_filer',
  'federal_agency',
  'federal_agency_registration',
  'federal_agency_unit',
  'federal_government_registration',
  'irs_exempt_organization',
  'political_committee',
  'postsecondary_institution',
  'postsecondary_system',
  'sam_registrant',
]);

export function isRecordConnection(row: Row): boolean {
  const type = str(row.relationship_type);
  if (!CONNECTION_TYPES.has(type) || str(row.asserted_by) === STATE_LEGISLATURES) return false;
  return !(INSIDER_TYPES.has(type) && row.subject_kind === 'person');
}

export interface RecordConnections {
  rows: Row[];
  /** Every person and organization at an end of `rows`. */
  ends: ReadonlySet<string>;
  /** Every organization that any connection of the release names. */
  connectedOrganizations: ReadonlySet<string>;
}

/** Reads the connections that record pages show, without holding the others in memory. */
export async function readRecordConnections(manifest: CatalogManifestCache): Promise<RecordConnections> {
  const rows: Row[] = [];
  const ends = new Set<string>();
  const connectedOrganizations = new Set<string>();
  await scanReleaseTable(
    manifest,
    'projected_relationships',
    ['relationship_key', 'as_of', 'relationship_type', 'subject_kind', 'subject_system', 'subject_identifier', 'subject_entity_id', 'object_kind', 'object_system', 'object_identifier', 'object_entity_id', 'role_detail', 'valid_from', 'valid_through', 'date_precision', 'is_current', 'conflict', 'asserted_by'],
    (scanned) => {
      for (const row of scanned) {
        const isShown = isRecordConnection(row);
        if (isShown) rows.push(row);
        for (const id of [str(row.subject_entity_id), str(row.object_entity_id)]) {
          if (isShown && id) ends.add(id);
          if (id.startsWith('org:')) connectedOrganizations.add(id);
        }
      }
    }
  );
  return { rows, ends, connectedOrganizations };
}

export function isRecordPerson(row: Row, { ends }: Pick<RecordConnections, 'ends'>): boolean {
  return PERSON_ROLES.has(str(row.primary_role)) || ends.has(str(row.person_id));
}

/**
 * The SEC gives a number to everyone who ever filed, over 400,000 in all. One is listed when the
 * release knows more than that number: a connection, or a place in the registry of legal entities.
 */
export function isRecordOrganization(
  row: Row,
  { ends, connectedOrganizations }: Pick<RecordConnections, 'ends' | 'connectedOrganizations'>
): boolean {
  const id = str(row.org_id);
  const kind = str(row.org_kind);
  if (ORGANIZATION_KINDS.has(kind) || ends.has(id)) return true;
  return kind === 'sec_registrant' && (connectedOrganizations.has(id) || str(row.lei) !== '');
}
