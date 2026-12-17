import type { KeyStat } from '../types/civic.ts';

export interface AgencyLookupCandidate {
  resource_iri: string;
  fr_id: string;
  slug: string;
  name: string;
  short_name: string;
  parent: string;
  regulations_gov_codes: string[];
}

export interface AgencyProfileMetricsInput {
  agencyName: string;
  shortName?: string;
  parentName?: string;
  isFcc?: boolean;
  subAgencyCount: number;
  aliasCount: number;
  reorgCount: number;
  connectedRecordCount: number;
  atlasConceptCount: number;
  oiraRuleCount: number;
  oiraExactCount?: number | null;
  oiraSampleSize?: number;
  oiraTableTotalRows?: number;
  oiraFailed?: boolean;
  gaoRecommendationCount: number;
  gaoSampleSize?: number;
  gaoTableTotalRows?: number;
  gaoIsExact?: boolean;
  gaoFailed?: boolean;
  recentOrdersCount: number;
  eoArchiveTotal?: number;
  eoFailed?: boolean;
  fccFilingCount?: number;
  fccReleaseTotalRows?: number;
  fccSampleSize?: number;
  fccFailed?: boolean;
}

const DEPARTMENTS_WITH_THE = new Set([
  'interior',
  'treasury',
  'air force',
  'army',
  'navy',
]);

function ordinalCongress(numStr: string): string {
  const n = Number(numStr);
  if (!Number.isFinite(n)) return `${numStr}th`;
  const mod100 = n % 100;
  if (mod100 >= 11 && mod100 <= 13) return `${n}th`;
  switch (n % 10) {
    case 1:
      return `${n}st`;
    case 2:
      return `${n}nd`;
    case 3:
      return `${n}rd`;
    default:
      return `${n}th`;
  }
}

/**
 * Detect presidential nomination IDs like "111-pn-220", "111 Pn 220", or
 * "urn:...:111-pn-220" and format them accurately as nomination records
 * rather than an official's personal name.
 */
export function formatNominationRecordLabel(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const tail = trimmed.includes(':') ? trimmed.split(':').pop() || trimmed : trimmed;
  const m = tail.match(/^(\d{2,3})[\s_-]+pn[\s_-]+([1-9]\d{0,4}(?:-\d{1,3})?)$/i);
  if (!m) return null;
  const cong = ordinalCongress(m[1]);
  const num = m[2];
  return `Presidential Nomination PN${num} (${cong} Congress)`;
}

/**
 * Generate normalized naming variants for federal agencies so RefSpec names
 * ("Justice Department", "Interior Department") match GAO/OIRA/Executive Order
 * phrasing ("Department of Justice", "Department of the Interior").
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
  const exactId = agencies.find(
    (a) =>
      a.resource_iri.toLowerCase() === lowerKey ||
      a.slug.toLowerCase() === lowerKey ||
      a.short_name.toLowerCase() === lowerKey ||
      a.regulations_gov_codes.some((c) => c.toLowerCase() === lowerKey)
  );
  if (exactId) return exactId;

  // 2. Exact name or Department variant match ("Department of Justice" <-> "Justice Department")
  const keyVariants = new Set(
    getAgencyNameVariants(cleanKey).map((v) => v.toLowerCase())
  );
  const exactName = agencies.find((a) => {
    if (keyVariants.has(a.name.toLowerCase())) return true;
    const agencyVariants = getAgencyNameVariants(a.name, a.short_name);
    return agencyVariants.some((v) => v.toLowerCase() === lowerKey);
  });
  if (exactName) return exactName;

  // 3. Word-boundary substring match on agency name
  const escaped = lowerKey.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const wordRe = new RegExp(`\\b${escaped}\\b`, 'i');
  const byWord = agencies.find((a) => wordRe.test(a.name));
  if (byWord) return byWord;

  if (lowerKey.length >= 5) {
    return agencies.find((a) => a.name.toLowerCase().includes(lowerKey));
  }
  return undefined;
}

/**
 * Check whether an external archive's agency field (e.g. OIRA agency_name/code
 * or GAO agency column) matches this RefSpec agency.
 */
