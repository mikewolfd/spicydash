import { parquetReadObjects } from 'hyparquet';
import { compressors } from 'hyparquet-compressors';
import { REFSPEC_POINTER_URL } from '../config/catalogUrls.ts';
import {
  asNumber,
  asString,
  formatIsoDate,
} from '../utils/civicPrimitives.ts';
import {
  isExcludedPolicyAreaLabel,
  toPolicyAreaSlug,
} from '../utils/topicSlug.ts';
import { TtlCache } from '../utils/ttlCache.ts';
import { openReleaseTableParts, readFullTableColumns } from './core/parquetSlice.ts';
import { CRS_POLICY_CROSSWALK } from './crsTopicCrosswalk.ts';
import { checkBillStage, findFailedSteps } from './topicStages.ts';
import {
  getCatalogManifest,
  getLiveManifest,
  readParquetTable,
  type CatalogManifestCache,
} from './manifestService.ts';

const CRS_POLICY_SCHEME_IRI = 'urn:ref:atlas-resource-scheme:crs-policy-areas';
const LDA_ISSUE_SCHEME_IRI = 'urn:ref:atlas-resource-scheme:lda-general-issue-codes';

interface RawAtlasConcept {
  resource?: unknown;
  pref_label?: unknown;
  definition?: unknown;
  scheme?: unknown;
  notations_json?: unknown;
}

export interface CrsConceptRecord {
  slug: string;
  name: string;
  resourceIri: string;
  definition?: string;
}

export interface TopicBill {
  billId: string;
  congress: number;
  billType: string;
  billNumber: string;
  title: string;
  sponsorBioguideId: string;
  sponsorName: string;
  latestActionDate: string;
  stage: string;
}

/** The bills of one policy area or of one detailed subject. */
export interface BillAggregate {
  totalBills: number;
  byCongress: Map<number, number>;
  recentBills: TopicBill[];
  /** Bills that got past committee but are not law, newest Congress and newest action first. */
  movedBills: TopicBill[];
  /** Bills signed into law, newest first. */
  laws: TopicBill[];
  lawsByCongress: Map<number, number>;
  /** Of the two newest Congresses, so that the names are people active now. */
  sponsorCounts: Map<string, { name: string; count: number }>;
  subjectCounts: Map<string, number>;
  /** Of the two newest Congresses. */
  committeeCounts: Map<string, { name: string; chamber: string; count: number }>;
  /** Official policy areas of these bills, lower case. */
  areaCounts: Map<string, number>;
}

export interface BillsSnapshotCache {
  releaseId: string;
  releaseShortId: string;
  updatedDate: string;
  totalBillsScanned: number;
  /** The newest Congress with enough bills to compare topics by. Pages lead with it. */
  currentCongress: number;
  priorCongress: number;
  /** Ahead of `currentCongress` in the first weeks of a new Congress. */
  newestCongress: number;
  /** First Congress whose bills are routinely labeled with a policy area. */
  firstLabeledCongress: number;
  byPolicyArea: Map<string, BillAggregate>;
  /** The same for each detailed subject that Congress lists on bills, lower case. */
  bySubject: Map<string, BillAggregate>;
  /** How many bills of each Congress have any detailed subject. Newer bills often have none yet. */
  subjectCoverage: Map<number, { total: number; labeled: number }>;
  /** Bills since `priorCongress` that have no detailed subject yet. */
  unlabeledRecentBills: TopicBill[];
  excludedNonScheme: Map<string, number>;
}

export interface ConceptSnapshotCache {
  /** Official Senate titles of the lobbying issue codes, by code. */
  ldaIssueTitles: Map<string, string>;
  conceptsBySlug: Map<string, CrsConceptRecord>;
  conceptsByLowerName: Map<string, CrsConceptRecord>;
}

const CONCEPT_CACHE = new TtlCache<ConceptSnapshotCache>({
  ttlMs: 30 * 60 * 1000,
  maxEntries: 4,
});

