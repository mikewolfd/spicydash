/**
 * Canonical keys for federal courts. Every spelling of a court that appears in the
 * source tables (court ID "ndd", citation "D.N.D.", or full name "District Court,
 * D. North Dakota") maps to the same key through one lookup table.
 */

/** [postal code, name, citation abbreviations other than the postal code and the full name] */
const JURISDICTIONS: ReadonlyArray<readonly [string, string, ...string[]]> = [
  ['al', 'Alabama', 'Ala.'], ['ak', 'Alaska'], ['az', 'Arizona', 'Ariz.'], ['ar', 'Arkansas', 'Ark.'],
  ['ca', 'California', 'Cal.', 'Calif.'], ['co', 'Colorado', 'Colo.'], ['ct', 'Connecticut', 'Conn.'],
  ['de', 'Delaware', 'Del.'], ['fl', 'Florida', 'Fla.'], ['ga', 'Georgia'], ['gu', 'Guam'],
  ['hi', 'Hawaii', 'Haw.'], ['id', 'Idaho'], ['il', 'Illinois', 'Ill.'], ['in', 'Indiana', 'Ind.'],
  ['ia', 'Iowa'], ['ks', 'Kansas', 'Kan.'], ['ky', 'Kentucky'], ['la', 'Louisiana'], ['me', 'Maine'],
  ['md', 'Maryland'], ['ma', 'Massachusetts', 'Mass.'], ['mi', 'Michigan', 'Mich.'],
  ['mn', 'Minnesota', 'Minn.'], ['ms', 'Mississippi', 'Miss.'], ['mo', 'Missouri'], ['mt', 'Montana', 'Mont.'],
  ['ne', 'Nebraska', 'Neb.'], ['nv', 'Nevada', 'Nev.'], ['nh', 'New Hampshire'], ['nj', 'New Jersey'],
  ['nm', 'New Mexico'], ['ny', 'New York'], ['nc', 'North Carolina'], ['nd', 'North Dakota'],
  ['nmi', 'Northern Mariana Islands', 'N. Mar. I.'], ['oh', 'Ohio'], ['ok', 'Oklahoma', 'Okla.'],
  ['or', 'Oregon', 'Ore.'], ['pa', 'Pennsylvania', 'Penn.'], ['pr', 'Puerto Rico'], ['ri', 'Rhode Island'],
  ['sc', 'South Carolina'], ['sd', 'South Dakota'], ['tn', 'Tennessee', 'Tenn.'], ['tx', 'Texas', 'Tex.'],
  ['ut', 'Utah'], ['vt', 'Vermont'], ['va', 'Virginia'], ['vi', 'Virgin Islands'],
  ['wa', 'Washington', 'Wash.'], ['wv', 'West Virginia', 'W. Va.'], ['wi', 'Wisconsin', 'Wis.'],
  ['wy', 'Wyoming', 'Wyo.'],
];

const DIVISIONS: ReadonlyArray<readonly [string, string]> = [
  ['', ''], ['n', 'northern'], ['s', 'southern'], ['e', 'eastern'],
  ['w', 'western'], ['m', 'middle'], ['c', 'central'],
];

/** CourtListener IDs that do not follow the postal code + division + court type pattern. */
const IRREGULAR_COURT_IDS: Record<string, string> = {
  arb: 'bankruptcy court district of arizona',
  nebraskab: 'bankruptcy court district of nebraska',
  dcd: 'district court district of columbia',
  dcb: 'bankruptcy court district of columbia',
  scotus: 'supreme court of the united states',
  cadc: 'court of appeals for the district of columbia circuit',
  cafc: 'court of appeals for the federal circuit',
};

const CIRCUIT_NAMES = [
  'first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh', 'eighth', 'ninth', 'tenth', 'eleventh',
];

const compactCourtText = (raw: string): string => raw.toLowerCase().replace(/[^a-z0-9]+/g, '');

function buildCourtTables(): { byId: Map<string, string>; byCitation: Map<string, string> } {
  const byId = new Map<string, string>();
  const byCitation = new Map<string, string>([
    ['dc', 'district of columbia'],
    ['ddc', 'district of columbia'],
    ['districtofcolumbia', 'district of columbia'],
  ]);
  for (const [postal, name, ...abbreviations] of JURISDICTIONS) {
    const spellings = new Set([postal, name, ...abbreviations].map(compactCourtText));
    for (const [letter, division] of DIVISIONS) {
      const place = `${division ? `${division} ` : ''}district of ${name.toLowerCase()}`;
      byId.set(`${postal}${letter}d`, `district court ${place}`);
      byId.set(`${postal}${letter}b`, `bankruptcy court ${place}`);
      for (const spelling of spellings) {
        byCitation.set(`${letter}d${spelling}`, place);
        byCitation.set(compactCourtText(`${division} district of ${spelling}`), place);
      }
    }
  }
  CIRCUIT_NAMES.forEach((name, i) => {
    const key = `court of appeals for the ${name} circuit`;
    byId.set(`ca${i + 1}`, key);
    byCitation.set(`${name}circuit`, key);
    for (const suffix of ['st', 'nd', 'rd', 'th', 'd']) byCitation.set(`${i + 1}${suffix}circuit`, key);
  });
  byCitation.set('dccircuit', IRREGULAR_COURT_IDS.cadc);
  byCitation.set('federalcircuit', IRREGULAR_COURT_IDS.cafc);
  for (const [id, key] of Object.entries(IRREGULAR_COURT_IDS)) byId.set(id, key);
  return { byId, byCitation };
}

const COURT_TABLES = buildCourtTables();

/**
 * Returns one stable key per court. Text that is not a recognized federal district,
 * bankruptcy or circuit court comes back as plain lower-case words.
 */
export function normalizeCourtKey(raw: string): string {
  const text = raw.replace(/\s+/g, ' ').trim();
  const byId = COURT_TABLES.byId.get(text.toLowerCase());
  if (byId) return byId;

  const withoutCountry = text.replace(/^(?:united states|u\.?\s?s\.?)\s+/i, '');
  const bankruptcy = withoutCountry.match(/^(?:bankruptcy court|bankr\.?)\s*(?:for the\s+)?[,.]?\s*(.+)$/i);
  const district = withoutCountry.match(/^district court\s*(?:for the\s+)?,?\s*(.+)$/i);
  const appeals = withoutCountry.match(/^court of appeals for the\s+(.+)$/i);
  const place = COURT_TABLES.byCitation.get(
    compactCourtText(bankruptcy?.[1] ?? district?.[1] ?? appeals?.[1] ?? withoutCountry)
  );
  if (place) {
    if (place.startsWith('court of appeals')) return place;
    return `${bankruptcy ? 'bankruptcy' : 'district'} court ${place}`;
  }
  return withoutCountry
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .replace(/^supreme court$/, IRREGULAR_COURT_IDS.scotus);
}
