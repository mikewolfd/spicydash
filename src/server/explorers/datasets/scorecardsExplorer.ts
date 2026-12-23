import {
  asOptionalNumber,
  asString as s,
  formatCongressFilter,
  sanitizeExternalUrl,
} from '../../../utils/civicPrimitives.ts';
import { normalizeDisplayName } from '../../../utils/displayNormalization.ts';
import { readRowsByRowGroupKey } from '../../core/parquetSlice.ts';
import {
  topFilterOptions,
  type ExplorerDataset,
  type ExplorerLoaderContext,
  type ExplorerRow,
} from '../explorerCore.ts';
import { readWholeTable } from './explorerDatasetHelpers.ts';
import { NOT_REPORTED } from '../../reportedText.ts';

type RawRow = Record<string, unknown>;

const SCORECARDS_TABLE = 'scorecard_member_ratings';

/** Scorecards from this Congress and the one before it are listed. */
const CONGRESSES_LISTED = 2;
const FIRST_CONGRESS_YEAR = 1789;

/** The numbers in "119" and "118th Congress". Null when the text holds none. */
function leadingNumber(raw: unknown): number | null {
  const digits = s(raw).match(/^\d+/);
  return digits ? Number(digits[0]) : null;
}

function congressOfYear(year: number): number {
  return Math.floor((year - FIRST_CONGRESS_YEAR) / 2) + 1;
}

/** The Congress a scorecard covers, from its stated Congress or year. Null when it states neither. */
function scorecardCongress(scorecard: RawRow): number | null {
  const year = leadingNumber(scorecard.year_text);
  return leadingNumber(scorecard.congress_text) ?? (year === null ? null : congressOfYear(year));
}

/** Scorecards for the latest Congress in the source and the one before it. */
export function recentScorecards(scorecards: RawRow[]): { scorecards: RawRow[]; congresses: number[] } {
  const dated = scorecards
    .map((scorecard) => ({ scorecard, congress: scorecardCongress(scorecard) }))
    .filter((entry): entry is { scorecard: RawRow; congress: number } => entry.congress !== null);
  if (dated.length === 0) return { scorecards: [], congresses: [] };
  const latest = dated.reduce((max, entry) => Math.max(max, entry.congress), 0);
  const recent = dated.filter((entry) => entry.congress > latest - CONGRESSES_LISTED);
  return {
    scorecards: recent.map((entry) => entry.scorecard),
    congresses: Array.from(new Set(recent.map((entry) => entry.congress))).sort((a, b) => a - b),
  };
}

function metricKey(scorecardId: unknown, metricId: unknown): string {
  return `${s(scorecardId)}::${s(metricId)}`;
}

function isLifetimeMetric(metric: RawRow): boolean {
  return /lifetime|career/i.test(`${s(metric.name)} ${s(metric.period_text)} ${s(metric.metric_id)}`);
}

/** IDs such as "score", "annual:rating" and "house:score". */
const PLAIN_SCORE_ID = /^(?:(?:house|senate|annual|overall):)*(?:score|rating)$/i;

/** True when a scorecard has at most one candidate measure for each chamber. */
function hasOneMetricPerChamber(metrics: RawRow[]): boolean {
  const chambers = metrics.map((m) => s(m.chamber_text).toLowerCase());
  return chambers.length > 0 && new Set(chambers).size === chambers.length;
}

/**
 * Picks the measure that is a scorecard's headline score. The source marks it on most
 * scorecards. Where it does not, a measure is used only if it is the one possible choice in
 * its chamber: among all measures, those simply called "score" or "rating", those for the
 * scorecard's own Congress, or those that are not lifetime scores. Otherwise the scorecard
 * gets none, because a vote count or an "oppose" share shown as the score would be a false
 * claim about a lawmaker.
 */
function headlineMetrics(scorecard: RawRow, metrics: RawRow[]): RawRow[] {
  const marked = metrics.filter((m) => m.is_primary === true);
  if (marked.length > 0) return marked;
  const congress = leadingNumber(scorecard.congress_text);
  const choices = [
    metrics,
    metrics.filter((m) => PLAIN_SCORE_ID.test(s(m.metric_id))),
    metrics.filter((m) => congress !== null && leadingNumber(m.period_text) === congress),
    metrics.filter((m) => !isLifetimeMetric(m)),
  ];
  return choices.find(hasOneMetricPerChamber) ?? [];
}

