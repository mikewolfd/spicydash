/**
 * Which connections and organizations of the entities release the build holds in memory.
 *
 * The release also lists millions of grants, subsidiaries and state business registrations. A
 * build that loads them all runs out of memory, and a Map cannot hold that many names. Entity
 * profiles still show every connection, because publish/entityConnections.ts files them in batches.
 */
import { asRawString as str } from '../../utils/civicPrimitives.ts';

type Row = Record<string, unknown>;

/** To add a kind, check first how many rows it has and how much memory `npm run data` then takes. */
export const DIRECTORY_LINK_TYPES: ReadonlySet<string> = new Set([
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

const STATE_COMMITTEES = 'openstates:committees';

export function isDirectoryLink(row: Row): boolean {
  const type = str(row.relationship_type);
  if (!DIRECTORY_LINK_TYPES.has(type)) return false;
  // Pages describe every committee seat as one from the rosters of the House and Senate.
  return type !== 'committee_member' || !JSON.stringify(row.asserted_by ?? '').includes(STATE_COMMITTEES);
}

/** A kind that is gone from the release was probably renamed, and its links would go missing unnoticed. */
export function assertEveryLinkType(rows: readonly Row[]): void {
  const found = new Set(rows.map((row) => str(row.relationship_type)));
  const missing = [...DIRECTORY_LINK_TYPES].filter((type) => !found.has(type));
  if (missing.length > 0) throw new Error(`The entities release has no ${missing.join(', ')} connections`);
}

/** Kinds of organization that have a record page even without a connection. */
const KINDS_WITH_PAGES: ReadonlySet<string> = new Set([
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
  'sec_registrant',
]);

/** Whether pages can name or open this organization. `isLinked` means that a connection above names it. */
export function isDirectoryOrganization(row: Row, isLinked: boolean): boolean {
  if (isLinked) return true;
  const kind = str(row.org_kind);
  if (kind === 'healthcare_organization') return row.status === 'active' && Boolean(str(row.parent_org_id).trim());
  if (!KINDS_WITH_PAGES.has(kind)) return false;
  // The SEC registrants with a state are hundreds of thousands of filers that no connection names.
  return kind !== 'sec_registrant' || row.status !== 'active' || !str(row.state).trim();
}

const FEWEST_SEC_REGISTRANTS = 10_000;

/** The rule for SEC registrants rests on an empty column. If the publisher fills it in, the build must stop. */
export function assertSecRegistrants(kept: number): void {
  if (kept < FEWEST_SEC_REGISTRANTS) throw new Error(`Only ${kept} SEC registrants were kept. Check isDirectoryOrganization.`);
}
