import { parquetReadObjects } from 'hyparquet';
import { compressors } from 'hyparquet-compressors';
import { REFSPEC_POINTER_URL } from '../config/catalogUrls.ts';
import {
  asNumber,
  asString,
} from '../utils/civicPrimitives.ts';
import {
  isExcludedPolicyAreaLabel,
  toPolicyAreaSlug,
} from '../utils/topicSlug.ts';
import { TtlCache } from '../utils/ttlCache.ts';
import { openReleaseTable, readFullTableColumns } from './core/parquetSlice.ts';
import { warnEmpty } from './logger.ts';
import {
  getCatalogManifest,
  getLiveManifest,
  readParquetTable,
  type CatalogManifestCache,
} from './manifestService.ts';

export const CRS_POLICY_SCHEME_IRI = 'urn:ref:atlas-resource-scheme:crs-policy-areas';

interface RawAtlasConcept {
  resource?: unknown;
  pref_label?: unknown;
  definition?: unknown;
  scheme?: unknown;
}

export interface CrsConceptRecord {
  slug: string;
  name: string;
  resourceIri: string;
  definition?: string;
  matchingSchemes: { scheme: string; resourceIri: string; definition?: string }[];
}

export interface PolicyAreaAggregate {
  totalBills: number;
  byCongress: Map<number, number>;
  recentBills: {
    billId: string;
    congress: number;
    billType: string;
    billNumber: string;
    title: string;
    sponsorBioguideId: string;
    sponsorName: string;
    latestActionDate: string;
    latestActionText: string;
    stage: string;
  }[];
  sponsorCounts: Map<string, { name: string; count: number }>;
  subjectCounts: Map<string, number>;
  committeeCounts: Map<string, { name: string; chamber: string; count: number }>;
}

export interface BillsSnapshotCache {
  releaseId: string;
  releaseShortId: string;
  updatedDate: string;
  totalBillsScanned: number;
  currentCongress: number;
  priorCongress: number;
  byPolicyArea: Map<string, PolicyAreaAggregate>;
  excludedNonScheme: Map<string, number>;
}

export interface ConceptSnapshotCache {
  conceptsBySlug: Map<string, CrsConceptRecord>;
  conceptsByLowerName: Map<string, CrsConceptRecord>;
}

export interface PolicyCrosswalk {
  agencyCodes: string[];
  ldaCodes: string[];
  dashboardSlugs: string[];
  /** Optional keyword gate applied to broad cabinet departments when filtering OIRA reviews. */
  ruleKeywords?: RegExp;
  /** Sub-office agency codes dedicated strictly to this topic (always included without keyword filter). */
  dedicatedRuleCodes?: string[];
}

const CONCEPT_CACHE = new TtlCache<ConceptSnapshotCache>({
  ttlMs: 30 * 60 * 1000,
  maxEntries: 4,
});

const BILLS_AGG_CACHE = new TtlCache<BillsSnapshotCache>({
  ttlMs: 30 * 60 * 1000,
  maxEntries: 4,
});

export const LDA_CODE_TITLES: Record<string, string> = {
  AGR: 'Agriculture',
  BAN: 'Banking',
  BUD: 'Budget and appropriations',
  CAW: 'Clean air and water',
  CIV: 'Civil rights and civil liberties',
  COM: 'Communications and broadcasting',
  CPI: 'Computer industry',
  DEF: 'Defense',
  DIS: 'Disaster planning and emergencies',
  ECN: 'Economics and economic development',
  EDU: 'Education',
  ENG: 'Energy and nuclear',
  ENV: 'Environment and Superfund',
  FAM: 'Family issues and welfare',
  FIN: 'Financial institutions and investments',
  FOR: 'Foreign relations',
  FUE: 'Fuel, gas, and oil',
  GOV: 'Government issues',
  HCR: 'Health issues',
  HOU: 'Housing',
  IMM: 'Immigration',
  IND: 'Indian and Native American affairs',
  LAW: 'Law enforcement and crime',
  LBR: 'Labor, antitrust, and workplace',
  MED: 'Medical research and disease',
  MMM: 'Medicare and Medicaid',
  NAT: 'Natural resources',
  PHA: 'Pharmacy',
  RET: 'Retirement',
  SCI: 'Science and technology',
  TAX: 'Taxation and internal revenue',
  TEC: 'Telecommunications',
  TOU: 'Travel and tourism',
  TRA: 'Transportation',
  TRD: 'Trade (domestic and foreign)',
  UTI: 'Utilities',
  VET: 'Veterans',
  WAS: 'Waste and hazardous materials',
  WEL: 'Welfare',
};