interface HeadlineMetric {
  /** Position in the scorecard's list, so a member with two headline measures shows the first. */
  order: number;
  label: string;
  isPercent: boolean;
}

/** "vote_index" -> "Vote index"; names that are only a symbol, such as "%", become "Score". */
function metricLabel(rawName: unknown): string {
  const words = s(rawName).replace(/_/g, ' ');
  if (!/[a-z]{2}/i.test(words)) return 'Score';
  const readable = words
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/\b[A-Z]{4,}\b/g, (word) => word.toLowerCase());
  return readable.charAt(0).toUpperCase() + readable.slice(1);
}

export function selectHeadlineMetrics(scorecards: RawRow[], metrics: RawRow[]): Map<string, HeadlineMetric> {
  const byScorecard = new Map<string, RawRow[]>();
  for (const m of metrics) {
    const id = s(m.scorecard_id);
    byScorecard.set(id, [...(byScorecard.get(id) ?? []), m]);
  }
  const selected = new Map<string, HeadlineMetric>();
  for (const scorecard of scorecards) {
    const id = s(scorecard.scorecard_id);
    headlineMetrics(scorecard, byScorecard.get(id) ?? []).forEach((metric, order) => {
      selected.set(metricKey(id, metric.metric_id), {
        order,
        label: metricLabel(metric.name),
        isPercent: /^(?:%|percent|percentage)$/i.test(s(metric.value_unit_text)),
      });
    });
  }
  return selected;
}

const NOT_RATED = 'Not rated';

/** Writes a score the way the publisher did, adding "%" only when the source says it is a percentage. */
function scorecardScoreText(rating: RawRow, metric: HeadlineMetric): string {
  const text = s(rating.value_text);
  if (/^(?:n\.?\/?a\.?|-+)$/i.test(text)) return NOT_RATED;
  const value = asOptionalNumber(rating.value_number);
  if (value === null) return text || NOT_REPORTED;
  if (text && !/^-?\d+\.\d{2,}$/.test(text) && !/^-?\d+(?:\.\d+)?$/.test(text)) return text;
  const rounded = (Math.round(value * 10) / 10).toLocaleString('en-US');
  return metric.isPercent ? `${rounded}%` : rounded;
}

interface MemberIdentity {
  name: string;
  meta: string;
}

function indexMembers(memberRows: RawRow[]): Map<string, MemberIdentity> {
  const byBioguide = new Map<string, MemberIdentity>();
  for (const m of memberRows) {
    const bioguide = s(m.bioguide_id);
    if (!bioguide) continue;
    byBioguide.set(bioguide, {
      name: normalizeDisplayName(s(m.name_official_full) || `${s(m.name_first)} ${s(m.name_last)}`.trim()),
      meta: [s(m.current_term_party).charAt(0), s(m.current_term_state)].filter(Boolean).join('-'),
    });
  }
  return byBioguide;
}

interface ScorecardIdentity {
  label: string;
  publisher: string;
  period: string;
  url: string;
}

function describeScorecard(scorecard: RawRow): ScorecardIdentity {
  const publisher = normalizeDisplayName(s(scorecard.publisher_name_text)) || NOT_REPORTED;
  const congress = leadingNumber(scorecard.congress_text);
  const period = s(scorecard.year_text) || (congress === null ? '' : formatCongressFilter(congress));
  return {
    label: normalizeDisplayName(s(scorecard.title)) || 'Scorecard',
    publisher,
    period: period || NOT_REPORTED,
    url: sanitizeExternalUrl(s(scorecard.source_url)) ?? '',
  };
}

type MemberResolver = (rating: RawRow) => string;

/** Finds a rated lawmaker's official ID from the source's own match, or '' when it has none. */
function createMemberResolver(linkRows: RawRow[], members: ReadonlyMap<string, MemberIdentity>): MemberResolver {
  const bioguideByKey = new Map(
    linkRows.map((l) => [`${s(l.scorecard_id)}::${s(l.publisher_member_key)}`, s(l.bioguide_id)])
  );
  return (rating) => {
    const memberKey = s(rating.publisher_member_key);
    const bioguide = bioguideByKey.get(`${s(rating.scorecard_id)}::${memberKey}`) || memberKey;
    return members.has(bioguide) ? bioguide : '';
  };
}

/**
 * Measures where -1 is the only negative value. Publishers' tools store "no score" that way;
 * scales that really go below zero have other negative values too.
 */
