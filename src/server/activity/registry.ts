import type {
  ActivityStreamDefinition,
  ActivityStreamId,
} from './activityHelpers.ts';
import { committeeReportsStream } from './streams/committeeReportsStream.ts';
import { courtDocketsStream } from './streams/courtDocketsStream.ts';
import { crsReportsStream } from './streams/crsReportsStream.ts';
import { executiveOrdersStream } from './streams/executiveOrdersStream.ts';
import { faraPrincipalsStream } from './streams/faraPrincipalsStream.ts';
import { fccStream } from './streams/fccStream.ts';
import { gaoRecommendationsStream } from './streams/gaoRecommendationsStream.ts';
import { newLawsStream } from './streams/newLawsStream.ts';
import { oiraStream } from './streams/oiraStream.ts';
import { policyStatementsStream } from './streams/policyStatementsStream.ts';
import { rollCallVotesStream } from './streams/rollCallVotesStream.ts';
import { scdbCasesStream } from './streams/scdbCasesStream.ts';
import { senateDisclosuresStream } from './streams/senateDisclosuresStream.ts';

/**
 * Exhaustive compile-time registry of live activity streams.
 * Adding an ActivityStreamId without a corresponding definition is a type error.
 *
 * FEC legal matters are not here: the published records carry only a reporting
 * year for some fines and no event date, so none can be placed on a dated feed.
 */
export const ACTIVITY_STREAM_REGISTRY: Record<
  ActivityStreamId,
  ActivityStreamDefinition
> = {
  oira: oiraStream,
  fcc: fccStream,
  'executive-orders': executiveOrdersStream,
  'policy-statements': policyStatementsStream,
  'court-dockets': courtDocketsStream,
  'scdb-cases': scdbCasesStream,
  'senate-disclosures': senateDisclosuresStream,
  'fara-principals': faraPrincipalsStream,
  'gao-recommendations': gaoRecommendationsStream,
  'committee-reports': committeeReportsStream,
  'new-laws': newLawsStream,
  'roll-call-votes': rollCallVotesStream,
  'crs-reports': crsReportsStream,
};

export const ACTIVITY_STREAM_ORDER: readonly ActivityStreamId[] = [
  'oira',
  'fcc',
  'executive-orders',
  'policy-statements',
  'court-dockets',
  'scdb-cases',
  'senate-disclosures',
  'fara-principals',
  'gao-recommendations',
  'committee-reports',
  'new-laws',
  'roll-call-votes',
  'crs-reports',
];
