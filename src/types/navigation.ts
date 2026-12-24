export type ExplorerRequest = {
  query: string;
  filter: string;
  sort?: string;
  dir?: 'asc' | 'desc';
  page?: number;
  tab?: string;
};

export type BranchKey = 'legislative' | 'executive' | 'judicial' | 'money';

export type EntityTemplate =
  | 'person'
  | 'organization'
  | 'bill'
  | 'agency'
  | 'rule'
  | 'court_case'
  | 'committee'
  | 'place';

export type FeedStream =
  | 'all'
  | 'legislation'
  | 'rulemaking'
  | 'courts'
  | 'money'
  | 'oversight';

export type InsightPillar =
  | 'fiscal'
  | 'money'
  | 'ethics'
  | 'legislation'
  | 'rulemaking'
  | 'healthcare'
  | 'reference'
  | 'courts';

export type RollupMode = 'legal' | 'parent';

/**
 * Record types whose pages come from one definition each (`src/data/recordDefinitions.ts` and
 * `src/server/dossiers/definedRecords/`). To add a type, add its name here: the compiler then
 * asks for both parts, and links, search, labels and page checks follow from them.
 */
export const DEFINED_RECORD_TYPES = [
  'gao-report',
  'roll-call-vote',
  'agency-lawsuit',
  'nomination',
  'fcc-proceeding',
  'crs-report',
  'usc-section',
  'docket',
  'amendment',
  'gao-decision',
  'grant-opportunity',
  'sanction',
  'cfr-part',
  'nonprofit',
  'country',
] as const;

export type DefinedRecordType = (typeof DEFINED_RECORD_TYPES)[number];

export type EntityArchetypeId =
  | DefinedRecordType
  | 'member-of-congress'
  | 'federal-judge'
  | 'executive-official'
  | 'lobbyist-witness'
  | 'corporate-insider'
  | 'healthcare-provider'
  | 'corporate-family'
  | 'nonprofit-527'
  | 'pac-committee'
  | 'hospital-research'
  | 'federal-agency'
  | 'foreign-principal'
  | 'congressional-committee'
  | 'popular-act'
  | 'bill-diff'
  | 'federal-rule'
  | 'executive-order'
  | 'court-case'
  | 'court'
  | 'hearing-video'
  | 'atlas-concept'
  | 'place-district';

export type ArchetypeEngineGroup =
  | 'people'
  | 'organizations'
  | 'legal-policy'
  | 'geography';

export type OfficialIdType =
  | 'rin'
  | 'docket'
  | 'fcc-proceeding'
  | 'usc'
  | 'stat'
  | 'cfr'
  | 'bill'
  | 'plaw'
  | 'gao'
  | 'crs'
  | 'fr'
  | 'eo'
  | 'cik'
  | 'ein'
  | 'fec'
  | 'bioguide'
  | 'govinfo'
  | 'zip'
  | 'npi'
  | 'uei'
  | 'nomination'
  | 'country';

/**
 * Single discriminated destination model shared across charts, tables, search,
 * suggestions, profiles, and the activity feed.
 */
export type CivicDestination =
  | {
      kind: 'archetype';
      archetype: EntityArchetypeId;
      key: string;
      label?: string;
    }
  | {
      kind: 'dashboard';
      insightId: string;
      label?: string;
      explorer?: Partial<ExplorerRequest>;
    }
  | {
      kind: 'topic';
      topicId: string;
      label?: string;
    }
  | {
      kind: 'external';
      url: string;
      publisher: string;
      label: string;
      /** True for generic source directories/browsers that must stay separate from record titles */
      isGenericBrowse?: boolean;
    }
  | {
      kind: 'jump';
      sectionId: string;
      label?: string;
      filterRole?: string;
    }
  | {
      kind: 'search';
      query: string;
      label?: string;
    }
  | {
      kind: 'none';
    };

export interface DdkTableRef {
  /** Manifest location for a released file outside the federation relationship graph. */
  parquetUrl?: string;
  tableName: string;
  plainRole: string;
  filterHint?: string;
  /** Only for predicates generated from source-backed fields with quoted literals. */
  whereSql?: string;
}

export interface StaleDataNotice {
  stale: true;
  asOf: string;
  sources: string[];
}
