/**
 * One real, published record of every record type, for the gates that open pages.
 *
 * The keys are identifiers from the source tables (a Bioguide ID, an EIN, a docket),
 * not names of tables or relationships. A gate that visits one of these and gets "not
 * found" must fail: either the site lost the record or the record left the source, and
 * then this list needs a new one. The `Record` type below makes a missing type a
 * compile error. A type that has no record in the source at all is written as null; the
 * data gate counts its records in the source on every run and fails once there are any.
 */
import { fromDefinitions } from '../src/data/recordDefinitions.ts';
import type { EntityArchetypeId } from '../src/types/navigation.ts';

export interface SampleRecord {
  archetype: EntityArchetypeId;
  key: string;
  label: string;
  /** Part of the page title, so that a page about something else is noticed. */
  titleIncludes: string;
}

const RECORDS: Record<EntityArchetypeId, Omit<SampleRecord, 'archetype'> | null> = {
  'member-of-congress': { key: 'P000197', label: 'Nancy Pelosi', titleIncludes: 'Pelosi' },
  'federal-judge': { key: '3979311', label: 'Amy Coney Barrett', titleIncludes: 'Barrett' },
  'executive-official': { key: 'person:00fdd6c6396f258a', label: 'David Jolly', titleIncludes: 'Jolly' },
  'lobbyist-witness': { key: 'person:0035209c55964150', label: 'Paul L. Mimms', titleIncludes: 'Mimms' },
  // The source lists directors, officers and 10% owners as organizations, never as people.
  'corporate-insider': null,
  'healthcare-provider': { key: '1003000126', label: 'Ardalan Enkeshafi', titleIncludes: 'Enkeshafi' },
  'corporate-family': { key: 'org:24d2f6d5d536fbb2', label: 'Eli Lilly & Co.', titleIncludes: 'Eli Lilly' },
  'nonprofit-527': { key: '382232417', label: 'Michigan Grocers Association PAC', titleIncludes: 'Michigan Grocers' },
  'pac-committee': { key: 'C00000935', label: 'DCCC', titleIncludes: 'DCCC' },
  'hospital-research': { key: 'org:d96dad9ec8acc521', label: 'Georgetown University', titleIncludes: 'Georgetown University' },
  'federal-agency': { key: 'urn:ref:federal-register-agency:145', label: 'EPA', titleIncludes: 'Environmental Protection Agency' },
  'foreign-principal': { key: '2244', label: 'Hogan Lovells', titleIncludes: 'Hogan Lovells' },
  'congressional-committee': { key: 'org:a4b26a25055d4407', label: 'Energy and Commerce Committee', titleIncludes: 'Energy and Commerce' },
  'popular-act': { key: 'Clean Water Act', label: 'Clean Water Act', titleIncludes: 'Clean Water Act' },
  'bill-diff': { key: '111-hr-3590', label: 'Affordable Care Act bill', titleIncludes: 'Affordable Care Act' },
  'federal-rule': { key: '2060-AV09', label: 'Power plant emissions rule', titleIncludes: 'GHG Emissions' },
  'executive-order': { key: '14108', label: 'Executive Order 14108', titleIncludes: '14108' },
  'court-case': { key: '2023-015', label: 'Loper Bright', titleIncludes: 'Loper Bright' },
  court: { key: 'org:6c6ab6a741ef4ab8', label: 'Supreme Court', titleIncludes: 'Supreme Court of the United States' },
  'hearing-video': { key: 'CHRG-119hhrg65790', label: 'Hearing on AI in schools', titleIncludes: 'AI-Ready America' },
  'atlas-concept': { key: 'Disaster Recovery Report', label: 'Official term', titleIncludes: 'Disaster Recovery Report' },
  'place-district': { key: 'CA-11', label: 'California district 11', titleIncludes: 'California' },
  ...fromDefinitions(({ sample }) => sample),
};

const ALL_TYPES = Object.keys(RECORDS) as EntityArchetypeId[];

export const SAMPLE_RECORDS: SampleRecord[] = ALL_TYPES.flatMap((archetype) => {
  const record = RECORDS[archetype];
  return record ? [{ archetype, ...record }] : [];
});

/** Record types without a single record in the source. */
export const EMPTY_RECORD_TYPES: EntityArchetypeId[] = ALL_TYPES.filter((archetype) => RECORDS[archetype] === null);

/** Types with a page of their own that lists their records. Topics have the Topics page. */
export const LISTED_TYPES: EntityArchetypeId[] = ALL_TYPES.filter((archetype) => archetype !== 'atlas-concept' && RECORDS[archetype] !== null);

export function sampleRecord(archetype: EntityArchetypeId): SampleRecord {
  const record = RECORDS[archetype];
  if (!record) throw new Error(`The source has no ${archetype} record to use as a sample`);
  return { archetype, ...record };
}

/** The address of a record page. */
export function recordHash(record: Pick<SampleRecord, 'archetype' | 'key'>): string {
  return `#/entity/${encodeURIComponent(record.archetype)}/${encodeURIComponent(record.key)}`;
}
