export interface AgencyLookupCandidate {
  resource_iri: string;
  fr_id: string;
  slug: string;
  name: string;
  short_name: string;
  parent: string;
  regulations_gov_codes: string[];
}

export interface SubAgencyMatchCandidate {
  name: string;
  short_name: string;
  regulations_gov_codes: string[];
}

const DEPARTMENTS_WITH_THE = new Set([
  'interior',
  'treasury',
  'air force',
  'army',
  'navy',
]);

/**
 * Normalize an agency name for exact equivalence checks across RefSpec, OIRA,
 * and GAO records without using loose substring matching.
 */
function normalizeAgencyComparisonName(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/^(?:u\.s\.|united states)\s+/i, '')
    .replace(/\s*\([a-z0-9&/.\s-]{2,15}\)\s*$/i, '')
    .replace(/\s*&\s*/g, ' and ')
    .replace(/[.,]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Generate normalized naming variants for federal agencies so RefSpec names
 * ("Justice Department", "Interior Department", "Energy Efficiency and Renewable Energy Office")
 * match GAO/OIRA/Executive Order phrasing ("Department of Justice", "Department of the Interior",
 * "Office of Energy Efficiency and Renewable Energy") strictly without substring bleed.
 */
export function getAgencyNameVariants(
  name: string,
  shortName?: string
): string[] {
  const variants = new Set<string>();
  const clean = name.trim();
  if (clean) variants.add(clean);

  // "Justice Department" -> "Department of Justice" / "Department of the Interior"
  const suffixDept = clean.match(/^(.+?)\s+Department$/i);
  if (suffixDept) {
    const stem = suffixDept[1].trim();
    variants.add(`Department of ${stem}`);
    if (DEPARTMENTS_WITH_THE.has(stem.toLowerCase())) {
      variants.add(`Department of the ${stem}`);
    }
  }

  // "Department of the Interior" / "Department of Justice" -> "Interior Department" / "Justice Department"
  const prefixDept = clean.match(/^Department\s+of\s+(?:the\s+)?(.+)$/i);
  if (prefixDept) {
    const stem = prefixDept[1].trim();
    variants.add(`${stem} Department`);
    variants.add(`Department of ${stem}`);
    if (DEPARTMENTS_WITH_THE.has(stem.toLowerCase())) {
      variants.add(`Department of the ${stem}`);
    }
  }

  // "Ocean Energy Management Bureau" <-> "Bureau of Ocean Energy Management"
  const suffixBureau = clean.match(/^(.+?)\s+Bureau$/i);
  if (suffixBureau) {
    variants.add(`Bureau of ${suffixBureau[1].trim()}`);
  }
  const prefixBureau = clean.match(/^Bureau\s+of\s+(?:the\s+)?(.+)$/i);
  if (prefixBureau) {
    variants.add(`${prefixBureau[1].trim()} Bureau`);
  }

  // "Energy Efficiency and Renewable Energy Office" <-> "Office of Energy Efficiency and Renewable Energy"
  const suffixOffice = clean.match(/^(.+?)\s+Office$/i);
  if (suffixOffice && !clean.includes(',')) {
    const stem = suffixOffice[1].trim();
    variants.add(`Office of ${stem}`);
    variants.add(`Office of the ${stem}`);
  }
  const prefixOffice = clean.match(/^Office\s+of\s+(?:the\s+)?(.+)$/i);
  if (prefixOffice && !clean.includes(',')) {
    variants.add(`${prefixOffice[1].trim()} Office`);
  }

  // "Inspector General Office, Health and Human Services Department" ->
  // "Office of Inspector General, Department of Health and Human Services" /
  // "Department of Health and Human Services Office of Inspector General"
  const commaParts = clean.split(',').map((p) => p.trim()).filter(Boolean);
  if (commaParts.length === 2) {
    const [unitPart, parentPart] = commaParts;
    const unitVariants = new Set<string>([unitPart]);
    const unitSuffixOffice = unitPart.match(/^(.+?)\s+Office$/i);
    if (unitSuffixOffice) {
      const unitStem = unitSuffixOffice[1].trim();
      unitVariants.add(`Office of ${unitStem}`);
      unitVariants.add(`Office of the ${unitStem}`);
    }
    const parentVariants = getAgencyNameVariants(parentPart);
    for (const uv of unitVariants) {
      for (const pv of parentVariants) {
        variants.add(`${uv}, ${pv}`);
        variants.add(`${pv} ${uv}`);
      }
    }
    if (shortName && /^OIG\s+([A-Z]{2,6})$/i.test(shortName.trim())) {
      const deptCode = shortName.trim().split(/\s+/)[1].toUpperCase();
      variants.add(`${deptCode} Office of Inspector General`);
      variants.add(`${deptCode} Office of the Inspector General`);
    }
  }

  if (shortName && shortName.trim().length >= 2) {
    variants.add(shortName.trim());
  }

  return Array.from(variants);
}

/**
 * Resolve a user or cross-link key (IRI, slug, short code, exact name, or
 * "Department of X" <-> "X Department" variant) to a RefSpec agency record.
 */
export function findAgencyRecord<T extends AgencyLookupCandidate>(
  agencies: T[],
  key: string
): T | undefined {
  const cleanKey = key.trim();
  if (!cleanKey || agencies.length === 0) return undefined;
  const lowerKey = cleanKey.toLowerCase();

  // 1. Exact identifier / slug / acronym / Regulations.gov code match
  const exactId = agencies.filter(
    (a) =>
      a.resource_iri.toLowerCase() === lowerKey ||
      a.slug.toLowerCase() === lowerKey ||
      a.short_name.toLowerCase() === lowerKey ||
      a.regulations_gov_codes.some((c) => c.toLowerCase() === lowerKey)
  );
  if (exactId.length === 1) return exactId[0];
  if (exactId.length > 1) {
    // When a parent department and a child office share a short code (e.g. DOE on both
    // Energy Department and EERE), prefer the unique root parent of the other matches.
    const rootMatches = exactId.filter((a) => !a.parent);
    if (rootMatches.length === 1) {
      const rootIri = rootMatches[0].resource_iri;
      const allChildrenOrRoot = exactId.every(
        (a) => a.resource_iri === rootIri || a.parent === rootIri
      );
      if (allChildrenOrRoot) return rootMatches[0];
    }
    return undefined;
  }

  // 2. Exact name or Department variant match ("Department of Justice" <-> "Justice Department")
  const keyVariants = new Set(
    getAgencyNameVariants(cleanKey).map((v) => v.toLowerCase())
  );
  const exactName = agencies.filter((a) => {
    if (keyVariants.has(a.name.toLowerCase())) return true;
    const agencyVariants = getAgencyNameVariants(a.name, a.short_name);
    return agencyVariants.some((v) => v.toLowerCase() === lowerKey);
  });
  if (exactName.length === 1) return exactName[0];

  return undefined;
}

/**
 * Check whether an external archive's agency field (e.g. OIRA agency_name/code
 * or GAO agency column) matches this exact RefSpec agency (strictly no substring
 * bleeding across lookalikes, children, or parent departments).
 */
export function matchesExternalAgencyName(
  candidateName: string,
  candidateCode: string,
  agencyName: string,
  shortName?: string,
  regGovCodes: string[] = [],
  excludedParentCodes: string[] = []
): boolean {
  const excludedSet = new Set(
    excludedParentCodes.map((c) => c.trim().toLowerCase()).filter(Boolean)
  );
  const normCandCode = candidateCode.trim().toLowerCase();

  if (normCandCode && !excludedSet.has(normCandCode)) {
    const normShort = shortName?.trim().toLowerCase() ?? '';
    if (normShort && !excludedSet.has(normShort) && normCandCode === normShort) {
      return true;
    }
    if (
      regGovCodes.some((c) => {
        const nc = c.trim().toLowerCase();
        return nc !== '' && !excludedSet.has(nc) && nc === normCandCode;
      })
    ) {
      return true;
    }
  }

  const normCandName = normalizeAgencyComparisonName(candidateName);
  if (!normCandName) return false;
  const variants = new Set(
    getAgencyNameVariants(agencyName, shortName)
      .map((v) => normalizeAgencyComparisonName(v))
      .filter((v) => v.length > 0 && !excludedSet.has(v))
  );
  return variants.has(normCandName);
}

/**
 * Department-wide OMB 2-digit RIN prefixes (09xx = HHS, 15xx = Treasury, etc.).
 * Only applied when the agency IS that department (never to child bureaus or lookalikes).
 */
const DEPARTMENT_OMB_RIN_PREFIX: Record<string, RegExp> = {
  HHS: /^09\d{2}-/,
  TREAS: /^15\d{2}-/,
  DOE: /^19\d{2}-/,
  EPA: /^20\d{2}-/,
  DOT: /^21\d{2}-/,
  HUD: /^25\d{2}-/,
  VA: /^29\d{2}-/,
  DOD: /^07\d{2}-/,
  DOJ: /^11\d{2}-/,
  DOI: /^10\d{2}-/,
  USDA: /^05\d{2}-/,
  DOC: /^06\d{2}-/,
  DOL: /^12\d{2}-/,
  ED: /^18\d{2}-/,
  DHS: /^16\d{2}-/,
  FCC: /^3060-/,
  NRC: /^3150-/,
  SEC: /^3235-/,
  FTC: /^3084-/,
};

/**
 * Independent agencies that retain an older parent department's 2-digit OMB RIN prefix
 * (e.g. SSA left HHS in 1995 but keeps 09xx; PBGC is independent of DOL but keeps 12xx).
 */
export const DEPARTMENT_RIN_EXCLUDED_AGENCIES: Record<string, ReadonlySet<string>> = {
  HHS: new Set(['SSA', 'social security administration']),
  DOL: new Set(['PBGC', 'pension benefit guaranty corporation']),
};

/** Exact canonical normalized names for top-level departments whose RefSpec record may lack a code. */
const DEPARTMENT_CODE_BY_EXACT_NAME: Record<string, string> = {
  'environmental protection agency': 'EPA',
  'health and human services department': 'HHS',
  'department of health and human services': 'HHS',
  'treasury department': 'TREAS',
  'department of the treasury': 'TREAS',
  'department of treasury': 'TREAS',
  'nuclear regulatory commission': 'NRC',
  'energy department': 'DOE',
  'department of energy': 'DOE',
  'federal communications commission': 'FCC',
};

/** Specific 4-digit OMB sub-agency RIN prefixes (strictly scoped to one bureau/office). */
const SUB_AGENCY_OMB_RIN_PREFIX: Record<string, RegExp> = {
  FERC: /^1902-/,
  EERE: /^1904-/,
  IRS: /^1545-/,
  CMS: /^0938-/,
  FDA: /^0910-/,
  'OIG HHS': /^0936-/,
  NIH: /^0925-/,
  HRSA: /^0906-/,
  IHS: /^0917-/,
  SAMHSA: /^0930-/,
  BOEM: /^1010-/,
  FWS: /^1018-/,
  NOAA: /^0648-/,
  FS: /^0596-/,
  COE: /^0710-/,
};

/**
 * Collect an agency's own non-parent codes (uppercased), stripping any code
 * that belongs to its parent department (e.g., RefSpec lists short_name="DOE"
 * on Energy Efficiency and Renewable Energy Office even though DOE is the parent).
 */
function getOwnAgencyCodes(
  shortName: string | undefined,
  regGovCodes: string[],
  parentCodes: string[]
): string[] {
  const excluded = new Set(
    parentCodes.map((c) => c.trim().toUpperCase()).filter(Boolean)
  );
  return [
    shortName?.trim().toUpperCase() || '',
    ...regGovCodes.map((c) => c.trim().toUpperCase()),
  ].filter((c) => c.length > 0 && !excluded.has(c));
}

/**
 * Match an OIRA review row (with agencyName, agencyCode, and optional RIN) to a
 * federal agency. A parent agency may include its children's records, NEVER the
 * reverse, and NEVER siblings or name lookalikes.
 */
export function matchesOiraAgency(
  candidateName: string,
  candidateCode: string,
  candidateRin: string,
  agencyName: string,
  shortName?: string,
  regGovCodes: string[] = [],
  subAgencies: SubAgencyMatchCandidate[] = [],
  parentCodes: string[] = []
): boolean {
  if (
    matchesExternalAgencyName(
      candidateName,
      candidateCode,
      agencyName,
      shortName,
      regGovCodes,
      parentCodes
    )
  ) {
    return true;
  }

  const cleanRin = candidateRin.trim();
  const ownCodes = getOwnAgencyCodes(shortName, regGovCodes, parentCodes);
  const hasParent = parentCodes.length > 0;

  if (cleanRin) {
    for (const code of ownCodes) {
      const subRe = SUB_AGENCY_OMB_RIN_PREFIX[code];
      if (subRe && subRe.test(cleanRin)) return true;
    }

    if (!hasParent) {
      const deptKeys = new Set<string>(ownCodes);
      const normName = normalizeAgencyComparisonName(agencyName);
      const exactDeptCode = DEPARTMENT_CODE_BY_EXACT_NAME[normName];
      if (exactDeptCode) deptKeys.add(exactDeptCode);
      const candCodeUpper = candidateCode.trim().toUpperCase();
      const candNameNorm = normalizeAgencyComparisonName(candidateName);
      for (const k of deptKeys) {
        const deptRe = DEPARTMENT_OMB_RIN_PREFIX[k];
        if (!deptRe || !deptRe.test(cleanRin)) continue;
        const excluded = DEPARTMENT_RIN_EXCLUDED_AGENCIES[k];
        if (
          excluded &&
          ((candCodeUpper && excluded.has(candCodeUpper)) ||
            (candNameNorm && excluded.has(candNameNorm)))
        ) {
          continue;
        }
        return true;
      }
    }
  }

  if (subAgencies.length > 0) {
    const childExcludedParentCodes = Array.from(new Set([...parentCodes, ...ownCodes]));
    return subAgencies.some((sub) =>
      matchesOiraAgency(
        candidateName,
        candidateCode,
        candidateRin,
        sub.name,
        sub.short_name,
        sub.regulations_gov_codes,
        [],
        childExcludedParentCodes
      )
    );
  }
  return false;
}

/**
 * Match a GAO recommendation agency string to a federal agency (including its
 * children when it is a parent department, never child-to-parent or lookalikes).
 */
export function matchesGaoAgency(
  candidateAgency: string,
  agencyName: string,
  shortName?: string,
  regGovCodes: string[] = [],
  subAgencies: SubAgencyMatchCandidate[] = [],
  parentCodes: string[] = []
): boolean {
  if (
    matchesExternalAgencyName(
      candidateAgency,
      '',
      agencyName,
      shortName,
      regGovCodes,
      parentCodes
    )
  ) {
    return true;
  }
  if (subAgencies.length > 0) {
    const ownCodes = getOwnAgencyCodes(shortName, regGovCodes, parentCodes);
    const childExcluded = Array.from(new Set([...parentCodes, ...ownCodes]));
    return subAgencies.some((sub) =>
      matchesExternalAgencyName(
        candidateAgency,
        '',
        sub.name,
        sub.short_name,
        sub.regulations_gov_codes,
        childExcluded
      )
    );
  }
  return false;
}
