/** The pages of every defined record type, and the tables that the build files for them. */
import { DEFINED_RECORD_TYPES, type DefinedRecordType } from '../../../types/navigation.ts';
import type { FiledTable, LookupTable } from '../../core/lookupFiles.ts';
import type { SpecializedDossierBuilder } from '../dossierHelpers.ts';
import { AGENCY_LAWSUIT, LAWSUIT_LOOKUPS, LAWSUITS_BY_LAW } from './agencyLawsuit.ts';
import { buildDefinedRecord } from './buildDefinedRecord.ts';
import { CRS_LOOKUPS, CRS_REPORT } from './crsReport.ts';
import { FCC_LOOKUPS, FCC_PROCEEDING } from './fccProceeding.ts';
import { GAO_LOOKUPS, GAO_REPORT } from './gaoReport.ts';
import { NOMINATION, NOMINATION_LOOKUPS } from './nomination.ts';
import type { PageSpec } from './pageSpec.ts';
import { NOMINATION_VOTES, ROLL_CALL_VOTE, VOTE_LOOKUPS, VOTE_POSITIONS } from './rollCallVote.ts';
import { US_CODE_LOOKUPS, US_CODE_SECTION } from './usCodeSection.ts';

export const DEFINED_PAGES: Record<DefinedRecordType, PageSpec> = {
  'gao-report': GAO_REPORT,
  'roll-call-vote': ROLL_CALL_VOTE,
  'agency-lawsuit': AGENCY_LAWSUIT,
  nomination: NOMINATION,
  'fcc-proceeding': FCC_PROCEEDING,
  'crs-report': CRS_REPORT,
  'usc-section': US_CODE_SECTION,
};

export const DEFINED_LOOKUPS: readonly LookupTable[] = [
  ...GAO_LOOKUPS,
  ...VOTE_LOOKUPS,
  ...LAWSUIT_LOOKUPS,
  ...NOMINATION_LOOKUPS,
  ...FCC_LOOKUPS,
  ...CRS_LOOKUPS,
  ...US_CODE_LOOKUPS,
];

export const DEFINED_FILED_TABLES: readonly FiledTable<unknown>[] = [NOMINATION_VOTES, LAWSUITS_BY_LAW];

/** Tables whose rows pages read straight from the source, by where each key's rows are. */
export const DEFINED_RUN_TABLES = [VOTE_POSITIONS];

export const DEFINED_BUILDERS = Object.fromEntries(
  DEFINED_RECORD_TYPES.map((type): [DefinedRecordType, SpecializedDossierBuilder] => [
    type,
    (spec, key, rollupMode, showOpening) => buildDefinedRecord(type, DEFINED_PAGES[type], spec, key, rollupMode, showOpening),
  ])
) as Record<DefinedRecordType, SpecializedDossierBuilder>;
