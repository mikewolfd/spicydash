/**
 * Countries and areas that U.S. aid went to, by the code that ForeignAssistance.gov uses. After the
 * name come other spellings: those of the foreign-agent registry, older names, and everyday ones.
 */
const COUNTRIES: Record<string, string> = {
  afg: 'Afghanistan', ago: 'Angola', aia: 'Anguilla', alb: 'Albania', are: 'United Arab Emirates|UAE', arg: 'Argentina', arm: 'Armenia', abw: 'Aruba',
  atg: 'Antigua and Barbuda|Antigua & Barbuda', aus: 'Australia', aut: 'Austria', aze: 'Azerbaijan', bdi: 'Burundi', bel: 'Belgium', ben: 'Benin|Dahomey',
  bfa: 'Burkina Faso', bgd: 'Bangladesh', bgr: 'Bulgaria', bhr: 'Bahrain', bhs: 'Bahamas', bih: 'Bosnia and Herzegovina|Bosnia & Herzegovina', blr: 'Belarus',
  blz: 'Belize', bmu: 'Bermuda', bol: 'Bolivia', bra: 'Brazil', brb: 'Barbados', brn: 'Brunei', btn: 'Bhutan', bwa: 'Botswana', caf: 'Central African Republic',
  can: 'Canada', che: 'Switzerland', chl: 'Chile', chn: 'China|China (P.R.C.)', civ: 'Ivory Coast|Cote d’Ivoire|Cote d\'Ivoire|Cote d\'Ivoire (Ivory Coast)', cmr: 'Cameroon',
  cod: 'Democratic Republic of the Congo|Congo Democratic Republic of the|Zaire|DRC', cog: 'Republic of the Congo|Congo|Congo Republic of the', cok: 'Cook Islands', col: 'Colombia',
  com: 'Comoros|Comoro Islands', cpv: 'Cabo Verde|Cape Verde', cri: 'Costa Rica', 'cs-km': 'Kosovo|Kosova', cub: 'Cuba', cuw: 'Curaçao|Curacao', cym: 'Cayman Islands',
  cyp: 'Cyprus', cze: 'Czechia|Czech Republic', deu: 'Germany|Germany Federal Republic of', dji: 'Djibouti', dma: 'Dominica', dnk: 'Denmark', dom: 'Dominican Republic',
  dza: 'Algeria', ecu: 'Ecuador', egy: 'Egypt', eri: 'Eritrea', esp: 'Spain', est: 'Estonia', eth: 'Ethiopia', fin: 'Finland', fji: 'Fiji', fra: 'France',
  fsm: 'Micronesia|Micronesia, Federated States of', gab: 'Gabon', gbr: 'United Kingdom|Great Britain|England|Scotland|Northern Ireland|UK', geo: 'Georgia', gha: 'Ghana', gin: 'Guinea',
  gmb: 'Gambia|Gambia the', gnb: 'Guinea-Bissau', gnq: 'Equatorial Guinea', grc: 'Greece', grd: 'Grenada', grl: 'Greenland', gtm: 'Guatemala', guf: 'French Guiana', guy: 'Guyana',
  hkg: 'Hong Kong|China (Hong Kong, S.A.R., P.R.C.)', hnd: 'Honduras', hrv: 'Croatia', hti: 'Haiti', hun: 'Hungary', idn: 'Indonesia', ind: 'India', irl: 'Ireland', irn: 'Iran', irq: 'Iraq',
  isl: 'Iceland', isr: 'Israel', ita: 'Italy', jam: 'Jamaica', jor: 'Jordan', jpn: 'Japan', kaz: 'Kazakhstan', ken: 'Kenya', kgz: 'Kyrgyzstan', khm: 'Cambodia',
  kir: 'Kiribati|Kiribati, Republic of', kna: 'St. Kitts and Nevis', kor: 'South Korea|Korea South|Korea, Republic of', kwt: 'Kuwait', lao: 'Laos', lbn: 'Lebanon', lbr: 'Liberia', lby: 'Libya',
  lca: 'St. Lucia|Saint Lucia', lka: 'Sri Lanka|Ceylon (Sri Lanka)', lso: 'Lesotho', ltu: 'Lithuania', lux: 'Luxembourg', lva: 'Latvia', mac: 'Macau|China (Macau, S.A.R., P.R.C.)', mar: 'Morocco',
  mda: 'Moldova', mdg: 'Madagascar', mdv: 'Maldives', mex: 'Mexico', mhl: 'Marshall Islands', mkd: 'North Macedonia|Macedonia', mli: 'Mali', mlt: 'Malta', mmr: 'Myanmar|Myanmar (Burma)|Burma|Burma (Myanmar)',
  mne: 'Montenegro', mng: 'Mongolia', moz: 'Mozambique', mrt: 'Mauritania', msr: 'Montserrat', mtq: 'Martinique', mus: 'Mauritius', mwi: 'Malawi', mys: 'Malaysia', nam: 'Namibia', ncl: 'New Caledonia',
  ner: 'Niger', nga: 'Nigeria', nic: 'Nicaragua', nld: 'Netherlands', nor: 'Norway', npl: 'Nepal', nru: 'Nauru', nzl: 'New Zealand', omn: 'Oman|Muscat', pak: 'Pakistan', pan: 'Panama', per: 'Peru',
  phl: 'Philippines', plw: 'Palau', png: 'Papua New Guinea', pol: 'Poland', prk: 'North Korea|Korea North|Korea, Democratic Republic of', prt: 'Portugal', pry: 'Paraguay', pse: 'West Bank and Gaza|Palestine',
  pyf: 'French Polynesia|Tahiti', qat: 'Qatar', rou: 'Romania', rus: 'Russia', rwa: 'Rwanda', sau: 'Saudi Arabia', sdn: 'Sudan', sen: 'Senegal', sgp: 'Singapore', slb: 'Solomon Islands|British Solomon Islands',
  sle: 'Sierra Leone', slv: 'El Salvador', som: 'Somalia|Somali Democratic Republic', srb: 'Serbia', ssd: 'South Sudan|Republic of South Sudan', stp: 'Sao Tome and Principe', sur: 'Suriname', svk: 'Slovakia|Slovak Republic',
  svn: 'Slovenia', swe: 'Sweden', swz: 'Eswatini|Swaziland', syc: 'Seychelles', syr: 'Syria', tca: 'Turks and Caicos Islands', tcd: 'Chad', tgo: 'Togo', tha: 'Thailand', tjk: 'Tajikistan', tkm: 'Turkmenistan',
  tls: 'Timor-Leste|Timor-Leste (East Timor)|East Timor|Portuguese Timor', ton: 'Tonga', tto: 'Trinidad and Tobago', tun: 'Tunisia', tur: 'Turkey|Türkiye', tuv: 'Tuvalu', twn: 'Taiwan', tza: 'Tanzania', uga: 'Uganda',
  ukr: 'Ukraine', ury: 'Uruguay', uzb: 'Uzbekistan', vct: 'St. Vincent and the Grenadines|St. Vincent and Grenadines|Saint Vincent and the Grenadines', ven: 'Venezuela', vgb: 'British Virgin Islands', vnm: 'Vietnam', vut: 'Vanuatu',
  wsm: 'Samoa|Western Samoa', yem: 'Yemen', zaf: 'South Africa', zmb: 'Zambia', zwe: 'Zimbabwe',
};

const fold = (name: string): string => name.replace(/’/g, "'").replace(/\s+/g, ' ').trim().toLowerCase();

const namesOfCountry = (code: string): string[] => COUNTRIES[code]?.split('|') ?? [];
const KEY_BY_NAME = new Map(Object.keys(COUNTRIES).flatMap((code) => namesOfCountry(code).map((name) => [fold(name), code])));

export const COUNTRY_KEY = /^(?:[a-z]{3}|cs-km)$/i;
export const countryNameOf = (key: string): string => namesOfCountry(key.toLowerCase())[0] ?? '';

/** The key of a country by its code or any of its names. */
export function countryKeyOf(value: string): string | undefined {
  const text = fold(value);
  return COUNTRIES[text] ? text : KEY_BY_NAME.get(text);
}

export interface Country {
  key: string;
  name: string;
  /** Other spellings. */
  also: string[];
}

export const listCountries = (): Country[] =>
  Object.keys(COUNTRIES).map((key) => {
    const [name, ...also] = namesOfCountry(key);
    return { key, name, also };
  });
