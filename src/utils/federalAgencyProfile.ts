import type { KeyStat } from '../types/visualizations.ts';
import { formatOrdinal as ordinalCongress } from './civicPrimitives.ts';
import { getAgencyNameVariants } from './federalAgencyMatching.ts';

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
 * Extract a concise Senate nomination reference like "PN24-7 (119th Congress)"
 * suitable for appending to role details without replacing the nominee's name.
 */
function formatNominationCitation(raw: string): string | null {
  const full = formatNominationRecordLabel(raw);
  if (!full) return null;
  return full.replace(/^Presidential Nomination\s+/i, '');
}

/**
 * Resolves the display label and kind for a graph edge endpoint, always
 * prioritizing a resolved canonical person/organization name over a Senate
 * nomination identifier while preserving the nomination citation for role details.
 */
export function resolveRelationshipEndpointDisplay(params: {
  canonicalName?: string;
  identifier: string;
  entityId: string;
  rawKind: string;
  fallbackLabel: string;
}): {
  label: string;
  kind: string;
  nominationCitation?: string;
} {
  const canonical = params.canonicalName?.trim();
  const nomLabel =
    formatNominationRecordLabel(params.identifier) ||
    formatNominationRecordLabel(params.entityId);
  const nomCitation =
    formatNominationCitation(params.identifier) ||
    formatNominationCitation(params.entityId) ||
    undefined;

  if (canonical) {
    return {
      label: canonical,
      kind: params.rawKind,
      nominationCitation: nomCitation,
    };
  }
  if (nomLabel) {
    return {
      label: nomLabel,
      kind: 'nomination',
      nominationCitation: nomCitation,
    };
  }
  return {
    label: params.fallbackLabel,
    kind: params.rawKind,
  };
}

/**
 * Primary statutory CFR title & part ranges for major federal agencies so
 * agency profiles surface their core regulations alongside ethics/admin parts.
 */
const PRIMARY_CFR_RANGES_BY_AGENCY: Record<string, { title: number; minPart: number; maxPart: number }> = {
  FCC: { title: 47, minPart: 0, maxPart: 101 },
  EPA: { title: 40, minPart: 1, maxPart: 1099 },
  NRC: { title: 10, minPart: 0, maxPart: 199 },
  FERC: { title: 18, minPart: 1, maxPart: 399 },
  FDA: { title: 21, minPart: 1, maxPart: 1299 },
  SEC: { title: 17, minPart: 200, maxPart: 300 },
  FTC: { title: 16, minPart: 0, maxPart: 999 },
  FAA: { title: 14, minPart: 1, maxPart: 199 },
  IRS: { title: 26, minPart: 1, maxPart: 602 },
};

export function matchesAgencyPrimaryCfr(
  resource: string,
  shortName?: string,
  regGovCodes: string[] = []
): boolean {
  const m = resource.match(/^urn:ref:cfr-part:(\d+):(\d+)$/i);
  if (!m) return false;
  const title = Number(m[1]);
  const part = Number(m[2]);
  const keys = [shortName?.toUpperCase() || '', ...regGovCodes.map((c) => c.toUpperCase())].filter(Boolean);
  for (const k of keys) {
    const range = PRIMARY_CFR_RANGES_BY_AGENCY[k];
    if (range && title === range.title && part >= range.minPart && part <= range.maxPart) {
      return true;
    }
  }
  return false;
}

/**
 * Parse a Treasury Account Symbol URN like "urn:ref:treasury-account:027%200100"
 * or "urn:ref:treasury-account:027X0100" into a clean account symbol and fund type.
 */
export function extractTreasuryAccountSymbol(
  resource?: string
): { symbol: string; availability: string } | null {
  if (!resource) return null;
  const m = resource.match(/^urn:ref:treasury-account:(.+)$/i);
  if (!m) return null;
  let raw = m[1].trim();
  try {
    raw = decodeURIComponent(raw).trim();
  } catch {
    // Preserve raw URN token if malformed percent-encoding appears
  }
  const noYear = raw.match(/^(\d{3})X(\d{4})$/i);
  if (noYear) {
    return { symbol: `${noYear[1]}-X-${noYear[2]}`, availability: 'No-year appropriation' };
  }
  const annual = raw.match(/^(\d{3})\s+(\d{4})$/);
  if (annual) {
    return { symbol: `${annual[1]}-${annual[2]}`, availability: 'Annual or multi-year' };
  }
  return { symbol: raw.replace(/\s+/g, '-'), availability: 'Treasury account' };
}

/**
 * Strip redundant agency prefixes/suffixes from Treasury Account Symbol labels
 * such as "Federal Communication Commission — Salaries and Expenses, Federal Communications Commission".
 */
export function cleanTreasuryAccountLabel(label: string, agencyName: string): string {
  let clean = label.trim();
  // Remove leading "<Agency Name> — " (allowing minor singular/plural typo like Communication vs Communications)
  const dashIdx = clean.indexOf(' — ');
  if (dashIdx > 0) {
    clean = clean.slice(dashIdx + 3).trim();
  }
  const variants = getAgencyNameVariants(agencyName);
  for (const v of variants) {
    if (v.length < 6) continue;
    const escaped = v.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    clean = clean.replace(new RegExp(`,\\s*${escaped}\\s*$`, 'i'), '').trim();
  }
  // Also strip trailing ", <short stem>" like ", Agriculture" or ", Commerce"
  const deptStem = agencyName.match(/^(?:Department\s+of\s+(?:the\s+)?)?(.+?)(?:\s+Department)?$/i)?.[1]?.trim();
  if (deptStem && deptStem.length >= 5) {
    const escaped = deptStem.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    clean = clean.replace(new RegExp(`,\\s*${escaped}\\s*$`, 'i'), '').trim();
  }
  return clean || label.trim();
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
    const court = resource.match(/^urn:ref:courtlistener-jurisdiction:([a-z0-9_-]+)$/i);
    if (court) {
      return court[1].toUpperCase();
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
      label: 'OIRA rule reviews',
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
      label: 'OIRA rule reviews',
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
      label: 'GAO recommendations',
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
      label: 'GAO recommendations',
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
        label: 'FCC ECFS filings',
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
        label: 'FCC ECFS filings',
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
      label: 'Executive orders',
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
      label: 'Executive orders',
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
      label: 'Relationship records',
      value: fmtCount(input.connectedRecordCount),
      unit: 'records',
      scopeNote: 'Exact in linked public records',
      plainNote:
        'Relationship records linking former officials, witnesses, nominations, and organizations across public filings.',
      stafferNote:
        'Uncapped node degree in compiled projected_relationships graph.',
      targetSectionId: 'agency-connected-records',
    });
  }

  if (input.atlasConceptCount > 0) {
    candidates.push({
      label: 'CFR and legal concepts',
      value: fmtCount(input.atlasConceptCount),
      unit: 'concepts',
      scopeNote: 'Official legal and regulatory index',
      plainNote:
        'Code of Federal Regulations parts and legal subject terms mapped to this agency.',
      stafferNote: 'Matched rows in legal concepts index.',
      targetSectionId: 'agency-cfr-concepts',
    });
  }

  if (input.subAgencyCount > 0) {
    candidates.push({
      label: 'Sub-agencies',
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
      label: 'Alternate names',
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
      `${fmtCount(input.atlasConceptCount)} CFR and legal ${input.atlasConceptCount === 1 ? 'concept' : 'concepts'}`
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
