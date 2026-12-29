import type { InsightDashboard } from '../../../types/entities.ts';
import type { CivicDestination } from '../../../types/navigation.ts';
import { asNumber as num, asString as str, formatIsoDate } from '../../../utils/civicPrimitives.ts';
import { formatUsdCompact } from '../../../utils/formatters.ts';
import { fmtReportedUsd } from '../../reportedText.ts';
import { optionalSortValue } from '../../dashboardSources.ts';
import { getCandidateRaces, type CandidateRaces } from '../../graph/candidateRaces.ts';
import { directoryDestination } from '../../graph/graphIndexBuilders.ts';
import { getMultiCatalogData } from '../../graph/graphStore.ts';
import { warnNull } from '../../logger.ts';
import { candidateNameInOrder } from '../core/coreTypes.ts';
import { countStat, usdStat } from '../insightStats.ts';
import { makeBars, type ExtendedInsightContext } from './extendedHelpers.ts';

const SOURCE_TABLE = 'fec_financial_profiles';
const TABLE_ID = 'candidate-fundraising';
const ROWS_LISTED = 25;

/** What is known about a candidate beyond the money: the race and the page to open. */
export interface CandidateContext {
  races: CandidateRaces;
  /** The name on the candidate's page, where there is one. */
  nameOf: (candidateId: string) => string | undefined;
  destinationOf: (candidateId: string) => CivicDestination;
}

/** Candidates of the newest cycle, once each, with the most money raised first. */
function rankCandidates(rows: Record<string, unknown>[]) {
  const candidates = rows.filter((r) => /candidate/i.test(str(r.entity_kind)) && r.receipts != null);
  const cycle = candidates.reduce((newest, r) => Math.max(newest, num(r.source_cycle)), 0);
  const best = new Map<string, Record<string, unknown>>();
  for (const row of candidates) {
    const id = str(row.entity_id).toUpperCase();
    if (!id || num(row.source_cycle) !== cycle) continue;
    const known = best.get(id);
    if (!known || formatIsoDate(row.period_end) > formatIsoDate(known.period_end)) best.set(id, row);
  }
  return {
    cycle,
    ranked: [...best.values()].sort(
      (a, b) => num(b.receipts) - num(a.receipts) || str(a.entity_id).localeCompare(str(b.entity_id))
    ),
  };
}