export function matchesExternalAgencyName(
  candidateName: string,
  candidateCode: string,
  agencyName: string,
  shortName?: string,
  regGovCodes: string[] = []
): boolean {
  const normCandName = candidateName.trim().toLowerCase();
  const normCandCode = candidateCode.trim().toLowerCase();

  if (normCandCode) {
    if (shortName && normCandCode === shortName.trim().toLowerCase()) {
      return true;
    }
    if (regGovCodes.some((c) => c.trim().toLowerCase() === normCandCode)) {
      return true;
    }
  }

  if (!normCandName) return false;
  const variants = getAgencyNameVariants(agencyName).map((v) => v.toLowerCase());
  return variants.some(
    (v) =>
      normCandName === v ||
      (v.length >= 12 && normCandName.includes(v)) ||
      (normCandName.length >= 12 && v.includes(normCandName))
  );
}

/**
 * Match an OIRA review row (with agencyName, agencyCode, and optional RIN) to a
 * federal agency, including child sub-agencies and EPA's official OMB RIN 20xx series
 * (since OIRA files modern EPA reviews under program offices like OW, OAR, OCSPP, OLEM).
 */
export function matchesOiraAgency(
  candidateName: string,
  candidateCode: string,
  candidateRin: string,
  agencyName: string,
  shortName?: string,
  regGovCodes: string[] = [],
  subAgencies: { name: string; short_name: string; regulations_gov_codes: string[] }[] = []
): boolean {
  if (
    matchesExternalAgencyName(
      candidateName,
      candidateCode,
      agencyName,
      shortName,
      regGovCodes
    )
  ) {
    return true;
  }
  if (
    (shortName?.trim().toUpperCase() === 'EPA' ||
      agencyName.trim().toLowerCase() === 'environmental protection agency') &&
    /^20\d{2}-/.test(candidateRin.trim())
  ) {
    return true;
  }
  if (subAgencies.length > 0) {
    return subAgencies.some((sub) =>
      matchesExternalAgencyName(
        candidateName,
        candidateCode,
        sub.name,
        sub.short_name,
        sub.regulations_gov_codes
      )
    );
  }
  return false;
}

/**
 * Extract a human-readable CFR / code notation (e.g. "5 CFR Part 3901") from
 * RefSpec atlas-concepts notations_json or resource URN.
 */
export function extractCfrNotation(
  notationsJson?: string,
  resource?: string
): string | undefined {
  if (notationsJson && notationsJson.trim().startsWith('[')) {
    try {
      const parsed = JSON.parse(notationsJson) as unknown;
      if (Array.isArray(parsed)) {
        const first = parsed.find(
          (v): v is string => typeof v === 'string' && v.trim().length > 0
        );
        if (first) return first.trim();
      }
    } catch {
      // Fall through to URN extraction
    }
  }

  if (resource) {
    const cfrPart = resource.match(/^urn:ref:cfr-part:(\d+):(\d+)$/i);
    if (cfrPart) {
      return `${cfrPart[1]} CFR Part ${cfrPart[2]}`;
    }
  }

  return undefined;
}

function fmtCount(n: number): string {
  return n.toLocaleString('en-US');
}

/**
 * Build up to 6 honest, keyboard-linkable KPI cards for a Federal Agency profile.
 * - Never renders "0" for unknown or failed data (shows "Unavailable" on fetch failure).
 * - Explicitly distinguishes exact release totals from bounded-sample matches.
 * - Links every active metric to its actual evidence section via targetSectionId.
 */
