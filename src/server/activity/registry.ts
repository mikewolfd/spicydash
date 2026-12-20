import type {
  ActivityStreamDefinition,
  ActivityStreamId,
} from './activityHelpers.ts';
import { committeeReportsStream } from './streams/committeeReportsStream.ts';
import { courtDocketsStream } from './streams/courtDocketsStream.ts';
import { executiveOrdersStream } from './streams/executiveOrdersStream.ts';
import { faraPrincipalsStream } from './streams/faraPrincipalsStream.ts';
import { fccStream } from './streams/fccStream.ts';
import { fecMattersStream } from './streams/fecMattersStream.ts';
import { gaoRecommendationsStream } from './streams/gaoRecommendationsStream.ts';
import { oiraStream } from './streams/oiraStream.ts';
import { policyStatementsStream } from './streams/policyStatementsStream.ts';
import { scdbCasesStream } from './streams/scdbCasesStream.ts';
import { senateDisclosuresStream } from './streams/senateDisclosuresStream.ts';

/**
 * Exhaustive compile-time registry of live activity streams.
 * Adding an ActivityStreamId without a corresponding definition is a type error.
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
  'fec-matters': fecMattersStream,
  'fara-principals': faraPrincipalsStream,
  'gao-recommendations': gaoRecommendationsStream,
  'committee-reports': committeeReportsStream,
};

export const ACTIVITY_STREAM_ORDER: readonly ActivityStreamId[] = [
  'oira',
  'fcc',
  'executive-orders',
  'policy-statements',
  'court-dockets',
  'scdb-cases',
  'senate-disclosures',
  'fec-matters',
  'fara-principals',
  'gao-recommendations',
  'committee-reports',
];