// Optional structured crosswalk from CRS policy areas to official federal codes & canonical dashboards.
// Areas without verified codes emit honest empty-section notes (Decision C).
export const CRS_POLICY_CROSSWALK: Record<string, PolicyCrosswalk> = {
  health: {
    agencyCodes: ['HHS', 'CMS', 'FDA', 'CDC', 'NIH'],
    ldaCodes: ['HCR', 'MMM', 'PHA', 'MED'],
    dashboardSlugs: ['medicare-medicaid-drugs', 'clinician-industry-payments', 'federal-rulemaking'],
  },
  taxation: {
    agencyCodes: ['TREAS', 'IRS'],
    ldaCodes: ['TAX'],
    dashboardSlugs: ['federal-budget', 'lobbying-and-outside-spending'],
  },
  'armed-forces-and-national-security': {
    agencyCodes: ['DOD', 'DHS', 'VA', 'STATE'],
    ldaCodes: ['DEF', 'VET'],
    dashboardSlugs: ['awards-and-leases', 'federal-budget'],
  },
  'international-affairs': {
    agencyCodes: ['STATE', 'USAID', 'DOD'],
    ldaCodes: ['FOR'],
    dashboardSlugs: ['foreign-agent-registrations', 'executive-orders-and-statements'],
  },
  'government-operations-and-politics': {
    agencyCodes: ['OMB', 'OPM', 'GSA', 'NARA'],
    ldaCodes: ['GOV'],
    dashboardSlugs: ['federal-rulemaking', 'gao-recommendations', 'agency-history'],
  },
  'crime-and-law-enforcement': {
    agencyCodes: ['DOJ', 'FBI', 'DHS', 'ATF'],
    ldaCodes: ['LAW'],
    dashboardSlugs: ['supreme-court-cases', 'agency-court-challenges'],
  },
  'public-lands-and-natural-resources': {
    agencyCodes: ['DOI', 'USDA', 'BLM', 'NPS'],
    ldaCodes: ['NAT'],
    dashboardSlugs: ['federal-rulemaking', 'agency-court-challenges'],
  },
  'foreign-trade-and-international-finance': {
    agencyCodes: ['DOC', 'USTR', 'TREAS'],
    ldaCodes: ['TRD'],
    dashboardSlugs: ['foreign-agent-registrations', 'lobbying-and-outside-spending'],
  },
  education: {
    agencyCodes: ['ED'],
    ldaCodes: ['EDU'],
    dashboardSlugs: ['awards-and-leases', 'gao-recommendations'],
  },
  congress: {
    agencyCodes: [],
    ldaCodes: ['GOV'],
    dashboardSlugs: ['hearings-and-witnesses', 'house-office-spending', 'scorecards-and-votes'],
  },
  'transportation-and-public-works': {
    agencyCodes: ['DOT', 'FAA', 'FHWA', 'FTA'],
    ldaCodes: ['TRA'],
    dashboardSlugs: ['awards-and-leases', 'federal-rulemaking'],
  },
  'finance-and-financial-sector': {
    agencyCodes: ['TREAS', 'SEC', 'CFPB', 'FDIC', 'OCC'],
    ldaCodes: ['FIN', 'BAN'],
    dashboardSlugs: ['sec-corporate-reports', 'company-ownership-and-boards'],
  },
  immigration: {
    agencyCodes: ['DHS', 'DOJ', 'STATE'],
    dedicatedRuleCodes: ['USCIS', 'USICE', 'USCBP', 'EOIR', 'INS'],
    ruleKeywords: /\b(immigr\w*|visa|visas|asylum|refugee\w*|citizenship|naturaliz\w*|border|alien\w*|deport\w*|removal|parole|daca|tps|h-1b|h-2a|h-2b|l-1|eb-5|green card|uscis|eoir|consular|passport\w*|nonimmigrant\w*|inadmissib\w*)\b/i,
    ldaCodes: ['IMM'],
    dashboardSlugs: ['federal-rulemaking', 'supreme-court-cases'],
  },
  commerce: {
    agencyCodes: ['DOC', 'FTC', 'SBA'],
    ldaCodes: ['TRD'],
    dashboardSlugs: ['company-ownership-and-boards', 'sec-corporate-reports'],
  },
  energy: {
    agencyCodes: ['DOE', 'FERC', 'NRC', 'EPA', 'DOI'],
    ldaCodes: ['ENG', 'FUE', 'UTI'],
    dashboardSlugs: ['federal-rulemaking', 'lobbying-and-outside-spending', 'agency-court-challenges'],
  },
  'labor-and-employment': {
    agencyCodes: ['DOL', 'NLRB', 'EEOC'],
    ldaCodes: ['LBR'],
    dashboardSlugs: ['federal-rulemaking', 'gao-recommendations'],
  },
  'agriculture-and-food': {
    agencyCodes: ['USDA', 'FDA'],
    ldaCodes: ['AGR'],
    dashboardSlugs: ['federal-rulemaking', 'awards-and-leases'],
  },
  'environmental-protection': {
    agencyCodes: ['EPA', 'DOI', 'NOAA'],
    ldaCodes: ['ENV', 'CAW', 'WAS'],
    dashboardSlugs: ['federal-rulemaking', 'agency-court-challenges', 'scorecards-and-votes'],
  },
  'science-technology-communications': {
    agencyCodes: ['FCC', 'NSF', 'NIST', 'NASA', 'NTIA'],
    ldaCodes: ['TEC', 'COM', 'CPI', 'SCI'],
    dashboardSlugs: ['fcc-filings', 'federal-rulemaking'],
  },
  'economics-and-public-finance': {
    agencyCodes: ['TREAS', 'OMB', 'IRS', 'GSA'],
    ldaCodes: ['BUD', 'ECN', 'TAX'],
    dashboardSlugs: ['federal-budget', 'house-office-spending', 'gao-recommendations'],
  },
  'emergency-management': {
    agencyCodes: ['DHS', 'FEMA'],
    ldaCodes: ['DIS'],
    dashboardSlugs: ['awards-and-leases', 'gao-recommendations'],
  },
  'housing-and-community-development': {
    agencyCodes: ['HUD'],
    ldaCodes: ['HOU'],
    dashboardSlugs: ['awards-and-leases', 'federal-budget'],
  },
  'social-welfare': {
    agencyCodes: ['SSA', 'HHS'],
    ldaCodes: ['WEL', 'RET'],
    dashboardSlugs: ['federal-budget', 'medicare-medicaid-drugs'],
  },
  'native-americans': {
    agencyCodes: ['DOI', 'BIA', 'IHS'],
    ldaCodes: ['IND'],
    dashboardSlugs: ['awards-and-leases', 'federal-rulemaking'],
  },
  law: {
    agencyCodes: ['DOJ'],
    ldaCodes: ['LAW'],
    dashboardSlugs: ['supreme-court-cases', 'agency-court-challenges'],
  },
  'civil-rights-and-liberties-minority-issues': {
    agencyCodes: ['DOJ', 'EEOC', 'HUD'],
    ldaCodes: ['CIV'],
    dashboardSlugs: ['supreme-court-cases', 'scorecards-and-votes'],
  },
  'water-resources-development': {
    agencyCodes: ['EPA', 'DOI', 'USACE'],
    ldaCodes: ['CAW', 'NAT'],
    dashboardSlugs: ['federal-rulemaking', 'awards-and-leases'],
  },
  families: {
    agencyCodes: ['HHS'],
    ldaCodes: ['FAM'],
    dashboardSlugs: ['federal-budget', 'bill-version-changes'],
  },
  'sports-and-recreation': {
    agencyCodes: ['DOI', 'NPS'],
    ldaCodes: ['TOU'],
    dashboardSlugs: ['bill-version-changes'],
  },
  'arts-culture-religion': {
    agencyCodes: ['NEA', 'NEH', 'IMLS'],
    ldaCodes: [],
    dashboardSlugs: ['bill-version-changes'],
  },
  animals: {
    agencyCodes: ['DOI', 'USDA', 'FWS'],
    ldaCodes: [],
    dashboardSlugs: ['federal-rulemaking', 'bill-version-changes'],
  },
  'social-sciences-and-history': {
    agencyCodes: ['NARA'],
    ldaCodes: [],
    dashboardSlugs: ['bill-version-changes'],
  },
};