export function buildFederalAgencyStats(
  input: AgencyProfileMetricsInput
): KeyStat[] {
  const candidates: KeyStat[] = [];

  if (input.oiraFailed) {
    candidates.push({
      label: 'OIRA Rule Reviews',
      value: 'Unavailable',
      unit: 'rule reviews',
      scopeNote: 'Source slice unavailable',
      plainNote: 'OIRA rulemaking records could not be loaded for this request.',
      stafferNote: 'oira_reviews fetch failed; omitted zero fallback.',
    });
  } else if (
    (input.oiraExactCount != null && input.oiraExactCount > 0) ||
    input.oiraRuleCount > 0
  ) {
    const hasExact = input.oiraExactCount != null && input.oiraExactCount > 0;
    const displayVal = hasExact ? input.oiraExactCount! : input.oiraRuleCount;
    const totalLabel = input.oiraTableTotalRows
      ? fmtCount(input.oiraTableTotalRows)
      : undefined;
    const sampleLabel = input.oiraSampleSize
      ? fmtCount(input.oiraSampleSize)
      : undefined;

    candidates.push({
      label: 'OIRA Rule Reviews',
      value: fmtCount(displayVal),
      unit: 'rule reviews',
      scopeNote: hasExact
        ? totalLabel
          ? `Exact in release (${totalLabel} total)`
          : 'Exact in release'
        : sampleLabel
          ? `In ${sampleLabel}-row sample`
          : 'Sampled rows',
      plainNote: hasExact
        ? input.oiraRuleCount > 0
          ? `Rulemaking reviews across the full OIRA release (${fmtCount(input.oiraRuleCount)} distinct ${input.oiraRuleCount === 1 ? 'RIN' : 'RINs'} loaded below${sampleLabel ? ` from ${sampleLabel}-row recent sample` : ''}).`
          : 'Rulemaking reviews matched across the full OIRA release.'
        : `Matches in the ${sampleLabel ?? 'bounded'}-row OIRA sample${totalLabel ? ` (out of ${totalLabel} total reviews in release)` : ''}.`,
      stafferNote: hasExact
        ? 'Exact agency count across oira_reviews.'
        : 'Bounded sample count from oira_reviews.',
      targetSectionId: input.oiraRuleCount > 0 ? 'agency-oira-rules' : undefined,
    });
  }

  if (input.gaoFailed) {
    candidates.push({
      label: 'GAO Recommendations',
      value: 'Unavailable',
      unit: 'recommendations',
      scopeNote: 'Source slice unavailable',
      plainNote: 'GAO recommendation records could not be loaded for this request.',
      stafferNote: 'gao_recommendations fetch failed; omitted zero fallback.',
    });
  } else if (input.gaoRecommendationCount > 0) {
    const isExact = Boolean(input.gaoIsExact);
    const totalLabel = input.gaoTableTotalRows
      ? fmtCount(input.gaoTableTotalRows)
      : undefined;
    const sampleLabel = input.gaoSampleSize
      ? fmtCount(input.gaoSampleSize)
      : undefined;

    candidates.push({
      label: 'GAO Recommendations',
      value: fmtCount(input.gaoRecommendationCount),
      unit: 'recommendations',
      scopeNote: isExact
        ? totalLabel
          ? `Exact in release (${totalLabel} total)`
          : 'Exact in release'
        : sampleLabel
          ? `In ${sampleLabel}-row sample`
          : 'Sampled rows',
      plainNote: isExact
        ? `Individual GAO audit recommendations directed to this agency across all ${totalLabel ?? 'indexed'} records in the current release.`
        : `GAO audit recommendations matched within the ${sampleLabel ?? 'bounded'}-row sample${totalLabel ? ` (out of ${totalLabel} total)` : ''}.`,
      stafferNote: isExact
        ? 'Exact row count across gao_recommendations.'
        : 'Bounded sample count from gao_recommendations.',
      targetSectionId: 'agency-gao-recommendations',
    });
  }

  if (input.isFcc) {
    if (input.fccFailed && !input.fccReleaseTotalRows) {
      candidates.push({
        label: 'FCC ECFS Filings',
        value: 'Unavailable',
        unit: 'filings',
        scopeNote: 'Source slice unavailable',
        plainNote: 'FCC ECFS filing records could not be loaded for this request.',
        stafferNote: 'fcc_filings fetch failed; omitted zero fallback.',
      });
    } else if (
      (input.fccReleaseTotalRows && input.fccReleaseTotalRows > 0) ||
      (input.fccFilingCount && input.fccFilingCount > 0)
    ) {
      const hasReleaseTotal = Boolean(
        input.fccReleaseTotalRows && input.fccReleaseTotalRows > 0
      );
      const displayVal = hasReleaseTotal
        ? input.fccReleaseTotalRows!
        : input.fccFilingCount!;
      const loadedCount = input.fccFilingCount ?? 0;

      candidates.push({
        label: 'FCC ECFS Filings',
        value: fmtCount(displayVal),
        unit: 'filings',
        scopeNote: hasReleaseTotal
          ? 'Exact release total'
          : input.fccSampleSize
            ? `In ${fmtCount(input.fccSampleSize)}-row sample`
            : 'Recent sample',
        plainNote: hasReleaseTotal
          ? loadedCount > 0
            ? `Total ECFS filings in this catalog release (${fmtCount(loadedCount)} recent distinct submissions loaded in table below).`
            : 'Total ECFS filings recorded in this catalog release.'
          : `Recent distinct ECFS filings loaded in the ${fmtCount(loadedCount)}-row sample.`,
        stafferNote: hasReleaseTotal
          ? 'Exact fcc_filings row count from release manifest; table displays bounded recent slice.'
          : 'Bounded slice from fcc_filings.',
        targetSectionId: loadedCount > 0 ? 'agency-fcc-filings' : undefined,
      });
    }
  }

  if (input.eoFailed) {
    candidates.push({
      label: 'Executive Orders',
      value: 'Unavailable',
      unit: 'orders',
      scopeNote: 'Source archive unavailable',
      plainNote: 'Executive order archive could not be loaded for this request.',
      stafferNote: 'executive_order_observations fetch failed.',
    });
  } else if (input.recentOrdersCount > 0) {
    const archiveTotal = input.eoArchiveTotal
      ? fmtCount(input.eoArchiveTotal)
      : undefined;
    candidates.push({
      label: 'Executive Orders',
      value: fmtCount(input.recentOrdersCount),
      unit: 'orders',
      scopeNote: archiveTotal
        ? `Exact across ${archiveTotal} indexed orders`
        : 'Exact in EO archive',
      plainNote: archiveTotal
        ? `Executive orders naming this agency across all ${archiveTotal} indexed Federal Register orders.`
        : 'Indexed presidential executive orders naming this agency.',
      stafferNote: 'Uncapped matches across executive_order_observations.',
      targetSectionId: 'agency-executive-orders',
    });
  }

  if (input.connectedRecordCount > 0) {
    candidates.push({
      label: 'Relationship Records',
      value: fmtCount(input.connectedRecordCount),
      unit: 'records',
      scopeNote: 'Exact in entity graph',
      plainNote:
        'Relationship records linking former officials, witnesses, nominations, and organizations in the entity graph.',
      stafferNote:
        'Uncapped node degree in compiled projected_relationships graph.',
      targetSectionId: 'agency-connected-records',
    });
  }

  if (input.atlasConceptCount > 0) {
    candidates.push({
      label: 'CFR & Legal Concepts',
      value: fmtCount(input.atlasConceptCount),
      unit: 'concepts',
      scopeNote: 'Exact in RefSpec Atlas',
      plainNote:
        'Code of Federal Regulations parts and legal subject terms mapped to this agency in RefSpec.',
      stafferNote: 'Matched rows in refspec atlas-concepts.',
      targetSectionId: 'agency-cfr-concepts',
    });
  }

  if (input.subAgencyCount > 0) {
    candidates.push({
      label: 'Sub-Agencies',
      value: fmtCount(input.subAgencyCount),
      unit: 'sub-agencies',
      scopeNote: 'Exact in agency registry',
      plainNote: 'Child bureaus and offices reporting under this department.',
      stafferNote:
        'Count of agency-registry-organizations where parent = resource_iri.',
      targetSectionId: 'agency-subagencies',
    });
  }

  if (input.aliasCount > 0) {
    candidates.push({
      label: 'Historical Names',
      value: fmtCount(input.aliasCount),
      unit: 'names',
      scopeNote: 'Exact in agency registry',
      plainNote:
        'Alternate historical and publisher names mapped to this agency.',
      stafferNote: 'Matched rows in agency-registry-aliases.',
      targetSectionId: 'agency-subagencies',
    });
  }

  if (input.reorgCount > 0) {
    candidates.push({
      label: 'Reorganizations',
      value: fmtCount(input.reorgCount),
      unit: 'events',
      scopeNote: 'Exact in agency registry',
      plainNote: 'Recorded mergers, splits, or renames in agency history.',
      stafferNote: 'agency-registry-events + current_successors.',
      targetSectionId: 'agency-history',
    });
  }

  return candidates.slice(0, 6);
}

