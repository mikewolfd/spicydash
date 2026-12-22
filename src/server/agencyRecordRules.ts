import { matchesGaoAgency, matchesOiraAgency } from '../utils/federalAgencyMatching.ts';
import type { RefspecAgencyRow } from './graph/graphTypes.ts';

/** What a rule review says about its agency. */
export interface ReviewAgency {
  name: string;
  code: string;
  rin: string;
}

export interface AgencyRecordMatcher {
  ownsReview: (review: ReviewAgency) => boolean;
  ownsRecommendation: (agencyName: string) => boolean;
}

/** "2060-": four digits and the dash. */
const RIN_SERIES_LENGTH = 5;

/**
 * Which rule reviews and GAO recommendations belong to an agency and its offices. The agency
 * page and the "and its offices" filter of the dashboards share this rule, so both list the
 * same records.
 */
export function agencyRecordMatcher(agencies: RefspecAgencyRow[], agency: RefspecAgencyRow): AgencyRecordMatcher {
  const parent = agency.parent ? agencies.find((a) => a.resource_iri === agency.parent) : undefined;
  const parentCodes = parent ? [parent.short_name, ...parent.regulations_gov_codes].filter(Boolean) : [];
  const offices = agencies.filter((a) => a.parent === agency.resource_iri);
  const { name, short_name: shortName, regulations_gov_codes: codes } = agency;
  // The rule reads only the series of a rule number ("2060-"), so thousands of reviews share few answers.
  const known = new Map<string, boolean>();
  return {
    ownsReview: (r) => {
      const series = r.rin.trim().slice(0, RIN_SERIES_LENGTH);
      const key = `${r.name}|${r.code}|${series}`;
      const answer = known.get(key) ?? matchesOiraAgency(r.name, r.code, series, name, shortName, codes, offices, parentCodes);
      known.set(key, answer);
      return answer;
    },
    ownsRecommendation: (agencyName) => matchesGaoAgency(agencyName, name, shortName, codes, offices, parentCodes),
  };
}

const OFFICES_SUFFIX = ' and its offices';

/** The dashboard filter that lists every record of an agency page. */
export const agencyRecordsFilter = (agency: RefspecAgencyRow): string => `${agency.name}${OFFICES_SUFFIX}`;

/** The agency that such a filter names, or undefined for any other filter or a name two agencies share. */
export function agencyOfRecordsFilter(agencies: RefspecAgencyRow[], filter: string): RefspecAgencyRow | undefined {
  const wanted = filter.trim().toLowerCase();
  const named = agencies.filter((a) => agencyRecordsFilter(a).toLowerCase() === wanted);
  return named.length === 1 ? named[0] : undefined;
}
