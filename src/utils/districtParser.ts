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

export interface ParsedDistrictQuery {
  stateAbbr: string;
  stateName: string;
  stateFips: string;
  districtPadded: string | null;
  districtNum: number | null;
  geoid: string | null;
  displayLabel: string;
}

export function parseDistrictCode(raw: string | null | undefined): ParsedDistrictQuery | null {
  const cleaned = String(raw ?? '').replace(/\s+/g, ' ').trim();
  if (!cleaned) return null;

  const ordinal = (n: number): string => (n === 0 ? 'At-Large' : formatOrdinal(n));

  // Match "CA01", "CA-01", "CA 1", "MS03", "DE-AL", "AK-00"
  const abbrDist = cleaned.match(/^([A-Za-z]{2})[\s-]?(\d{1,2}|AL)$/i);
  if (abbrDist) {
    const abbr = abbrDist[1].toUpperCase();
    const st = US_STATE_BY_ABBR[abbr];
    if (st) {
      const distRaw = abbrDist[2].toUpperCase();
      const num = distRaw === 'AL' ? 0 : Number(distRaw);
      const pad = String(num).padStart(2, '0');
      return {
        stateAbbr: abbr,
        stateName: st.name,
        stateFips: st.fips,
        districtPadded: pad,
        districtNum: num,
        geoid: `${st.fips}${pad}`,
        displayLabel:
          num === 0
            ? `${st.name} At-Large Congressional District`
            : `${st.name}'s ${ordinal(num)} Congressional District`,
      };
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

  // Match full state name + optional district number
  const lower = cleaned.toLowerCase();
  for (const [abbr, st] of Object.entries(US_STATE_BY_ABBR)) {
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
