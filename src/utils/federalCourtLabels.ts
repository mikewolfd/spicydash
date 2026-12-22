/**
 * Short citation names for federal courts, keyed by the CourtListener court code used in
 * docket records ("paed" -> "E.D. Pa."). District and bankruptcy names are built from the
 * official list of judicial districts so no court falls back to its raw code.
 */

/** State code -> [citation abbreviation, divisions]. An empty division list means one statewide district. */
const JUDICIAL_DISTRICTS: Record<string, readonly [abbreviation: string, divisions: string]> = {
  al: ['Ala.', 'nms'], ak: ['Alaska', ''], ar: ['Ark.', 'ew'], az: ['Ariz.', ''], ca: ['Cal.', 'cens'],
  co: ['Colo.', ''], ct: ['Conn.', ''], de: ['Del.', ''], fl: ['Fla.', 'mns'], ga: ['Ga.', 'mns'],
  gu: ['Guam', ''], hi: ['Haw.', ''], ia: ['Iowa', 'ns'], id: ['Idaho', ''], il: ['Ill.', 'cns'],
  in: ['Indiana', 'ns'], ks: ['Kan.', ''], ky: ['Ky.', 'ew'], la: ['La.', 'emw'], ma: ['Mass.', ''],
  md: ['Md.', ''], me: ['Me.', ''], mi: ['Mich.', 'ew'], mn: ['Minn.', ''], mo: ['Mo.', 'ew'],
  ms: ['Miss.', 'ns'], mt: ['Mont.', ''], nc: ['N.C.', 'emw'], nd: ['N.D.', ''], ne: ['Neb.', ''],
  nh: ['N.H.', ''], nj: ['N.J.', ''], nm: ['N.M.', ''], nmi: ['N. Mar. I.', ''], nv: ['Nev.', ''],
  ny: ['N.Y.', 'ensw'], oh: ['Ohio', 'ns'], ok: ['Okla.', 'enw'], or: ['Or.', ''], pa: ['Pa.', 'emw'],
  pr: ['P.R.', ''], ri: ['R.I.', ''], sc: ['S.C.', ''], sd: ['S.D.', ''], tn: ['Tenn.', 'emw'],
  tx: ['Tex.', 'ensw'], ut: ['Utah', ''], va: ['Va.', 'ew'], vi: ['V.I.', ''], vt: ['Vt.', ''],
  wa: ['Wash.', 'ew'], wi: ['Wis.', 'ew'], wv: ['W. Va.', 'ns'], wy: ['Wyo.', ''],
};

const SPECIAL_COURTS: Record<string, string> = {
  scotus: 'U.S. Supreme Court',
  cadc: 'D.C. Circuit',
  cafc: 'Federal Circuit',
  dcd: 'U.S. District Court, D.C.',
  dcb: 'Bankr. D.D.C.',
  uscfc: 'U.S. Court of Federal Claims',
  cit: 'U.S. Court of International Trade',
  cavc: 'U.S. Court of Appeals for Veterans Claims',
  tax: 'U.S. Tax Court',
  jpml: 'Judicial Panel on Multidistrict Litigation',
  // Codes that do not follow the state-plus-division pattern.
  arb: 'Bankr. D. Ariz.',
  mib: 'Bankr. E.D. Mich.',
  nebraskab: 'Bankr. D. Neb.',
};

const CIRCUIT_ORDINALS = ['1st', '2nd', '3rd', '4th', '5th', '6th', '7th', '8th', '9th', '10th', '11th'];

/** "N.Y." joins the district letters ("S.D.N.Y."); longer abbreviations take a space ("S.D. Tex."). */
function districtName(division: string, abbreviation: string): string {
  const prefix = division ? `${division.toUpperCase()}.D.` : 'D.';
  return /^[A-Z]\.[A-Z]\.$/.test(abbreviation) ? `${prefix}${abbreviation}` : `${prefix} ${abbreviation}`;
}

function buildFederalCourtLabels(): ReadonlyMap<string, string> {
  const labels = new Map<string, string>();
  for (const [state, [abbreviation, divisions]] of Object.entries(JUDICIAL_DISTRICTS)) {
    for (const division of divisions ? divisions.split('') : ['']) {
      const name = districtName(division, abbreviation);
      labels.set(`${state}${division}d`, name);
      labels.set(`${state}${division}b`, `Bankr. ${name}`);
    }
  }
  CIRCUIT_ORDINALS.forEach((ordinal, i) => labels.set(`ca${i + 1}`, `${ordinal} Circuit`));
  for (const [code, name] of Object.entries(SPECIAL_COURTS)) labels.set(code, name);
  return labels;
}

export const FEDERAL_COURT_LABELS: ReadonlyMap<string, string> = buildFederalCourtLabels();