const BILLS_AGG_CACHE = new TtlCache<BillsSnapshotCache>({
  ttlMs: 30 * 60 * 1000,
  maxEntries: 4,
});

/** Splits the published vocabulary rows into policy areas and lobbying issue titles. */
export function buildConceptSnapshot(rows: RawAtlasConcept[]): ConceptSnapshotCache {
  const conceptsBySlug = new Map<string, CrsConceptRecord>();
  const conceptsByLowerName = new Map<string, CrsConceptRecord>();
  const ldaIssueTitles = new Map<string, string>();
  for (const row of rows) {
    const scheme = asString(row.scheme);
    const name = asString(row.pref_label).trim();
    if (!name) continue;
    if (scheme === LDA_ISSUE_SCHEME_IRI) {
      const codes: unknown = JSON.parse(asString(row.notations_json) || '[]');
      if (Array.isArray(codes)) {
        for (const code of codes) ldaIssueTitles.set(asString(code).toUpperCase(), name);
      }
    } else if (scheme === CRS_POLICY_SCHEME_IRI) {
      const concept: CrsConceptRecord = {
        slug: toPolicyAreaSlug(name),
        name,
        resourceIri: asString(row.resource).trim(),
        definition: asString(row.definition).trim() || undefined,
      };
      conceptsBySlug.set(concept.slug, concept);
      conceptsByLowerName.set(name.toLowerCase(), concept);
    }
  }
  return { conceptsBySlug, conceptsByLowerName, ldaIssueTitles };
}

export async function loadCrsConceptSnapshot(): Promise<ConceptSnapshotCache> {
  const manifest = await getCatalogManifest(REFSPEC_POINTER_URL);
  return CONCEPT_CACHE.getOrLoad(`crs-policy-concepts::${manifest.releaseId}`, async () =>
    buildConceptSnapshot(
      await readParquetTable<RawAtlasConcept>(manifest, 'atlas-concepts', [
        'resource',
        'pref_label',
        'definition',
        'scheme',
        'notations_json',
      ])
    )
  );
}