function shortSchemeLabel(schemeIri: string): string {
  const parts = schemeIri.split(':');
  return parts[parts.length - 1] || schemeIri;
}

export async function loadCrsConceptSnapshot(forceRefresh = false): Promise<ConceptSnapshotCache> {
  return CONCEPT_CACHE.getOrLoad(
    'crs-policy-concepts',
    async () => {
      const refspecMan = await getCatalogManifest(REFSPEC_POINTER_URL, forceRefresh);
      const rows = await readParquetTable<RawAtlasConcept>(refspecMan, 'atlas-concepts', [
        'resource',
        'pref_label',
        'definition',
        'scheme',
      ]);

      const conceptsBySlug = new Map<string, CrsConceptRecord>();
      const conceptsByLowerName = new Map<string, CrsConceptRecord>();
      const otherByLower = new Map<
        string,
        { scheme: string; resourceIri: string; definition?: string }[]
      >();

      for (const row of rows) {
        const scheme = asString(row.scheme);
        const label = asString(row.pref_label).trim();
        const resourceIri = asString(row.resource).trim();
        const definition = asString(row.definition).trim() || undefined;
        if (!label) continue;
        const lower = label.toLowerCase();
        if (scheme === CRS_POLICY_SCHEME_IRI) {
          const slug = toPolicyAreaSlug(label);
          const rec: CrsConceptRecord = {
            slug,
            name: label,
            resourceIri,
            definition,
            matchingSchemes: [],
          };
          conceptsBySlug.set(slug, rec);
          conceptsByLowerName.set(lower, rec);
        } else {
          const list = otherByLower.get(lower) ?? [];
          list.push({
            scheme: shortSchemeLabel(scheme),
            resourceIri,
            definition,
          });
          otherByLower.set(lower, list);
        }
      }

      for (const [lower, rec] of conceptsByLowerName) {
        const matches = otherByLower.get(lower);
        if (matches && matches.length > 0) {
          rec.matchingSchemes = matches.slice(0, 12);
        }
      }

      return { conceptsBySlug, conceptsByLowerName };
    },
    forceRefresh
  );
}