function measuresWithNoScoreMark(ratingRows: RawRow[]): Set<string> {
  const negatives = new Map<string, Set<number>>();
  for (const rating of ratingRows) {
    const value = asOptionalNumber(rating.value_number);
    if (value === null || value >= 0) continue;
    const key = metricKey(rating.scorecard_id, rating.metric_id);
    negatives.set(key, (negatives.get(key) ?? new Set()).add(value));
  }
  return new Set(Array.from(negatives).filter(([, values]) => values.size === 1 && values.has(-1)).map(([key]) => key));
}

/** Lists the measures that ratings use, for a scorecard whose measures are not described. */
function measuresInUse(ratingRows: RawRow[]): RawRow[] {
  const byKey = new Map<string, RawRow>();
  for (const { scorecard_id, metric_id } of ratingRows) {
    byKey.set(metricKey(scorecard_id, metric_id), { scorecard_id, metric_id, name: metric_id });
  }
  return Array.from(byKey.values());
}

/** One row per lawmaker and scorecard, showing that scorecard's headline measure by name. */
export function transformScorecardExplorerRows(
  ratingRows: RawRow[],
  linkRows: RawRow[],
  scorecardRows: RawRow[],
  memberRows: RawRow[],
  metricRows: RawRow[] = measuresInUse(ratingRows)
): ExplorerRow[] {
  const members = indexMembers(memberRows);
  const headline = selectHeadlineMetrics(scorecardRows, metricRows);
  const scorecards = new Map(scorecardRows.map((sc) => [s(sc.scorecard_id), describeScorecard(sc)]));
  const resolveMember = createMemberResolver(linkRows, members);
  const marksNoScore = measuresWithNoScoreMark(ratingRows);

  const best = new Map<string, { rating: RawRow; metric: HeadlineMetric; bioguide: string }>();
  for (const rating of ratingRows) {
    const metric = headline.get(metricKey(rating.scorecard_id, rating.metric_id));
    if (!metric) continue;
    const bioguide = resolveMember(rating);
    if (!bioguide) continue;
    const pair = `${s(rating.scorecard_id)}::${bioguide}`;
    const known = best.get(pair);
    if (!known || metric.order < known.metric.order) best.set(pair, { rating, metric, bioguide });
  }

  const shown = new Set<string>();
  const rows: ExplorerRow[] = [];
  for (const { rating, metric, bioguide } of best.values()) {
    const scorecardId = s(rating.scorecard_id);
    const scorecard = scorecards.get(scorecardId);
    const member = members.get(bioguide);
    if (!scorecard || !member) continue;
    const reported = asOptionalNumber(rating.value_number);
    const isNoScoreMark = reported === -1 && marksNoScore.has(metricKey(rating.scorecard_id, rating.metric_id));
    const value = isNoScoreMark ? null : reported;
    const score = isNoScoreMark ? NOT_RATED : scorecardScoreText(rating, metric);
    // Some editions are captured twice from the same publisher; the same score shows once.
    const contents = [scorecard.publisher, scorecard.label, scorecard.period, bioguide, metric.label, score].join('|');
    if (shown.has(contents)) continue;
    shown.add(contents);
    const url = sanitizeExternalUrl(s(rating.source_url)) ?? scorecard.url;
    rows.push({
      id: `sc-rat-${scorecardId}-${bioguide}`,
      _filterVal: scorecard.publisher,
      cells: {
        member: member.meta ? `${member.name} (${member.meta})` : member.name,
        publisher: scorecard.publisher,
        scorecard: scorecard.label,
        period: scorecard.period,
        score,
        measure: metric.label,
      },
      cellDestinations: {
        member: { kind: 'archetype', archetype: 'member-of-congress', key: bioguide },
      },
      ...(url ? { cellHrefs: { scorecard: { url, label: 'Open the published scorecard', external: true } } } : {}),
      ...(value === null ? {} : { sortValues: { score: value } }),
    });
  }
  const hasNoScore = (row: ExplorerRow) => Number([NOT_REPORTED, NOT_RATED].includes(row.cells.score));
  return rows.sort(
    (a, b) =>
      hasNoScore(a) - hasNoScore(b) ||
      b.cells.period.localeCompare(a.cells.period, 'en-US', { numeric: true }) ||
      a.cells.member.localeCompare(b.cells.member) ||
      a.cells.publisher.localeCompare(b.cells.publisher)
  );
}

