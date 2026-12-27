import {
  asOptionalNumber as optNum,
  asString as s,
  formatOrdinal,
} from '../../../utils/civicPrimitives.ts';
import type { CoverageState } from '../../../types/coverage.ts';
import { loadSiteFile, shardOf } from '../../../utils/siteData.ts';
import { logDegradedRead } from '../../logger.ts';
import { createNoScoreTest } from '../../scorecardScores.ts';
import { groupRows, type RawDossierRow } from '../dossierHelpers.ts';
import { readRequiredDossierTable } from '../fullTableReads.ts';

type ScoreScale = 'percent' | 'grade' | 'points' | 'tier' | 'count' | 'unknown';

export interface MemberScorecardRating {
  scorecardId: string;
  scorecardTitle: string;
  publisher: string;
  /** Year or Congress the scorecard covers, for display. */
  year: string;
  /** Last calendar year covered, for sorting; null when the source gives none. */
  sortYear: number | null;
  score: string;
  scale: ScoreScale;
  metricId: string;
  /** The publisher's column heading for the score, when it gives one. */
  metricName: string;
  /** The publisher's own flag for its main score. */
  isPrimary: boolean;
  /** True when the publisher marks some metric of this scorecard as its main score. */
  scorecardHasPrimary: boolean;
  /** True when the metric names the same Congress or year as the scorecard. */
  matchesPeriod: boolean;
  hasValue: boolean;
  /** The highest possible score, only where the group states one for a score that is not a percent. */
  maximum: string;
  url: string;
}

const SCALE_LABELS: Record<ScoreScale, string> = {
  percent: 'Percent',
  grade: 'Letter grade',
  points: 'Points',
  tier: 'Named tier',
  count: 'Number of votes',
  unknown: 'Not stated',
};

/** The scale in words. A maximum that the group states ("a scale of 100") says more than the unit. */
export function describeScoreScale({ scale, maximum }: Pick<MemberScorecardRating, 'scale' | 'maximum'>): string {
  return maximum ? `Out of ${maximum}` : SCALE_LABELS[scale];
}

/** Reads the scale from the publisher's unit field; the metric ID is used only without one. */
function resolveScoreScale(metric: RawDossierRow | undefined, metricId: string): ScoreScale {
  const unit = s(metric?.value_unit_text).toLowerCase();
  if (unit === '%' || unit === 'percent' || unit === 'percentage') return 'percent';
  if (unit === 'grade') return 'grade';
  if (unit === 'points') return 'points';
  if (unit === 'tier') return 'tier';
  if (unit === 'votes' || unit === 'count') return 'count';
  if (metric) return 'unknown';
  return /(?:^|[_:-])(?:pct|percent|percentage)(?:[_:-]|$)/.test(metricId) &&
    !/(?:vote|count|index|total)/.test(metricId)
    ? 'percent'
    : 'unknown';
}

const UNRATED = { text: 'Not rated', hasValue: false };

function formatScore(row: RawDossierRow, scale: ScoreScale): { text: string; hasValue: boolean } {
  const rawText = s(row.value_text);
  const num = optNum(row.value_number);
  if (num !== null && (!rawText || optNum(rawText) !== null)) {
    const rounded = (Math.round(num * 10) / 10).toLocaleString('en-US');
    return { text: scale === 'percent' ? `${rounded}%` : rounded, hasValue: true };
  }
  if (rawText) return { text: rawText, hasValue: true };
  return UNRATED;
}

interface ScorecardPeriod {
  label: string;
  sortYear: number | null;
}

function describeScorecardPeriod(meta: RawDossierRow | undefined): ScorecardPeriod {
  const yearText = s(meta?.year_text);
  const years = yearText.match(/\d{4}/g);
  if (yearText) {
    return { label: yearText, sortYear: years ? Math.max(...years.map(Number)) : null };
  }
  const congress = s(meta?.congress_text).match(/^\d+/)?.[0];
  if (congress) {
    return {
      label: `${formatOrdinal(congress)} Congress`,
      sortYear: 1788 + Number(congress) * 2,
    };
  }
  return { label: 'Not reported', sortYear: null };
}

