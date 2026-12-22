import { normalizeDisplayName } from '../../../utils/displayNormalization.ts';
import { US_STATE_BY_ABBR } from '../../../utils/districtParser.ts';

/** Postal codes that federal files use besides the states: territories, freely associated states and military mail. */
const OTHER_POSTAL_AREAS: Readonly<Record<string, string>> = {
  AA: 'Armed Forces Americas',
  AE: 'Armed Forces Europe',
  AP: 'Armed Forces Pacific',
  AS: 'American Samoa',
  FM: 'Federated States of Micronesia',
  GU: 'Guam',
  MH: 'Marshall Islands',
  MP: 'Northern Mariana Islands',
  PR: 'Puerto Rico',
  PW: 'Palau',
  VI: 'U.S. Virgin Islands',
};

/** Full name of a state or territory. An unknown code is returned as it was filed. */
export function postalAreaName(code: string): string {
  const key = code.trim().toUpperCase();
  return US_STATE_BY_ABBR[key]?.name ?? OTHER_POSTAL_AREAS[key] ?? code;
}

/**
 * Countries that the Justice Department files under a reversed or older name. The two
 * German entries and the two British ones mean the same state, so they are counted once.
 */
const FARA_COUNTRY_NAMES: Readonly<Record<string, string>> = {
  'CONGO DEMOCRATIC REPUBLIC OF THE': 'Democratic Republic of the Congo',
  'CONGO REPUBLIC OF THE': 'Republic of the Congo',
  'GAMBIA THE': 'The Gambia',
  'GERMANY FEDERAL REPUBLIC OF': 'Germany',
  'GREAT BRITAIN': 'United Kingdom',
  INTERNATIONAL: 'International bodies',
  'KOREA NORTH': 'North Korea',
  'KOREA SOUTH': 'South Korea',
  'MYANMAR (BURMA)': 'Myanmar',
  BURMA: 'Myanmar',
  'REPUBLIC OF SOUTH SUDAN': 'South Sudan',
  'SOUTH MOLUCCAS REPUBLIC OF': 'Republic of South Moluccas',
  'TIMOR-LESTE (EAST TIMOR)': 'Timor-Leste',
  USSR: 'Soviet Union',
};

export function countryName(raw: string): string {
  const key = raw.trim().replace(/\s+/g, ' ').toUpperCase();
  return FARA_COUNTRY_NAMES[key] ?? normalizeDisplayName(raw);
}