export function transformCampaignFundraisers(
  base: InsightDashboard,
  releaseId: string,
  updatedDate: string,
  rows: Record<string, unknown>[],
  context: CandidateContext,
  today: string = new Date().toISOString().slice(0, 10)
): InsightDashboard {
  const { cycle, ranked } = rankCandidates(rows);
  if (ranked.length === 0) throw new Error('Missing candidate finance totals');
  const reporting = ranked.filter((r) => num(r.receipts) > 0);
  const total = reporting.reduce((sum, r) => sum + num(r.receipts), 0);
  const top = ranked.slice(0, ROWS_LISTED).map((r) => {
    const id = str(r.entity_id).toUpperCase();
    // Some files give the last day of the reporting period, which can still be ahead
    const end = formatIsoDate(r.period_end);
    return {
      id,
      row: r,
      name: context.nameOf(id) || candidateNameInOrder(str(r.entity_name)) || id,
      race: context.races.get(id) ?? '',
      raised: num(r.receipts),
      through: !end ? 'Not reported' : end > today ? today : end,
      destination: context.destinationOf(id),
    };
  });
  const leader = top[0];
  const cycleSpan = `${cycle - 1} to ${cycle}`;
  const raceNote = leader.race ? ` (${leader.race})` : '';
  const headline = `${leader.name}${raceNote} raised ${formatUsdCompact(leader.raised)}, the most of any federal candidate in the ${cycle} election cycle`;
  const subtitle = `Money each candidate’s campaign took in during the ${cycleSpan} cycle, from the reports of the Federal Election Commission (FEC). It includes loans and transfers from joint fundraising, but not spending by outside groups.`;
  return {
    ...base,
    releaseId,
    updatedDate,
    dataSource: 'live',
    cardHeadline: headline,
    cardSummary: `${headline}. ${reporting.length.toLocaleString('en-US')} candidates reported raising money, ${formatUsdCompact(total)} in all.`,
    takeaways: [],
    stats: [
      usdStat({
        key: 'candidates-raised',
        label: `Raised by candidates, ${cycle} cycle`,
        value: total,
        periodLabel: `${cycle} cycle`,
        plainNote: 'All candidates for Congress and president together. Outside groups are not included.',
        stafferNote: `${SOURCE_TABLE} · candidate receipts, newest cycle`,
        targetSectionId: TABLE_ID,
      }),
      countStat({
        key: 'candidates-count',
        label: `Candidates who raised money, ${cycle} cycle`,
        value: reporting.length,
        periodLabel: `${cycle} cycle`,
        plainNote: 'Candidates who reported at least one dollar',
        stafferNote: `${SOURCE_TABLE} · candidates with receipts`,
      }),
    ],
    comparisonChart: {
      id: 'candidate-fundraising-chart',
      title: `Candidates who raised the most in the ${cycle} election cycle`,
      subtitle,
      sourceTable: SOURCE_TABLE,
      primarySeriesName: 'Raised',
      unit: 'usd',
      variant: 'horizontal',
      points: makeBars(
        top.map((c) => ({
          label: c.name,
          meta: c.race || undefined,
          value: c.raised,
          valueLabel: formatUsdCompact(c.raised),
          destination: c.destination,
        })),
        10
      ),
    },
    tables: [
      {
        id: TABLE_ID,
        title: 'Money raised and spent, by candidate',
        subtitle: `The ${top.length} candidates who raised the most in the ${cycle} election cycle.`,
        sourceTable: SOURCE_TABLE,
        totalMatches: reporting.length,
        columns: [
          { key: 'candidate', label: 'Candidate' },
          { key: 'race', label: 'Race' },
          { key: 'raised', label: 'Raised', align: 'right', mono: true },
          { key: 'spent', label: 'Spent', align: 'right', mono: true },
          { key: 'cash', label: 'Cash on hand', align: 'right', mono: true },
          { key: 'through', label: 'Reported through', align: 'right', mono: true },
        ],
        rows: top.map((c) => ({
          id: c.id,
          cells: {
            candidate: c.name,
            race: c.race || 'Not reported',
            raised: formatUsdCompact(c.raised),
            spent: fmtReportedUsd(c.row.disbursements),
            cash: fmtReportedUsd(c.row.cash_on_hand),
            through: c.through,
          },
          cellDestinations: { candidate: c.destination },
          sortValues: {
            raised: c.raised,
            ...optionalSortValue('spent', c.row.disbursements),
            ...optionalSortValue('cash', c.row.cash_on_hand),
          },
        })),
      },
    ],
  };
}

/** Races and links only add to the ranking, so the page still loads without them. */
async function loadCandidateContext(): Promise<CandidateContext> {
  const [races, directory] = await Promise.all([
    getCandidateRaces().catch(warnNull('campaign-fundraisers', 'fec_candidate_history')),
    getMultiCatalogData().catch(warnNull('campaign-fundraisers', 'candidate pages')),
  ]);
  const personOf = (id: string) => directory?.externalEntityIdMap.get(`fec_candidate:${id.toLowerCase()}`);
  return {
    races: races ?? new Map(),
    nameOf: (id) => directory?.people.byId.get(personOf(id) ?? '')?.name,
    destinationOf: (id) => {
      const person = personOf(id);
      return directory && person ? directoryDestination(directory, person) : { kind: 'none' };
    },
  };
}

export async function buildCampaignFundraisersInsight(ctx: ExtendedInsightContext): Promise<InsightDashboard> {
  const [profiles, context] = await Promise.all([
    ctx.read(
      SOURCE_TABLE,
      ['entity_id', 'entity_kind', 'entity_name', 'source_cycle', 'receipts', 'disbursements', 'cash_on_hand', 'period_end'],
      400_000
    ),
    loadCandidateContext(),
  ]);
  return transformCampaignFundraisers(ctx.base, ctx.releaseId, ctx.updatedDate, profiles.rows, context);
}