/** How many of the scored lawmakers cannot be shown because the source has no official ID for them. */
function countUnmatched(ratingRows: RawRow[], linkRows: RawRow[], memberRows: RawRow[], headline: Map<string, HeadlineMetric>) {
  const resolveMember = createMemberResolver(linkRows, indexMembers(memberRows));
  const scored = new Set<string>();
  const unmatched = new Set<string>();
  for (const rating of ratingRows) {
    if (!headline.has(metricKey(rating.scorecard_id, rating.metric_id))) continue;
    const pair = `${s(rating.scorecard_id)}::${s(rating.publisher_member_key)}`;
    scored.add(pair);
    if (!resolveMember(rating)) unmatched.add(pair);
  }
  return { scored: scored.size, unmatched: unmatched.size };
}

async function readScorecardRows(ctx: ExplorerLoaderContext, table: string, ids: string[], columns: string[]) {
  const { rows } = await readRowsByRowGroupKey<RawRow>(ctx.manifest, table, 'scorecard_id', ids, columns);
  return rows;
}

export async function loadScorecardsExplorer(
  ctx: ExplorerLoaderContext
): Promise<ExplorerDataset> {
  const [allScorecards, metricRows, memberRows] = await Promise.all([
    readWholeTable(ctx, 'scorecards', [
      'scorecard_id',
      'publisher_name_text',
      'title',
      'congress_text',
      'year_text',
      'source_url',
    ]),
    readWholeTable(ctx, 'scorecard_metrics', [
      'scorecard_id',
      'metric_id',
      'name',
      'value_unit_text',
      'chamber_text',
      'period_text',
      'is_primary',
    ]),
    readWholeTable(ctx, 'members', [
      'bioguide_id',
      'name_official_full',
      'name_first',
      'name_last',
      'current_term_party',
      'current_term_state',
    ]),
  ]);
  const { scorecards, congresses } = recentScorecards(allScorecards);
  const headline = selectHeadlineMetrics(scorecards, metricRows);
  const listed = scorecards.filter((sc) =>
    metricRows.some((m) => s(m.scorecard_id) === s(sc.scorecard_id) && headline.has(metricKey(m.scorecard_id, m.metric_id)))
  );
  const ids = listed.map((sc) => s(sc.scorecard_id));
  const [ratingRows, linkRows] = await Promise.all([
    readScorecardRows(ctx, SCORECARDS_TABLE, ids, [
      'scorecard_id',
      'metric_id',
      'publisher_member_key',
      'value_text',
      'value_number',
      'source_url',
    ]),
    readScorecardRows(ctx, 'scorecard_member_links', ids, ['scorecard_id', 'publisher_member_key', 'bioguide_id']),
  ]);
  const rows = transformScorecardExplorerRows(ratingRows, linkRows, listed, memberRows, metricRows);
  const { scored, unmatched } = countUnmatched(ratingRows, linkRows, memberRows, headline);
  const publishers = new Set(rows.map((r) => r.cells.publisher)).size;
  const coverage = congresses.map((congress) => formatCongressFilter(congress)).join(' and ');
  return {
    title: 'Explore lawmaker advocacy scorecard ratings',
    subtitle: `How ${publishers.toLocaleString('en-US')} advocacy groups scored each lawmaker. Every group sets its own scale, so compare scores only within one scorecard.`,
    searchPlaceholder: 'Search lawmaker name, state, or advocacy group…',
    sourceTable: SCORECARDS_TABLE,
    activeTab: 'default',
    filterLabel: 'Publisher',
    filterOptions: topFilterOptions(rows.map((r) => r._filterVal || ''), publishers),
    sourceTotalRows: rows.length,
    scannedRows: rows.length,
    scopeNote: `Covers ${publishers.toLocaleString('en-US')} of the ${(ctx.tableCount('scorecard_publishers') ?? publishers).toLocaleString('en-US')} groups in the data: those with a scorecard for the ${coverage} that gives a year and one clear overall score. ${unmatched.toLocaleString('en-US')} of their ${scored.toLocaleString('en-US')} scores are left out because the source could not match the lawmaker to an official ID.`,
    columns: [
      { key: 'member', label: 'Lawmaker' },
      { key: 'publisher', label: 'Scored by' },
      { key: 'scorecard', label: 'Scorecard' },
      { key: 'period', label: 'Period', mono: true },
      { key: 'score', label: 'Score', align: 'right', mono: true },
      { key: 'measure', label: 'What the score is' },
    ],
    rows,
  };
}
