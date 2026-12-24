import { RECORD_DEFINITIONS } from '../data/recordDefinitions.ts';
import {
  parseStructuredQuery,
  type ParsedStructuredQuery,
} from './searchIntelligence.ts';

export interface QueryIntent {
  kind:
    | 'zip'
    | 'district'
    | 'bioguide'
    | 'fec_committee'
    | 'fec_candidate'
    | 'rin'
    | 'docket'
    | 'ein'
    | 'npi'
    | 'bill'
    | 'bill_key'
    | 'eo'
    | 'cfr'
    | 'usc'
    | 'uei'
    | 'cik'
    | 'placeholder'
    | 'defined_record'
    | 'general';
  label: string;
  normalized: string;
}

/** Reader labels for the formats `parseStructuredQuery` recognizes. The rest are plain searches. */
const INTENTS: Partial<
  Record<ParsedStructuredQuery['kind'], Pick<QueryIntent, 'kind' | 'label'>>
> = {
  placeholder: { kind: 'placeholder', label: 'Placeholder value' },
  zip: { kind: 'zip', label: 'ZIP code' },
  rin: { kind: 'rin', label: 'Regulation ID (RIN)' },
  executive_order: { kind: 'eo', label: 'Executive order' },
  cfr: { kind: 'cfr', label: 'Federal regulation (CFR)' },
  usc: { kind: 'usc', label: 'U.S. Code citation' },
  bill_key: { kind: 'bill_key', label: 'Congressional bill ID' },
  bill_number: { kind: 'bill', label: 'Bill number' },
  docket: { kind: 'docket', label: 'Agency docket ID' },
  fec_committee: { kind: 'fec_committee', label: 'FEC committee ID' },
  fec_candidate: { kind: 'fec_candidate', label: 'FEC candidate ID' },
  bioguide: { kind: 'bioguide', label: 'Bioguide ID' },
  ein: { kind: 'ein', label: 'IRS EIN' },
  npi: { kind: 'npi', label: 'Medicare NPI' },
  cik: { kind: 'cik', label: 'SEC CIK' },
  // Twelve letters and digits can still be something else, so this never claims a match.
  uei: { kind: 'uei', label: 'possible SAM.gov ID' },
};

/** SAM.gov IDs never contain the letters I or O and never start with zero. */
const UEI_FORMAT = /^[1-9A-HJ-NP-Z][0-9A-HJ-NP-Z]{11}$/;

/** Names the ID format a reader typed, for the search hint line. */
export function detectQueryIntent(rawQuery: string): QueryIntent {
  const parsed = parseStructuredQuery(rawQuery);
  const plain: QueryIntent = {
    kind: 'general',
    label: 'Search',
    normalized: rawQuery.trim().toLowerCase(),
  };
  if (/^[A-Z]{2}-\d{1,2}$/i.test(parsed.raw)) {
    return { kind: 'district', label: 'Congressional district', normalized: parsed.raw.toUpperCase() };
  }
  if (parsed.definedType && parsed.kind === 'defined_record') {
    return { kind: 'defined_record', label: RECORD_DEFINITIONS[parsed.definedType].label, normalized: parsed.canonical };
  }
  const intent = INTENTS[parsed.kind];
  if (!intent || (intent.kind === 'uei' && !UEI_FORMAT.test(parsed.canonical))) return plain;
  return { ...intent, normalized: parsed.canonical };
}
