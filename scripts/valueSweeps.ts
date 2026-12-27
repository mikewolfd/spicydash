/**
 * Whole tables compared with the source: each value that the site publishes, not one sample.
 * The expected values are worked out here from the raw rows, without the code that builds the pages.
 */
import { listCountries } from '../src/data/countries.ts';
import type { MemberScorecardFile, MemberScorecardRating } from '../src/server/dossiers/archetypes/memberScorecards.ts';
import type { LookupFile, PublishedLookup } from '../src/server/core/lookupFiles.ts';
import type { InsightDashboard, LiveArchetypeDossier } from '../src/types/entities.ts';
import type { EntityRelationshipsPageResponse } from '../src/types/graph.ts';
import { loadSiteFile } from '../src/utils/siteData.ts';
import { parsePrintedNumber, printsValue } from './dataTruth.ts';
import { listJudgesInService } from './dataTruthRepairs.ts';
import type { SourceRow } from './sourceTables.ts';
import { forEachOf, type Sweep, type SweepResult } from './sweep.ts';
import { asText, day, distinct } from './truthCase.ts';

const shardNames = (folder: string, files: number): string[] =>
  Array.from({ length: files }, (_, n) => `${folder}/${n.toString(16).padStart(4, '0')}`);

const printsNumber = (text: string, truth: number): boolean => {
  const printed = parsePrintedNumber(text);
  return printed !== null && printsValue(printed, truth);
};

/** The IRS writes the year in digits 1 to 4 and the day of the year in digits 6 to 8. A correction outranks what it corrects. */
const filingRank = (r: SourceRow): string =>
  `${/^(?:x|1|true)$/i.test(asText(r.amended_raw)) ? 1 : 0}${asText(r.filing_id).replace(/^(\d{4})\d/, '$1')}`;

const MONEY_COLUMNS = ['revenue_usd', 'expenses_usd', 'grants_paid_usd'];

const nonprofitYears: Sweep = {
  covers: 'nonprofit',
  what: 'money by year on every page',
  atLeast: 100_000,
  run: async (_ask, source) => {
    const lookup = (await loadSiteFile<PublishedLookup[]>('lookups')).find((l) => l.table === 'irs990_filings' && l.keyColumn === 'ein');
    if (!lookup) throw new Error('The site publishes no nonprofits');
    const at = lookup.columns.indexOf('years');
    const shown = new Map<string, unknown[][]>();
    await forEachOf(shardNames('lookups/irs990_filings-by-ein', lookup.files), async (name) => {
      for (const [ein, [values]] of Object.entries(await loadSiteFile<LookupFile>(name))) shown.set(ein, values[at] as unknown[][]);
    });
    const best = new Map<string, { rank: string; money: number[] }>();
    await source.select('irs990_filings', ['ein', 'filing_id', 'amended_raw', 'tax_period_end', ...MONEY_COLUMNS], (r) => {
      const [ein, end] = [asText(r.ein), day(r.tax_period_end)];
      if (!shown.has(ein) || !end) return false;
      const [key, rank] = [`${ein} ${end}`, filingRank(r)];
      if (rank > (best.get(key)?.rank ?? '')) best.set(key, { rank, money: MONEY_COLUMNS.map((column) => Number(r[column] ?? 0)) });
      return false;
    });
    const problems: string[] = [];
    const seen = new Set<string>();
    for (const [ein, years] of shown) {
      for (const [end, ...money] of years) {
        const key = `${ein} ${asText(end)}`;
        seen.add(key);
        const truth = best.get(key)?.money;
        const values = money.slice(0, MONEY_COLUMNS.length);
        if (values.join() !== truth?.join()) problems.push(`${key} shows ${values.join(', ')}; the newest return says ${truth?.join(', ') ?? 'nothing'}`);
      }
    }
    for (const key of best.keys()) if (!seen.has(key)) problems.push(`${key} is not shown`);
    return { checked: best.size, problems };
  },
};

const AID_COLUMNS = { paid: 'Disbursements', promised: 'Obligations' } as const;

