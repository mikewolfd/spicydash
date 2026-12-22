import { formatOrdinal } from './civicPrimitives.ts';

export const US_STATE_BY_ABBR: Record<string, { name: string; fips: string }> = {
  AL: { name: 'Alabama', fips: '01' }, AK: { name: 'Alaska', fips: '02' },
  AZ: { name: 'Arizona', fips: '04' }, AR: { name: 'Arkansas', fips: '05' },
  CA: { name: 'California', fips: '06' }, CO: { name: 'Colorado', fips: '08' },
  CT: { name: 'Connecticut', fips: '09' }, DE: { name: 'Delaware', fips: '10' },
  DC: { name: 'District of Columbia', fips: '11' }, FL: { name: 'Florida', fips: '12' },
  GA: { name: 'Georgia', fips: '13' }, HI: { name: 'Hawaii', fips: '15' },
  ID: { name: 'Idaho', fips: '16' }, IL: { name: 'Illinois', fips: '17' },
  IN: { name: 'Indiana', fips: '18' }, IA: { name: 'Iowa', fips: '19' },
  KS: { name: 'Kansas', fips: '20' }, KY: { name: 'Kentucky', fips: '21' },
  LA: { name: 'Louisiana', fips: '22' }, ME: { name: 'Maine', fips: '23' },
  MD: { name: 'Maryland', fips: '24' }, MA: { name: 'Massachusetts', fips: '25' },
  MI: { name: 'Michigan', fips: '26' }, MN: { name: 'Minnesota', fips: '27' },
  MS: { name: 'Mississippi', fips: '28' }, MO: { name: 'Missouri', fips: '29' },
  MT: { name: 'Montana', fips: '30' }, NE: { name: 'Nebraska', fips: '31' },
  NV: { name: 'Nevada', fips: '32' }, NH: { name: 'New Hampshire', fips: '33' },
  NJ: { name: 'New Jersey', fips: '34' }, NM: { name: 'New Mexico', fips: '35' },
  NY: { name: 'New York', fips: '36' }, NC: { name: 'North Carolina', fips: '37' },
  ND: { name: 'North Dakota', fips: '38' }, OH: { name: 'Ohio', fips: '39' },
  OK: { name: 'Oklahoma', fips: '40' }, OR: { name: 'Oregon', fips: '41' },
  PA: { name: 'Pennsylvania', fips: '42' }, RI: { name: 'Rhode Island', fips: '44' },
  SC: { name: 'South Carolina', fips: '45' }, SD: { name: 'South Dakota', fips: '46' },
  TN: { name: 'Tennessee', fips: '47' }, TX: { name: 'Texas', fips: '48' },
  UT: { name: 'Utah', fips: '49' }, VT: { name: 'Vermont', fips: '50' },
  VA: { name: 'Virginia', fips: '51' }, WA: { name: 'Washington', fips: '53' },
  WV: { name: 'West Virginia', fips: '54' }, WI: { name: 'Wisconsin', fips: '55' },
  WY: { name: 'Wyoming', fips: '56' }, PR: { name: 'Puerto Rico', fips: '72' },
};

/** Postal codes in payment and lease records that have no voting district. */
const OTHER_POSTAL_AREAS: Readonly<Record<string, string>> = {
  AS: 'American Samoa', GU: 'Guam', MP: 'Northern Mariana Islands', VI: 'U.S. Virgin Islands',
  AA: 'Armed Forces Americas', AE: 'Armed Forces Europe', AP: 'Armed Forces Pacific',
};

/** Spells out a postal code ("CA" to "California"). Unknown codes stay as they are. */
export function formatStateName(code: string): string {
  const abbr = code.trim().toUpperCase();
  return US_STATE_BY_ABBR[abbr]?.name ?? OTHER_POSTAL_AREAS[abbr] ?? code;
}

export interface ParsedDistrictQuery {
  stateAbbr: string;
  stateName: string;
  stateFips: string;
  districtPadded: string | null;
  districtNum: number | null;
  geoid: string | null;
  displayLabel: string;
}

const NON_VOTING_DELEGATE_STATES = new Set(['DC', 'PR']);

function buildParsedDistrict(
  abbr: string,
  st: { name: string; fips: string },
  num: number,
  ordinal: (n: number) => string
): ParsedDistrictQuery | null {
  const normalizedNum = num === 98 && NON_VOTING_DELEGATE_STATES.has(abbr) ? 0 : num;
  if (!Number.isInteger(normalizedNum) || normalizedNum < 0 || normalizedNum > 53) {
    return null;
  }
  const pad = String(normalizedNum).padStart(2, '0');
  return {
    stateAbbr: abbr,
    stateName: st.name,
    stateFips: st.fips,
    districtPadded: pad,
    districtNum: normalizedNum,
    geoid: `${st.fips}${pad}`,
    displayLabel:
      normalizedNum === 0
        ? `${st.name} At-Large Congressional District`
        : `${st.name}'s ${ordinal(normalizedNum)} Congressional District`,
  };
}