function getOrCreateAggregate(
  map: Map<string, BillAggregate>,
  lowerName: string
): BillAggregate {
  let agg = map.get(lowerName);
  if (!agg) {
    agg = {
      totalBills: 0,
      byCongress: new Map(),
      recentBills: [],
      movedBills: [],
      laws: [],
      lawsByCongress: new Map(),
      sponsorCounts: new Map(),
      subjectCounts: new Map(),
      committeeCounts: new Map(),
      areaCounts: new Map(),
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

const BILL_COLUMNS = [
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
];

const VOTE_COLUMNS = ['vote_id', 'vote_day', 'question', 'result', 'bill_id'];

const COMMITTEE_COLUMNS = ['bill_id', 'system_code', 'name', 'chamber', 'is_subcommittee'];

const RECENT_BILLS_KEPT = 30;

/** Stages the bill records use for a bill that has not left committee. */
const EARLY_STAGES = new Set(['', 'introduced', 'committee']);

function compareNewestAction(a: TopicBill, b: TopicBill): number {
  return b.latestActionDate.localeCompare(a.latestActionDate) || b.congress - a.congress;
}

function compareNewestCongress(a: TopicBill, b: TopicBill): number {
  return b.congress - a.congress || compareNewestAction(a, b);
}

/** Keeps the newest bills whatever order the file is in, without holding them all. */
function keepNewest(bills: TopicBill[], bill: TopicBill, compare: typeof compareNewestAction): void {
  bills.push(bill);
  if (bills.length >= RECENT_BILLS_KEPT * 20) trimNewest(bills, compare);
}

function trimNewest(bills: TopicBill[], compare: typeof compareNewestAction): void {
  bills.sort(compare).splice(RECENT_BILLS_KEPT);
}

function increment<K>(counts: Map<K, number>, key: K): void {
  counts.set(key, (counts.get(key) ?? 0) + 1);
}

function readBill(
  row: Record<string, unknown>,
  congress: number,
  failedSteps: ReadonlyMap<string, string>
): TopicBill {
  const billId = asString(row.bill_id).trim();
  const { stage, date } = checkBillStage(
    {
      stage: asString(row.stage).trim(),
      latestActionText: asString(row.latest_action_text).trim(),
      latestActionDate: formatIsoDate(row.latest_action_date),
    },
    failedSteps.get(billId)
  );
  return {
    billId,
    congress,
    billType: asString(row.bill_type).trim(),
    billNumber: asString(row.bill_number).trim(),
    title: asString(row.title).trim(),
    sponsorBioguideId: asString(row.sponsor_bioguide_id).trim(),
    sponsorName: asString(row.sponsor_full_name).trim(),
    latestActionDate: date,
    stage,
  };
}

function countSponsor({ sponsorCounts }: BillAggregate, { sponsorBioguideId: id, sponsorName: name }: TopicBill): void {
  if (!id || !name) return;
  const known = sponsorCounts.get(id);
  if (known) known.count += 1;
  else sponsorCounts.set(id, { name, count: 1 });
}

function addBillToAggregate(agg: BillAggregate, bill: TopicBill): void {
  agg.totalBills += 1;
  if (bill.congress > 0) increment(agg.byCongress, bill.congress);
  if (bill.stage === 'law') {
    increment(agg.lawsByCongress, bill.congress);
    keepNewest(agg.laws, bill, compareNewestCongress);
  } else if (!EARLY_STAGES.has(bill.stage)) {
    keepNewest(agg.movedBills, bill, compareNewestCongress);
  }
  keepNewest(agg.recentBills, bill, compareNewestAction);
}

/**
 * Walks back from the newest Congress while most bills carry a policy area.
 * Older Congresses hold only a stray labeled bill or two, so they are counted
 * but never charted as if they were covered.
 */
export function findFirstLabeledCongress(
  coverage: ReadonlyMap<number, { total: number; labeled: number }>,
  startCongress: number = Math.max(0, ...coverage.keys())
): number {
  const startCounts = coverage.get(startCongress);
  const prevCounts = coverage.get(startCongress - 1);
  // A newly leading Congress can cross 5% of prior labeled bills while still below 50% labeled itself.
  const begin =
    startCounts &&
    startCounts.labeled * 2 < startCounts.total &&
    prevCounts &&
    prevCounts.labeled * 2 >= prevCounts.total
      ? startCongress - 1
      : startCongress;
  let first = begin;
  for (let c = begin; ; c -= 1) {
    const counts = coverage.get(c);
    if (!counts || counts.labeled * 2 < counts.total) return first;
    first = c;
  }
}

export type BillsAggregate = Pick<
  BillsSnapshotCache,
  | 'totalBillsScanned'
  | 'currentCongress'
  | 'priorCongress'
  | 'newestCongress'
  | 'firstLabeledCongress'
  | 'byPolicyArea'
  | 'bySubject'
  | 'subjectCoverage'
  | 'unlabeledRecentBills'
  | 'excludedNonScheme'
> & {
  /** Bills since `priorCongress`, for counting their committees. */
  aggregatesByBill: Map<string, BillAggregate[]>;
};

/** A new Congress leads once this share of the last one's bills has a policy area. Before that, a handful of bills would rank the topics. */
const ENOUGH_TO_LEAD = 0.05;

/** The newest Congress, or the one before it while the newest has few bills. */
export function findLeadingCongress(billRows: readonly Record<string, unknown>[]): { newest: number; leading: number } {
  const labeled = new Map<number, number>();
  let newest = 0;
  for (const row of billRows) {
    const congress = asNumber(row.congress);
    newest = Math.max(newest, congress);
    if (asString(row.policy_area).trim()) increment(labeled, congress);
  }
  const isEnough = (labeled.get(newest) ?? 0) >= (labeled.get(newest - 1) ?? 0) * ENOUGH_TO_LEAD;
  return { newest, leading: isEnough ? newest : newest - 1 };
}

export function aggregateBills(
  billRows: readonly Record<string, unknown>[],
  officialAreas: ReadonlyMap<string, unknown>,
  /** Days of failed votes to go on with a bill, by bill. */
  failedSteps: ReadonlyMap<string, string> = new Map()
): BillsAggregate {
  const byPolicyArea = new Map<string, BillAggregate>();
  const bySubject = new Map<string, BillAggregate>();
  const excludedNonScheme = new Map<string, number>();
  const aggregatesByBill = new Map<string, BillAggregate[]>();
  const coverage = new Map<number, { total: number; labeled: number }>();
  const subjectCoverage = new Map<number, { total: number; labeled: number }>();
  const unlabeled: TopicBill[] = [];
  let totalBillsScanned = 0;
  const { newest: newestCongress, leading: currentCongress } = findLeadingCongress(billRows);

  for (const row of billRows) {
    totalBillsScanned += 1;
    const congress = asNumber(row.congress);
    const isRecent = congress >= currentCongress - 1;
    const policyArea = asString(row.policy_area).trim();
    const subjects = new Set(extractSubjectLabels(row.subjects));
    countLabeled(coverage, congress, policyArea !== '');
    countLabeled(subjectCoverage, congress, subjects.size > 0);
    const bill = readBill(row, congress, failedSteps);
    if (subjects.size === 0 && isRecent) unlabeled.push(bill);

    const area = policyArea.toLowerCase();
    const isOfficial = officialAreas.has(area);
    if (policyArea && !isOfficial && isExcludedPolicyAreaLabel(policyArea)) {
      increment(excludedNonScheme, policyArea);
    }
    const aggregates: BillAggregate[] = [];
    if (isOfficial) {
      const agg = getOrCreateAggregate(byPolicyArea, area);
      for (const subject of subjects) increment(agg.subjectCounts, subject);
      aggregates.push(agg);
    }
    for (const subject of subjects) {
      const agg = getOrCreateAggregate(bySubject, subject.toLowerCase());
      if (isOfficial) increment(agg.areaCounts, area);
      aggregates.push(agg);
    }
    for (const agg of aggregates) addBillToAggregate(agg, bill);
    if (!isRecent || aggregates.length === 0) continue;
    for (const agg of aggregates) countSponsor(agg, bill);
    if (bill.billId) aggregatesByBill.set(bill.billId, aggregates);
  }
  for (const agg of [...byPolicyArea.values(), ...bySubject.values()]) {
    trimNewest(agg.recentBills, compareNewestAction);
    trimNewest(agg.movedBills, compareNewestCongress);
    trimNewest(agg.laws, compareNewestCongress);
  }

  return {
    totalBillsScanned,
    currentCongress,
    priorCongress: currentCongress - 1,
    newestCongress,
    firstLabeledCongress: findFirstLabeledCongress(coverage, currentCongress),
    byPolicyArea,
    bySubject,
    subjectCoverage,
    unlabeledRecentBills: unlabeled,
    excludedNonScheme,
    aggregatesByBill,
  };
}

function countLabeled(
  coverage: Map<number, { total: number; labeled: number }>,
  congress: number,
  isLabeled: boolean
): void {
  const counts = coverage.get(congress) ?? { total: 0, labeled: 0 };
  counts.total += 1;
  if (isLabeled) counts.labeled += 1;
  coverage.set(congress, counts);
}

const LEADERS_KEPT = 12;

/** A thousand subjects each list hundreds of sponsors, and a page shows a few, so the rest are dropped. */
function keepLeaders<T extends { count: number }>(counts: Map<string, T>): Map<string, T> {
  return new Map([...counts].sort(([, a], [, b]) => b.count - a.count).slice(0, LEADERS_KEPT));
}

function committeeDisplayName(name: string, chamber: string): string {
  return chamber && !name.toLowerCase().startsWith(chamber.toLowerCase())
    ? `${chamber} ${name}`
    : name;
}

/** Counts each topic's recent bills per full committee, under the committee's newest name. */
export function addCommitteeReferrals(
  bills: Pick<BillsAggregate, 'byPolicyArea' | 'bySubject' | 'aggregatesByBill'>,
  committeeRows: Iterable<Record<string, unknown>>
): void {
  const newestName = new Map<string, { congress: number; name: string }>();
  const seenReferrals = new Set<string>();
  for (const row of committeeRows) {
    if (row.is_subcommittee === true) continue;
    const billId = asString(row.bill_id).trim();
    const systemCode = asString(row.system_code).trim();
    const name = asString(row.name).trim();
    const aggregates = bills.aggregatesByBill.get(billId);
    if (!aggregates || !systemCode || !name) continue;
    const chamber = asString(row.chamber).trim();
    const congress = Number(billId.split('-')[0]) || 0;
    const known = newestName.get(systemCode);
    if (!known || congress > known.congress) {
      newestName.set(systemCode, { congress, name: committeeDisplayName(name, chamber) });
    }
    const referral = `${billId}|${systemCode}`;
    if (seenReferrals.has(referral)) continue;
    seenReferrals.add(referral);
    for (const agg of aggregates) {
      const known = agg.committeeCounts.get(systemCode);
      if (known) known.count += 1;
      else agg.committeeCounts.set(systemCode, { name, chamber, count: 1 });
    }
  }
  for (const agg of [...bills.byPolicyArea.values(), ...bills.bySubject.values()]) {
    for (const [code, entry] of agg.committeeCounts) {
      entry.name = newestName.get(code)?.name ?? entry.name;
    }
  }
}

/** Reads a table file by file, so a large table is never held twice in memory. */
async function readTableRows(
  manifest: CatalogManifestCache,
  tableName: string,
  columns: string[]
): Promise<Record<string, unknown>[]> {
  const rows: Record<string, unknown>[] = [];
  for (const { file, meta } of await openReleaseTableParts(manifest, tableName)) {
    const partRows = await parquetReadObjects({ file, metadata: meta, compressors, columns });
    for (const row of partRows) rows.push(row);
  }
  return rows;
}

export async function loadBillsAggregateSnapshot(): Promise<BillsSnapshotCache> {
  const manifest = await getLiveManifest();
  return BILLS_AGG_CACHE.getOrLoad(`bills-agg::${manifest.releaseId}`, async () => {
    const concepts = await loadCrsConceptSnapshot();
    const { aggregatesByBill, ...bills } = aggregateBills(
      await readTableRows(manifest, 'congress_bills', BILL_COLUMNS),
      concepts.conceptsByLowerName,
      findFailedSteps(await readTableRows(manifest, 'roll_call_votes', VOTE_COLUMNS))
    );
    addCommitteeReferrals(
      { ...bills, aggregatesByBill },
      await readTableRows(manifest, 'bill_committees', COMMITTEE_COLUMNS)
    );
    for (const agg of bills.bySubject.values()) {
      agg.sponsorCounts = keepLeaders(agg.sponsorCounts);
      agg.committeeCounts = keepLeaders(agg.committeeCounts);
    }
    return {
      releaseId: manifest.releaseId,
      releaseShortId: manifest.releaseShortId,
      updatedDate: manifest.updatedDate,
      ...bills,
    };
  });
}

export interface LobbyingIssueTotal {
  firmIncomeUsd: number;
  inHouseExpensesUsd: number;
  filings: number;
}

export interface LobbyingAggregateSnapshot {
  periodStart: string;
  periodEnd: string;
  byCode: Map<string, LobbyingIssueTotal>;
  /** Totals per topic with every filing counted once, however many codes it lists. */
  byTopic: Map<string, LobbyingIssueTotal>;
}

function addFiling(
  totals: Map<string, LobbyingIssueTotal>,
  key: string,
  incomeUsd: number,
  expensesUsd: number
): void {
  const total = totals.get(key) ?? { firmIncomeUsd: 0, inHouseExpensesUsd: 0, filings: 0 };
  total.firmIncomeUsd += incomeUsd;
  total.inHouseExpensesUsd += expensesUsd;
  total.filings += 1;
  totals.set(key, total);
}

/**
 * Each source row repeats the whole filing's amount for one issue code. Codes
 * are therefore never added together: a topic counts each filing once.
 */
export function aggregateLobbyingFilings(
  rows: Iterable<Record<string, unknown>>,
  codesByTopic: Readonly<Record<string, readonly string[]>>
): LobbyingAggregateSnapshot {
  const topicsByCode = new Map<string, string[]>();
  for (const [topic, codes] of Object.entries(codesByTopic)) {
    for (const code of codes) {
      topicsByCode.set(code, [...(topicsByCode.get(code) ?? []), topic]);
    }
  }
  const byCode = new Map<string, LobbyingIssueTotal>();
  const byTopic = new Map<string, LobbyingIssueTotal>();
  const countedCodes = new Set<string>();
  const countedTopics = new Set<string>();
  let periodStart = '';
  let periodEnd = '';

  for (const row of rows) {
    const code = asString(row.issue_code).trim().toUpperCase();
    const filing = asString(row.filing_uuid).trim();
    if (!code || !filing || countedCodes.has(`${filing}|${code}`)) continue;
    countedCodes.add(`${filing}|${code}`);
    const income = Math.max(0, asNumber(row.income));
    const expenses = Math.max(0, asNumber(row.expenses));
    addFiling(byCode, code, income, expenses);
    for (const topic of topicsByCode.get(code) ?? []) {
      if (countedTopics.has(`${filing}|${topic}`)) continue;
      countedTopics.add(`${filing}|${topic}`);
      addFiling(byTopic, topic, income, expenses);
    }
    const start = formatIsoDate(row.period_start);
    const end = formatIsoDate(row.period_end);
    if (start && (!periodStart || start < periodStart)) periodStart = start;
    if (end > periodEnd) periodEnd = end;
  }
  return { periodStart, periodEnd, byCode, byTopic };
}

export interface OiraReviewRow extends Record<string, unknown> {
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
  maxEntries: 2,
});

const OIRA_FULL_CACHE = new TtlCache<OiraReviewRow[]>({
  ttlMs: 30 * 60 * 1000,
  maxEntries: 2,
});

/** Every White House rule review, newest first. Rejects when the table cannot be read. */
export async function loadFullOiraReviews(
  manifest: CatalogManifestCache
): Promise<OiraReviewRow[]> {
  return OIRA_FULL_CACHE.getOrLoad(manifest.releaseId, async () => {
    const { rows } = await readFullTableColumns<OiraReviewRow>(manifest, 'oira_reviews', [
      'rin',
      'agency_code',
      'agency_name',
      'title',
      'stage',
      'review_status',
      'received_date',
    ]);
    return [...rows].sort((a, b) =>
      formatIsoDate(b.received_date).localeCompare(formatIsoDate(a.received_date))
    );
  });
}

/** Rejects when the table cannot be read, so a failure is never shown as "no lobbying". */
export async function loadFullLobbyingIssueAggregates(
  manifest: CatalogManifestCache
): Promise<LobbyingAggregateSnapshot> {
  return LOBBYING_AGG_CACHE.getOrLoad(manifest.releaseId, async () => {
    const rows = await readTableRows(manifest, 'lobbying_issue_financial_observations', [
      'issue_code',
      'income',
      'expenses',
      'filing_uuid',
      'period_start',
      'period_end',
    ]);
    const codesByTopic = Object.fromEntries(
      Object.entries(CRS_POLICY_CROSSWALK).map(([slug, entry]) => [slug, entry.ldaCodes])
    );
    return aggregateLobbyingFilings(rows, codesByTopic);
  });
}