/**
 * Build a concise, factual hero summary citing only the real non-zero records
 * available for this agency with honest exact-vs-sampled scope.
 */
export function buildFederalAgencySummary(
  input: AgencyProfileMetricsInput
): string {
  const parts: string[] = [];

  const oiraVal =
    input.oiraExactCount != null && input.oiraExactCount > 0
      ? input.oiraExactCount
      : input.oiraRuleCount;
  if (!input.oiraFailed && oiraVal > 0) {
    const suffix =
      input.oiraExactCount != null && input.oiraExactCount > 0
        ? ''
        : input.oiraSampleSize
          ? ` (in ${fmtCount(input.oiraSampleSize)}-row sample)`
          : ' (sampled)';
    parts.push(
      `${fmtCount(oiraVal)} OIRA rulemaking ${oiraVal === 1 ? 'review' : 'reviews'}${suffix}`
    );
  }
  if (!input.gaoFailed && input.gaoRecommendationCount > 0) {
    const suffix = input.gaoIsExact
      ? ''
      : input.gaoSampleSize
        ? ` (in ${fmtCount(input.gaoSampleSize)}-row sample)`
        : ' (sampled)';
    parts.push(
      `${fmtCount(input.gaoRecommendationCount)} GAO ${input.gaoRecommendationCount === 1 ? 'recommendation' : 'recommendations'}${suffix}`
    );
  }
  if (input.isFcc) {
    if (input.fccReleaseTotalRows && input.fccReleaseTotalRows > 0) {
      parts.push(
        `${fmtCount(input.fccReleaseTotalRows)} FCC ECFS filings in the current release`
      );
    } else if (input.fccFilingCount && input.fccFilingCount > 0) {
      parts.push(`${fmtCount(input.fccFilingCount)} recent FCC ECFS filings`);
    }
  }
  if (!input.eoFailed && input.recentOrdersCount > 0) {
    parts.push(
      `${fmtCount(input.recentOrdersCount)} indexed ${input.recentOrdersCount === 1 ? 'executive order' : 'executive orders'}`
    );
  }
  if (input.connectedRecordCount > 0) {
    parts.push(
      `${fmtCount(input.connectedRecordCount)} entity relationship ${input.connectedRecordCount === 1 ? 'record' : 'records'}`
    );
  }
  if (input.atlasConceptCount > 0) {
    parts.push(
      `${fmtCount(input.atlasConceptCount)} RefSpec CFR & legal ${input.atlasConceptCount === 1 ? 'concept' : 'concepts'}`
    );
  }
  if (input.subAgencyCount > 0) {
    parts.push(
      `${fmtCount(input.subAgencyCount)} child ${input.subAgencyCount === 1 ? 'sub-agency' : 'sub-agencies'}`
    );
  }
  if (input.aliasCount > 0) {
    parts.push(
      `${fmtCount(input.aliasCount)} historical name ${input.aliasCount === 1 ? 'variation' : 'variations'}`
    );
  }

  const parentClause = input.parentName
    ? ` within ${input.parentName}`
    : '';

  if (parts.length === 0) {
    return `${input.agencyName} is a federal agency${parentClause} recorded in the Federal Register and Regulations.gov agency registry.`;
  }

  const topParts = parts.slice(0, 4);
  const joined =
    topParts.length === 1
      ? topParts[0]
      : `${topParts.slice(0, -1).join(', ')}, and ${topParts[topParts.length - 1]}`;

  return `${input.agencyName}${parentClause} is indexed in federal rulemaking, oversight, and registry records with ${joined}.`;
}