/** Some publishers' scores were read from a data feed, which opens as code instead of a page. */
function isDataAddress(url: string): boolean {
  return /\/wp-json\/|\/api\/|\/\/api\.|\.(?:json|csv|xml)(?:[?#]|$)|[?&]format=json/i.test(url);
}

function metricNamesPeriod(metricText: string, meta: RawDossierRow | undefined): boolean {
  const congress = s(meta?.congress_text).match(/^\d+/)?.[0];
  const year = s(meta?.year_text).match(/\d{4}/)?.[0];
  return [congress, year].some((token) => Boolean(token) && metricText.includes(token as string));
}

/**
 * Joins a member to every published score through the scorecard's own member key.
 * Each result keeps its metric, so a caller can choose the headline score.
 */
export function joinMemberScorecardRatings(
  bioguideId: string,
  linkRows: RawDossierRow[],
  metaRows: RawDossierRow[],
  ratingRows: RawDossierRow[],
  metricRows: RawDossierRow[] = [],
  saysNoScore = createNoScoreTest(ratingRows)
): MemberScorecardRating[] {
  const memberKeys = new Set(
    linkRows
      .filter((lk) => s(lk.bioguide_id).toLowerCase() === bioguideId.toLowerCase())
      .map((lk) => `${s(lk.scorecard_id)}::${s(lk.publisher_member_key)}`)
  );
  const metaById = new Map(metaRows.map((m) => [s(m.scorecard_id), m]));
  const metricByKey = new Map(
    metricRows.map((m) => [`${s(m.scorecard_id)}::${s(m.metric_id)}`, m])
  );
  const scorecardsWithPrimary = new Set(
    metricRows.filter((m) => m.is_primary === true).map((m) => s(m.scorecard_id))
  );
  const seen = new Set<string>();
  const out: MemberScorecardRating[] = [];
  for (const row of ratingRows) {
    const scorecardId = s(row.scorecard_id);
    const metricId = s(row.metric_id);
    const lowerMetric = metricId.toLowerCase();
    if (lowerMetric.includes('possible') || lowerMetric.includes('max_score')) continue;
    if (!memberKeys.has(`${scorecardId}::${s(row.publisher_member_key)}`)) continue;
    const dedupeKey = `${scorecardId}::${lowerMetric}`;
    if (seen.has(dedupeKey)) continue;
    seen.add(dedupeKey);
    const meta = metaById.get(scorecardId);
    const metric = metricByKey.get(`${scorecardId}::${metricId}`);
    const unitScale = resolveScoreScale(metric, lowerMetric);
    const { text, hasValue } = saysNoScore(row) ? UNRATED : formatScore(row, unitScale);
    // Some publishers give a letter grade without naming the unit; the value shows it.
    const scale = unitScale === 'unknown' && /^[A-F][+-]?$/i.test(text) ? 'grade' : unitScale;
    const maximum = s(metric?.scale_text).match(/(?:scale of|out of)\s+(\d+)/i)?.[1] ?? '';
    const period = describeScorecardPeriod(meta);
    out.push({
      scorecardId,
      scorecardTitle: s(meta?.title) || s(meta?.publisher_name_text) || 'Policy scorecard',
      publisher: s(meta?.publisher_name_text),
      year: period.label,
      sortYear: period.sortYear,
      score: text,
      scale,
      metricId,
      metricName: s(metric?.name),
      isPrimary: metric?.is_primary === true,
      scorecardHasPrimary: scorecardsWithPrimary.has(scorecardId),
      matchesPeriod: metricNamesPeriod(`${metricId} ${s(metric?.name)}`, meta),
      hasValue,
      maximum: scale === 'unknown' || scale === 'points' ? maximum : '',
      url: [s(row.source_url), s(meta?.source_url)].find((url) => url && !isDataAddress(url)) ?? '',
    });
  }
  return out.sort((a, b) => (b.sortYear ?? 0) - (a.sortYear ?? 0));
}

const BOOKKEEPING_METRIC_RE =
  /(?:votes?|total|points|weightsum|presence|right|wrong|cumulative|eligible|cast|oppose|printed-column:[+-]|prior|past|categor|issue)/;
const CAREER_METRIC_RE = /(?:lifetime|career|current_office|2011-to-current)/;
const HEADLINE_WORD_RE = /(?:score|rating|grade|overall|annual|session|current|percent|agreement|alignment)/;

function decodeMetricId(raw: string): string {
  try {
    return decodeURIComponent(raw).toLowerCase();
  } catch {
    // Expected: a stray percent sign is part of the publisher's ID, not an encoding.
    return raw.toLowerCase();
  }
}

/**
 * Lower is a better headline; null means the metric must never stand for the scorecard
 * (vote tallies, category scores, or a career score where this edition has its own).
 */
function headlineRank(r: MemberScorecardRating): number | null {
  if (!r.hasValue) return null;
  if (r.isPrimary) return r.matchesPeriod ? 0 : 1;
  const metricId = decodeMetricId(r.metricId);
  const isCareer = CAREER_METRIC_RE.test(metricId);
  if (r.scale === 'count' || BOOKKEEPING_METRIC_RE.test(metricId)) return null;
  if (isCareer && r.scorecardHasPrimary) return null;
  const hasHeadlineWord = HEADLINE_WORD_RE.test(`${metricId} ${r.metricName.toLowerCase()}`);
  return (
    10 +
    (r.matchesPeriod ? 0 : 4) +
    (isCareer ? 20 : 0) +
    (hasHeadlineWord ? 0 : 8) +
    (r.scale === 'percent' ? 0 : 2)
  );
}

/**
 * Keeps one score per scorecard: the publisher's main score, or the closest thing to it.
 * A scorecard that gave the member no usable score is left out, also when only its main score is
 * missing: one of its other figures would then pass for the main score.
 */
export function pickHeadlineRatings(ratings: MemberScorecardRating[]): MemberScorecardRating[] {
  const best = new Map<string, { rank: number; rating: MemberScorecardRating }>();
  const main = ratings.filter((r) => r.isPrimary);
  const rated = new Set(main.filter((r) => r.hasValue).map((r) => r.scorecardId));
  const unrated = new Set(main.map((r) => r.scorecardId).filter((id) => !rated.has(id)));
  for (const rating of ratings) {
    if (unrated.has(rating.scorecardId)) continue;
    const rank = headlineRank(rating);
    if (rank === null) continue;
    const current = best.get(rating.scorecardId);
    if (!current || rank < current.rank) best.set(rating.scorecardId, { rank, rating });
  }
  // Newest first. In one year, a bare number without a stated scale says least, so it comes last.
  const isUnclear = (r: MemberScorecardRating) => Number(r.scale === 'unknown' && !r.maximum);
  return Array.from(best.values(), (entry) => entry.rating).sort(
    (a, b) => (b.sortYear ?? 0) - (a.sortYear ?? 0) || isUnclear(a) - isUnclear(b)
  );
}

export const MEMBER_SCORECARD_FILES = 1024;

/** Main scores by Bioguide ID. */
export type MemberScorecardFile = Record<string, MemberScorecardRating[]>;

export interface MemberScorecards {
  ratings: MemberScorecardRating[];
  coverage?: CoverageState;
}

/** Every member's main scores, for the build to publish. The scores are filed by each group's own member keys. */
export async function buildAllMemberScorecards(): Promise<Map<string, MemberScorecardRating[]>> {
  const read = async (table: string, columns: string[]) =>
    (await readRequiredDossierTable('The scorecards', table, columns)).rows;
  const [links, scorecards, metrics, ratings] = await Promise.all([
    read('scorecard_member_links', ['scorecard_id', 'publisher_member_key', 'bioguide_id']),
    read('scorecards', ['scorecard_id', 'publisher_name_text', 'title', 'congress_text', 'year_text', 'source_url']),
    read('scorecard_metrics', ['scorecard_id', 'metric_id', 'name', 'value_unit_text', 'scale_text', 'is_primary']),
    read('scorecard_member_ratings', [
      'scorecard_id', 'metric_id', 'publisher_member_key', 'value_text', 'value_number', 'source_url',
    ]),
  ]);
  const byScorecard = (row: RawDossierRow) => [s(row.scorecard_id)];
  const byMemberKey = (row: RawDossierRow) => [s(row.publisher_member_key).toLowerCase()];
  const metaRows = groupRows(scorecards, byScorecard);
  const metricRows = groupRows(metrics, byScorecard);
  const ratingRows = groupRows(ratings, byMemberKey);
  const saysNoScore = createNoScoreTest(ratings);
  const built = new Map<string, MemberScorecardRating[]>();
  for (const [bioguideId, own] of groupRows(links, (row) => [s(row.bioguide_id)].filter(Boolean))) {
    const scorecardIds = [...new Set(own.flatMap(byScorecard))];
    const rowsOf = (groups: Map<string, RawDossierRow[]>, keys: string[]) => keys.flatMap((key) => groups.get(key) ?? []);
    const headline = pickHeadlineRatings(
      joinMemberScorecardRatings(
        bioguideId,
        own,
        rowsOf(metaRows, scorecardIds),
        rowsOf(ratingRows, [...new Set(own.flatMap(byMemberKey))]),
        rowsOf(metricRows, scorecardIds),
        saysNoScore
      )
    );
    if (headline.length > 0) built.set(bioguideId, headline);
  }
  return built;
}

export async function readMemberScorecards(bioguideId: string): Promise<MemberScorecards> {
  try {
    const file = `member-scorecards/${shardOf(bioguideId, MEMBER_SCORECARD_FILES)}`;
    return { ratings: (await loadSiteFile<MemberScorecardFile>(file))[bioguideId] ?? [] };
  } catch (err) {
    logDegradedRead('memberScorecards', 'scorecard_member_ratings', err);
    return { ratings: [], coverage: { state: 'failed', reason: 'The scorecards could not be read right now.' } };
  }
}