const countryAid: Sweep = {
  covers: 'country',
  what: 'aid paid and promised in every period of every country',
  atLeast: 10_000,
  run: async (ask, source) => {
    const snapshots = await source.rows('foreign_assistance_snapshots', ['snapshot_id', 'observed_at']);
    const newest = snapshots.reduce((a, b) => (day(b.observed_at) > day(a.observed_at) ? b : a)).snapshot_id;
    const sums = new Map<string, Map<string, number>>();
    await source.select('foreign_assistance_observations', ['snapshot_id', 'recipient_code', 'recipient_scope', 'fiscal_period', 'measure', 'dollar_basis', 'amount'], (r) => {
      if (r.snapshot_id !== newest || r.recipient_scope !== 'country_or_area' || r.dollar_basis === 'constant') return false;
      const own = sums.get(asText(r.recipient_code).toLowerCase()) ?? new Map<string, number>();
      sums.set(asText(r.recipient_code).toLowerCase(), own);
      const key = `${asText(r.fiscal_period)} ${asText(r.measure)}`;
      own.set(key, (own.get(key) ?? 0) + Number(r.amount));
      return false;
    });
    const result: SweepResult = { checked: 0, problems: [] };
    await forEachOf(listCountries().filter(({ key }) => sums.has(key)), async ({ key, name }) => {
      const page = (await ask<LiveArchetypeDossier>(`/entities/country/${key}`)).body;
      const left = new Map([...(sums.get(key) ?? [])].filter(([id]) => /(?:Disbursements|Obligations)$/.test(id)));
      for (const { cells } of page?.tables.find((t) => t.id === 'country-aid')?.rows ?? []) {
        const period = cells.year.replace(' transition quarter', 'tq');
        for (const [column, measure] of Object.entries(AID_COLUMNS)) {
          const truth = left.get(`${period} ${measure}`);
          left.delete(`${period} ${measure}`);
          const isRight = truth === undefined ? !parsePrintedNumber(cells[column]) : printsNumber(cells[column], truth);
          result.checked += 1;
          if (!isRight) result.problems.push(`${name}, ${cells.year}, ${column}: shows ${cells[column]}, the source gives ${truth ?? 'nothing'}`);
        }
      }
      for (const id of left.keys()) result.problems.push(`${name}: ${id} is not shown`);
    });
    return result;
  },
};

const MEMBER_SCORECARD_SHARDS = 1024;
/** What groups write where a lawmaker got no score. */
const NOT_A_SCORE = new Set(['', 'N/A', 'NA', 'N.A.', '-', '--', '?', '#', '##', '###']);

const scorecardRatings: Sweep = {
  covers: 'member-of-congress',
  what: 'every scorecard rating, and none where the group gave none',
  atLeast: 50_000,
  run: async (_ask, source) => {
    const shown = new Map<string, MemberScorecardRating>();
    await forEachOf(shardNames('member-scorecards', MEMBER_SCORECARD_SHARDS), async (name) => {
      for (const [member, ratings] of Object.entries(await loadSiteFile<MemberScorecardFile>(name))) {
        for (const rating of ratings) shown.set(`${member} ${rating.scorecardId}`, rating);
      }
    });
    const idOf = (r: SourceRow, column: string): string => `${asText(r.scorecard_id)} ${asText(r[column])}`;
    const links = await source.select('scorecard_member_links', ['scorecard_id', 'publisher_member_key', 'bioguide_id'], (r) => asText(r.bioguide_id) !== '');
    const memberOf = new Map(links.map((r) => [idOf(r, 'publisher_member_key'), asText(r.bioguide_id)]));
    const metrics = await source.rows('scorecard_metrics', ['scorecard_id', 'metric_id', 'is_primary']);
    const main = new Set(metrics.filter((r) => r.is_primary === true).map((r) => idOf(r, 'metric_id')));
    const negatives = new Map<string, Set<number>>();
    const ratings = new Map<string, SourceRow[]>();
    await source.select('scorecard_member_ratings', ['scorecard_id', 'metric_id', 'publisher_member_key', 'value_text', 'value_number'], (r) => {
      const metric = idOf(r, 'metric_id');
      if (Number(r.value_number) < 0) negatives.set(metric, (negatives.get(metric) ?? new Set()).add(Number(r.value_number)));
      const member = memberOf.get(idOf(r, 'publisher_member_key'));
      const card = `${member} ${asText(r.scorecard_id)}`;
      if (member && (main.has(metric) || shown.get(card)?.metricId === asText(r.metric_id))) ratings.set(card, [...(ratings.get(card) ?? []), r]);
      return false;
    });
    const isScore = (r: SourceRow): boolean =>
      !(NOT_A_SCORE.has(asText(r.value_text).toUpperCase()) && (r.value_number == null || asText(r.value_text) !== '')) &&
      !(Number(r.value_number) === -1 && negatives.get(idOf(r, 'metric_id'))?.size === 1);
    const problems: string[] = [];
    for (const [card, own] of ratings) {
      const rating = shown.get(card);
      const scores = own.filter(isScore);
      if (!rating) {
        if (scores.some((r) => main.has(idOf(r, 'metric_id')))) problems.push(`${card} is not shown; the group gave ${asText(scores[0].value_text) || asText(scores[0].value_number)}`);
        continue;
      }
      const isRight = scores.some(
        (r) => asText(r.metric_id) === rating.metricId && (asText(r.value_text) === rating.score || (r.value_number != null && printsNumber(rating.score, Number(r.value_number))))
      );
      if (!isRight) problems.push(`${card} shows ${rating.score}; the group gave ${scores.map((r) => asText(r.value_text) || asText(r.value_number)).join(' or ') || 'no score'}`);
    }
    for (const card of shown.keys()) if (!ratings.has(card)) problems.push(`${card} is shown, but the source has no such rating`);
    return { checked: ratings.size, problems };
  },
};

