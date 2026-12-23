import { escapeRegExp, formatOrdinal } from './civicPrimitives.ts';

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
  AS: { name: 'American Samoa', fips: '60' }, GU: { name: 'Guam', fips: '66' },
  MP: { name: 'Northern Mariana Islands', fips: '69' }, VI: { name: 'U.S. Virgin Islands', fips: '78' },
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

const NON_VOTING_DELEGATE_STATES = new Set(['DC', 'PR', 'AS', 'GU', 'MP', 'VI']);

function buildParsedDistrict(
  abbr: string,
  st: { name: string; fips: string },
  num: number
): ParsedDistrictQuery | null {
  const normalizedNum = num === 98 && NON_VOTING_DELEGATE_STATES.has(abbr) ? 0 : num;
  if (!Number.isInteger(normalizedNum) || normalizedNum < 0 || normalizedNum > 53) {
    return null;
  }
  const possessive = `${st.name}'${st.name.endsWith('s') ? '' : 's'}`;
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
        ? `${possessive} At-Large Congressional District`
        : `${possessive} ${formatOrdinal(normalizedNum)} Congressional District`,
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

/** A state or territory with no district chosen. */
function buildStateOnly(abbr: string): ParsedDistrictQuery {
  const st = US_STATE_BY_ABBR[abbr];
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

/** Lower-cased spellings of every state and territory, longest first so "West Virginia" wins over "Virginia". */
const STATE_NAME_SPELLINGS: ReadonlyArray<{ abbr: string; name: string }> = [
  ...Object.entries(US_STATE_BY_ABBR).map(([abbr, st]) => ({ abbr, name: st.name.toLowerCase() })),
  { abbr: 'VI', name: 'united states virgin islands' },
  { abbr: 'VI', name: 'virgin islands' },
].sort((a, b) => b.name.length - a.name.length);

interface StateNameMatch {
  abbr: string;
  before: string;
  after: string;
}

/**
 * Finds the state a place name refers to. In "City, State" text the state comes last, so the
 * last whole-word match wins ("Washington County, Oregon" is Oregon). A name inside a longer
 * match is ignored ("Virginia" inside "West Virginia").
 */
function findStateName(lower: string): StateNameMatch | null {
  const matches: Array<{ abbr: string; start: number; end: number }> = [];
  for (const { abbr, name } of STATE_NAME_SPELLINGS) {
    const re = new RegExp(`(?<![\\p{L}\\p{N}])${escapeRegExp(name)}(?![\\p{L}\\p{N}])`, 'gu');
    for (const hit of lower.matchAll(re)) {
      const start = hit.index;
      const end = start + name.length;
      if (!matches.some((m) => start >= m.start && end <= m.end)) matches.push({ abbr, start, end });
    }
  }
  const last = matches.sort((a, b) => b.start - a.start)[0];
  if (!last) return null;
  return { abbr: last.abbr, before: lower.slice(0, last.start).trim(), after: lower.slice(last.end).trim() };
}

/** Reads "at large", "district 9", "9th congressional district", or a bare number beside the state name. */
function findDistrictNumber(rest: string): number | null {
  if (/\bat[-\s]?large\b/.test(rest)) return 0;
  const named =
    rest.match(/\bdistrict\s+(?:no\.?\s*)?(\d+)\b/) ??
    rest.match(/\b(\d+)(?:st|nd|rd|th)?\s+(?:congressional\s+)?district\b/) ??
    rest.match(/^(?:['’]s?)?[\s,-]*(\d+)(?:st|nd|rd|th)?$/);
  return named ? Number(named[1]) : null;
}

/**
 * Reads a state, territory, or congressional district from a code ("CA-01", "DC-1198") or a
 * name ("Texas District 9", "Kansas City, Missouri"). Text that only happens to contain a state
 * name ("Kansas City", "Texas Instruments") returns null instead of a guess.
 */
export function parseDistrictCode(raw: string | null | undefined): ParsedDistrictQuery | null {
  const cleaned = String(raw ?? '').replace(/\s+/g, ' ').trim();
  if (!cleaned) return null;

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
      return buildParsedDistrict(abbr, st, num);
    }
  }

  const abbrOnly = cleaned.toUpperCase();
  if (/^[A-Z]{2}$/.test(abbrOnly) && US_STATE_BY_ABBR[abbrOnly]) return buildStateOnly(abbrOnly);

  // "New York, NY 10001". The code must be typed in capitals after exactly one place name.
  const cityAndCode = cleaned.match(/^[^,]*\p{L}[^,]*,\s*([A-Z]{2})(?:\s+\d{5}(?:-\d{4})?)?$/u);
  if (cityAndCode && US_STATE_BY_ABBR[cityAndCode[1]]) return buildStateOnly(cityAndCode[1]);

  const lower = cleaned
    .toLowerCase()
    .replace(/(?:\bwashington\s*,?\s*)?\bd\.?\s?c\b\.?/g, 'district of columbia');
  const state = findStateName(lower);
  if (!state) return null;

  const rest = `${state.before} ${state.after}`.trim();
  const num = findDistrictNumber(rest);
  if (num !== null) {
    return buildParsedDistrict(state.abbr, US_STATE_BY_ABBR[state.abbr], num);
  }
  const isWholeName = /^(?:(?:the )?(?:state|commonwealth|territory) of)?$/.test(state.before);
  const isAfterCity = state.before.endsWith(',');
  const nothingAfter = /^(?:[,.]|state|,?\s*\d{5}(?:-\d{4})?)?$/.test(state.after);
  return nothingAfter && (isWholeName || isAfterCity) ? buildStateOnly(state.abbr) : null;
}