/**
 * Normalizes a state + raw congressional district string (including 4-digit Census/GSA
 * FIPS+district GEOIDs such as VA + "5108" -> "VA-08" or DC + "1198" -> "DC-00") into
 * a canonical place-district route key, or null when invalid.
 */
export function normalizeCongressionalDistrictKey(
  stateAbbr: string,
  rawDistrict: string
): { key: string; display: string } | null {
  const st = stateAbbr.trim().toUpperCase();
  const raw = rawDistrict.trim().toUpperCase();
  const stMeta = US_STATE_BY_ABBR[st];
  if (!stMeta || !raw) return null;

  let code = raw;
  if (/^\d{4}$/.test(raw) && raw.startsWith(stMeta.fips)) {
    code = raw.slice(2);
  }
  const parsed = parseDistrictCode(`${st}-${code}`);
  if (!parsed || !parsed.districtPadded) return null;
  const key = `${parsed.stateAbbr}-${parsed.districtPadded}`;
  const display = parsed.districtNum === 0 ? `${parsed.stateAbbr}-AL` : key;
  return { key, display };
}

export function parseDistrictCode(raw: string | null | undefined): ParsedDistrictQuery | null {
  const cleaned = String(raw ?? '').replace(/\s+/g, ' ').trim();
  if (!cleaned) return null;

  const ordinal = (n: number): string => (n === 0 ? 'At-Large' : formatOrdinal(n));

  // Match "CA01", "CA-01", "CA 1", "MS03", "DE-AL", "AK-00", or 4-digit FIPS+dist "VA-5108", "DC-1198"
  const abbrDist = cleaned.match(/^([A-Za-z]{2})[\s-]?(\d{1,2}|\d{4}|AL)$/i);
  if (abbrDist) {
    const abbr = abbrDist[1].toUpperCase();
    const st = US_STATE_BY_ABBR[abbr];
    if (st) {
      let distRaw = abbrDist[2].toUpperCase();
      if (/^\d{4}$/.test(distRaw)) {
        if (!distRaw.startsWith(st.fips)) return null;
        distRaw = distRaw.slice(2);
      }
      const num = distRaw === 'AL' ? 0 : Number(distRaw);
      return buildParsedDistrict(abbr, st, num, ordinal);
    }
  }

  // Match bare 2-letter state abbr "CA"
  const abbrOnly = cleaned.match(/^([A-Za-z]{2})$/);
  if (abbrOnly) {
    const abbr = abbrOnly[1].toUpperCase();
    const st = US_STATE_BY_ABBR[abbr];
    if (st) {
      return {
        stateAbbr: abbr,
        stateName: st.name,
        stateFips: st.fips,
        districtPadded: null,
        districtNum: null,
        geoid: null,
        displayLabel: st.name,
      };
    }
  }

  // Match full state name + optional district number (longest name first so West Virginia precedes Virginia)
  const lower = cleaned.toLowerCase();
  if (/\bwashington\s*,?\s*d\.?\s*c\.?\b/.test(lower)) {
    const st = US_STATE_BY_ABBR.DC;
    return {
      stateAbbr: 'DC',
      stateName: st.name,
      stateFips: st.fips,
      districtPadded: null,
      districtNum: null,
      geoid: null,
      displayLabel: st.name,
    };
  }
  const sortedStates = Object.entries(US_STATE_BY_ABBR).sort(
    (a, b) => b[1].name.length - a[1].name.length
  );
  for (const [abbr, st] of sortedStates) {
    if (lower.includes(st.name.toLowerCase())) {
      const distMatch = cleaned.match(/(?:district\s+|-\s*|\s)(\d{1,2})(?:st|nd|rd|th)?\b/i);
      const atLarge = /\bat[-\s]?large\b/i.test(cleaned);
      const num = atLarge ? 0 : distMatch ? Number(distMatch[1]) : null;
      const pad = num !== null ? String(num).padStart(2, '0') : null;
      return {
        stateAbbr: abbr,
        stateName: st.name,
        stateFips: st.fips,
        districtPadded: pad,
        districtNum: num,
        geoid: pad ? `${st.fips}${pad}` : null,
        displayLabel:
          num === null
            ? st.name
            : num === 0
              ? `${st.name} At-Large Congressional District`
              : `${st.name}'s ${ordinal(num)} Congressional District`,
      };
    }
  }

  return null;
}
