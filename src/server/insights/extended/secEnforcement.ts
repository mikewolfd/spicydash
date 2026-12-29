import type { InsightDashboard } from '../../../types/entities.ts';
import type { ComparisonPoint } from '../../../types/visualizations.ts';
import { formatUtcShortDate } from '../../../utils/civicPrimitives.ts';
import {
  describeSecAction,
  readSecActions,
  SEC_ACTION_TABLE_COLUMNS,
  SEC_ENFORCEMENT_COLUMNS,
  SEC_ENFORCEMENT_TABLE,
  SEC_NAMING_NOTE,
  type SecAction,
  type SecActionKind,
} from '../../secEnforcement.ts';
import { countStat } from '../insightStats.ts';
import type { ExtendedInsightContext } from './extendedHelpers.ts';

const YEARS_CHARTED = 10;
const NEWEST_SHOWN = 15;
const TABLE_ID = 'sec-newest-actions';
/** Three times what the lists hold, which grow by about 1,000 a year. */
const MOST_ACTIONS = 100_000;

const count = (value: number): string => value.toLocaleString('en-US');

/** "43% fewer than in 2024", or nothing when there is no year to compare with. */
function comparedWith(year: number, now: number, before: number): string {
  if (before === 0) return '';
  const change = Math.round((Math.abs(now - before) / before) * 100);
  return change === 0 ? `, about as many as in ${year - 1}` : `, ${change}% ${now < before ? 'fewer' : 'more'} than in ${year - 1}`;
}

export function transformSecEnforcement(
  base: InsightDashboard,
  releaseId: string,
  updatedDate: string,
  actions: readonly SecAction[]
): InsightDashboard {
  const newest = actions[0]?.date ?? '';
  const oldest = actions.at(-1)?.date ?? '';
  const lastFullYear = Number(newest.slice(0, 4)) - 1;
  const ofKind = (kind: SecActionKind) => actions.filter((action) => action.kind === kind);
  const inYear = (list: readonly SecAction[], year: number) => list.filter(({ date }) => date.startsWith(`${year}-`)).length;
  const court = ofKind('litigation_release');
  const proceedings = ofKind('administrative_proceeding');
  const suspensions = ofKind('trading_suspension');
  const casesIn = (year: number) => inYear(court, year) + inYear(proceedings, year);

  const headline = `The SEC published ${count(casesIn(lastFullYear))} releases on its enforcement cases in ${lastFullYear}${comparedWith(lastFullYear, casesIn(lastFullYear), casesIn(lastFullYear - 1))}`;
  const soFar = `The SEC published ${count(casesIn(lastFullYear + 1))} case releases in ${lastFullYear + 1}, up to ${formatUtcShortDate(newest)}.`;
  const span = `${formatUtcShortDate(oldest)} to ${formatUtcShortDate(newest)}`;
  const points = Array.from({ length: YEARS_CHARTED }, (_, i): ComparisonPoint => {
    const year = lastFullYear - YEARS_CHARTED + 1 + i;
    const [inCourt, atSec] = [inYear(court, year), inYear(proceedings, year)];
    return {
      label: String(year),
      primaryValue: inCourt,
      primaryLabel: count(inCourt),
      secondaryValue: atSec,
      secondaryLabel: count(atSec),
    };
  });
  const figure = (key: string, label: string, list: readonly SecAction[], plainNote: string, kind: SecActionKind) =>
    countStat({
      key,
      label,
      value: list.length,
      plainNote,
      scopeNote: `${count(inYear(list, lastFullYear))} in ${lastFullYear}, the last full year`,
      stafferNote: `${SEC_ENFORCEMENT_TABLE} · kind ${kind}, ${span}`,
    });

  return {
    ...base,
    updatedDate,
    releaseId,
    dataSource: 'live',
    cardHeadline: headline,
    cardSummary: `${headline}. ${soFar}`,
    takeaways: [soFar, SEC_NAMING_NOTE],
    stats: [
      figure('sec-court', 'Court case releases', court, 'News about lawsuits that the SEC brought in federal court', 'litigation_release'),
      figure('sec-proceedings', 'SEC proceeding releases', proceedings, 'Orders and notices in cases that the SEC handles itself, without a court', 'administrative_proceeding'),
      figure('sec-suspensions', 'Trading suspensions', suspensions, 'Orders that stopped trading in a stock for up to 10 trading days', 'trading_suspension'),
    ],
    comparisonChart: {
      id: 'sec-releases-by-year',
      variant: 'vertical-grouped',
      title: 'SEC enforcement releases by year',
      subtitle: 'Full years only. One case can have several releases, so these are not counts of cases.',
      sourceTable: SEC_ENFORCEMENT_TABLE,
      primarySeriesName: 'Court cases',
      secondarySeriesName: 'SEC proceedings',
      unit: 'count',
      points,
    },
    tables: [
      {
        id: TABLE_ID,
        title: 'Newest SEC cases and trading suspensions',
        subtitle: `The ${Math.min(NEWEST_SHOWN, actions.length)} newest of ${count(actions.length)} releases since ${oldest.slice(0, 4)}. ${SEC_NAMING_NOTE}`,
        sourceTable: SEC_ENFORCEMENT_TABLE,
        totalMatches: actions.length,
        columns: SEC_ACTION_TABLE_COLUMNS,
        rows: actions.slice(0, NEWEST_SHOWN).map((action) => ({
          id: action.id,
          ...describeSecAction(action),
          sortValues: { date: action.date },
        })),
      },
    ],
  };
}

export async function buildSecEnforcementInsight(ctx: ExtendedInsightContext): Promise<InsightDashboard> {
  const { rows } = await ctx.read(SEC_ENFORCEMENT_TABLE, SEC_ENFORCEMENT_COLUMNS, MOST_ACTIONS);
  return transformSecEnforcement(ctx.base, ctx.releaseId, ctx.updatedDate, readSecActions(rows));
}