function getOrCreateAggregate(
  map: Map<string, PolicyAreaAggregate>,
  lowerName: string
): PolicyAreaAggregate {
  let agg = map.get(lowerName);
  if (!agg) {
    agg = {
      totalBills: 0,
      byCongress: new Map(),
      recentBills: [],
      sponsorCounts: new Map(),
      subjectCounts: new Map(),
      committeeCounts: new Map(),
    };
    map.set(lowerName, agg);
  }
  return agg;
}

function extractSubjectLabels(rawSubjects: unknown): string[] {
  if (!Array.isArray(rawSubjects)) return [];
  const out: string[] = [];
  for (const item of rawSubjects) {
    if (typeof item === 'string' && item.trim()) {
      out.push(item.trim());
    } else if (item && typeof item === 'object' && 'element' in item) {
      const val = asString((item as { element?: unknown }).element).trim();
      if (val) out.push(val);
    }
  }
  return out;
}

export async function loadBillsAggregateSnapshot(forceRefresh = false): Promise<BillsSnapshotCache> {
  const manifest = await getLiveManifest(forceRefresh);
  const cacheKey = `bills-agg::${manifest.releaseId}`;

  return BILLS_AGG_CACHE.getOrLoad(
    cacheKey,
    async () => {
      const conceptSnap = await loadCrsConceptSnapshot(forceRefresh);
      const { file: billsFile, meta: billsMeta } = await openReleaseTable(
        manifest,
        'congress_bills'
      );
      const { file: commFile, meta: commMeta } = await openReleaseTable(
        manifest,
        'bill_committees'
      );

      const [billRows, commRows] = await Promise.all([
        parquetReadObjects({
          file: billsFile,
          metadata: billsMeta,
          compressors,
          columns: [
            'bill_id',
            'congress',
            'bill_type',
            'bill_number',
            'title',
            'policy_area',
            'latest_action_date',
            'latest_action_text',
            'stage',
            'sponsor_bioguide_id',
            'sponsor_full_name',
            'subjects',
          ],
        }) as Promise<Record<string, unknown>[]>,
        parquetReadObjects({
          file: commFile,
          metadata: commMeta,
          compressors,
          columns: ['bill_id', 'system_code', 'name', 'chamber', 'is_subcommittee'],
        }) as Promise<Record<string, unknown>[]>,
      ]);

      const byPolicyArea = new Map<string, PolicyAreaAggregate>();
      const excludedNonScheme = new Map<string, number>();
      const billToPolicyLower = new Map<string, string>();
      let maxCongress = 0;

      for (const row of billRows) {
        const policyArea = asString(row.policy_area).trim();
        if (!policyArea) continue;
        const lower = policyArea.toLowerCase();
        const congress = asNumber(row.congress);
        if (congress > maxCongress) maxCongress = congress;

        if (!conceptSnap.conceptsByLowerName.has(lower)) {
          if (isExcludedPolicyAreaLabel(policyArea)) {
            excludedNonScheme.set(policyArea, (excludedNonScheme.get(policyArea) ?? 0) + 1);
          }
          continue;
        }

        const agg = getOrCreateAggregate(byPolicyArea, lower);
        agg.totalBills += 1;
        if (congress > 0) {
          agg.byCongress.set(congress, (agg.byCongress.get(congress) ?? 0) + 1);
        }

        const billId = asString(row.bill_id).trim();
        if (billId) {
          billToPolicyLower.set(billId, lower);
        }

        const sponsorId = asString(row.sponsor_bioguide_id).trim();
        const sponsorName = asString(row.sponsor_full_name).trim();
        if (sponsorId && sponsorName) {
          const prev = agg.sponsorCounts.get(sponsorId);
          if (prev) {
            prev.count += 1;
          } else {
            agg.sponsorCounts.set(sponsorId, { name: sponsorName, count: 1 });
          }
        }

        for (const subj of extractSubjectLabels(row.subjects)) {
          agg.subjectCounts.set(subj, (agg.subjectCounts.get(subj) ?? 0) + 1);
        }

        if (agg.recentBills.length < 400 || congress >= maxCongress - 1) {
          agg.recentBills.push({
            billId,
            congress,
            billType: asString(row.bill_type).trim(),
            billNumber: asString(row.bill_number).trim(),
            title: asString(row.title).trim(),
            sponsorBioguideId: sponsorId,
            sponsorName,
            latestActionDate: asString(row.latest_action_date).trim(),
            latestActionText: asString(row.latest_action_text).trim(),
            stage: asString(row.stage).trim(),
          });
        }
      }

      // Join top-level committees from bill_committees onto each official policy area
      for (const row of commRows) {
        if (row.is_subcommittee === true) continue;
        const billId = asString(row.bill_id).trim();
        const lower = billToPolicyLower.get(billId);
        if (!lower) continue;
        const systemCode = asString(row.system_code).trim();
        const name = asString(row.name).trim();
        if (!systemCode || !name) continue;
        const agg = byPolicyArea.get(lower);
        if (!agg) continue;
        const prev = agg.committeeCounts.get(systemCode);
        if (prev) {
          prev.count += 1;
        } else {
          agg.committeeCounts.set(systemCode, {
            name,
            chamber: asString(row.chamber).trim(),
            count: 1,
          });
        }
      }

      // Sort & trim recentBills per policy area so the cached snapshot stays lean
      for (const agg of byPolicyArea.values()) {
        agg.recentBills.sort((a, b) => {
          const cmpDate = b.latestActionDate.localeCompare(a.latestActionDate);
          if (cmpDate !== 0) return cmpDate;
          return b.congress - a.congress;
        });
        if (agg.recentBills.length > 30) {
          agg.recentBills = agg.recentBills.slice(0, 30);
        }
      }

      const currentCongress = maxCongress || 119;
      return {
        releaseId: manifest.releaseId,
        releaseShortId: manifest.releaseShortId,
        updatedDate: manifest.updatedDate,
        totalBillsScanned: billRows.length,
        currentCongress,
        priorCongress: currentCongress - 1,
        byPolicyArea,
        excludedNonScheme,
      };
    },
    forceRefresh
  );
}

