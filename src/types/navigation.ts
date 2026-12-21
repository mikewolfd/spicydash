export type ExplorerRequest = {
  query: string;
  filter: string;
  sort?: string;
  dir?: 'asc' | 'desc';
  page?: number;
  tab?: string;
};

export type BranchKey = 'legislative' | 'executive' | 'judicial' | 'money';

export type BranchFilter = 'all' | BranchKey;

export type RecordKind =
  | 'Lawmaker'
  | 'Judge'
  | 'Lobbyist'
  | 'Bill'
  | 'Fiscal Outlook'
  | 'Federal Agency'
  | 'Federal Rule'
  | 'Court Case'
  | 'Organization'
  | 'Committee'
  | 'Place / District';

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

export type EntityArchetypeId =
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
  | 'usc-section'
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

export type GraphEngineId =
  | 'path-finder'
  | 'parent-rollup'
  | 'money-loop'
  | 'living-law'
  | 'conflict-triangles'
  | 'vocabulary-bridge'
  | 'lifecycle-timeline'
  | 'anomaly-radar';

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
  | 'nomination';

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