const secForms: Sweep = {
  covers: 'sec-corporate-reports',
  what: 'reports and corrections of every form',
  atLeast: 16,
  run: async (ask, source) => {
    const counts = new Map<string, number>();
    await source.select('sec_filings', ['form'], (r) => {
      counts.set(asText(r.form), (counts.get(asText(r.form)) ?? 0) + 1);
      return false;
    });
    const dashboard = (await ask<{ insight: InsightDashboard }>('/insights/sec-corporate-reports')).body?.insight;
    const rows = new Map(dashboard?.tables.find((t) => t.id === 'sec-filing-coverage')?.rows.map((r) => [r.id, r.cells]));
    const result: SweepResult = { checked: 0, problems: [] };
    for (const form of new Set([...counts.keys()].map((name) => name.replace('/A', '')))) {
      const cells = rows.get(`sec-form-${form}`);
      for (const [column, name] of [['count', form], ['amendments', `${form}/A`]]) {
        const truth = counts.get(name) ?? 0;
        result.checked += 1;
        if (!cells || !printsNumber(cells[column], truth)) result.problems.push(`${name}: shows ${cells?.[column] ?? 'nothing'}, the source has ${truth}`);
      }
    }
    return result;
  },
};

const CIRCUITS = ['First', 'Second', 'Third', 'Fourth', 'Fifth', 'Sixth', 'Seventh', 'Eighth', 'Ninth', 'Tenth', 'Eleventh'];
const COURTS: [key: string, name: string][] = [
  ['scotus', 'Supreme Court of the United States'],
  ['cadc', 'U.S. Court of Appeals for the District of Columbia Circuit'],
  ['cafc', 'U.S. Court of Appeals for the Federal Circuit'],
  ...CIRCUITS.map((name, i): [string, string] => [`ca${i + 1}`, `U.S. Court of Appeals for the ${name} Circuit`]),
];

const activeJudges: Sweep = {
  covers: 'court',
  what: 'judges in active service on the Supreme Court and every appeals court',
  atLeast: COURTS.length,
  run: async (ask, source) => {
    const inService = await listJudgesInService(source);
    const result: SweepResult = { checked: 0, problems: [] };
    await forEachOf(COURTS, async ([key, name]) => {
      const judges = (await ask<EntityRelationshipsPageResponse>(`/connections/court/${key}?role=judge_of`)).body?.relationships ?? [];
      const [shown, truth] = [distinct(judges.filter((e) => e.isCurrent).map((e) => e.subjectId)), inService.get(name)?.size ?? 0];
      result.checked += 1;
      if (shown !== truth || truth === 0) result.problems.push(`${name}: shows ${shown}, the source gives ${truth}`);
    });
    return result;
  },
};

export const VALUE_SWEEPS: Sweep[] = [nonprofitYears, countryAid, scorecardRatings, secForms, activeJudges];