export interface LobbyingIssueAggregateEntry {
  firmIncomeUsd: number;
  inHouseExpensesUsd: number;
  count: number;
}

export interface LobbyingAggregateSnapshot {
  totalRows: number;
  byCode: Map<string, LobbyingIssueAggregateEntry>;
}

export interface OiraReviewSlimRow extends Record<string, unknown> {
  rin?: unknown;
  agency_code?: unknown;
  agency_name?: unknown;
  title?: unknown;
  stage?: unknown;
  review_status?: unknown;
  received_date?: unknown;
}

const LOBBYING_AGG_CACHE = new TtlCache<LobbyingAggregateSnapshot>({
  ttlMs: 30 * 60 * 1000,
  maxEntries: 4,
});

const OIRA_FULL_CACHE = new TtlCache<OiraReviewSlimRow[]>({
  ttlMs: 30 * 60 * 1000,
  maxEntries: 4,
});

export async function loadFullOiraReviews(
  manifest: CatalogManifestCache
): Promise<OiraReviewSlimRow[]> {
  return OIRA_FULL_CACHE.getOrLoad(manifest.releaseId, async () => {
    const res = await readFullTableColumns<OiraReviewSlimRow>(manifest, 'oira_reviews', [
      'rin',
      'agency_code',
      'agency_name',
      'title',
      'stage',
      'review_status',
      'received_date',
    ]).catch((err) => {
      warnEmpty('crsTopicService', 'oira_reviews')(err);
      return { rows: [] as OiraReviewSlimRow[] };
    });
    return [...res.rows].sort((a, b) =>
      asString(b.received_date).localeCompare(asString(a.received_date))
    );
  });
}

export async function loadFullLobbyingIssueAggregates(
  manifest: CatalogManifestCache
): Promise<LobbyingAggregateSnapshot> {
  return LOBBYING_AGG_CACHE.getOrLoad(manifest.releaseId, async () => {
    const res = await readFullTableColumns<{
      issue_code?: unknown;
      income?: unknown;
      expenses?: unknown;
    }>(manifest, 'lobbying_issue_financial_observations', ['issue_code', 'income', 'expenses']).catch(
      (err) => {
        warnEmpty('crsTopicService', 'lobbying_issue_financial_observations')(err);
        return { rows: [] as { issue_code?: unknown; income?: unknown; expenses?: unknown }[] };
      }
    );
    const byCode = new Map<string, LobbyingIssueAggregateEntry>();
    for (const row of res.rows) {
      const code = asString(row.issue_code).trim().toUpperCase();
      if (!code) continue;
      const inc = asNumber(row.income);
      const exp = asNumber(row.expenses);
      const prev = byCode.get(code);
      if (prev) {
        if (inc > 0) prev.firmIncomeUsd += inc;
        if (exp > 0) prev.inHouseExpensesUsd += exp;
        prev.count += 1;
      } else {
        byCode.set(code, {
          firmIncomeUsd: inc > 0 ? inc : 0,
          inHouseExpensesUsd: exp > 0 ? exp : 0,
          count: 1,
        });
      }
    }
    return { totalRows: res.rows.length, byCode };
  });
}
