import type { DataTableRow } from '../../../types/visualizations.ts';
import type { InsightDashboard } from '../../../types/entities.ts';
import {
  asNumber as num,
  asString as str,
} from '../../../utils/civicPrimitives.ts';
import { normalizeDisplayName } from '../../../utils/displayNormalization.ts';
import { countStat } from '../insightStats.ts';
import { hasName, reportedGifts, reportedTrips } from './judicialEntries.ts';
import {
  makeBars,
  spanOf,
  topCounts,
  type ExtendedInsightContext,
  type ExtendedTableSlice,
} from './extendedHelpers.ts';

interface Judge {
  name: string;
  /** Federal Judicial Center number, the only key that links to a judge page. */
  fjcId: string;
}

interface ReportedTrip {
  id: string;
  /** Who paid, or null when the line names nobody. */
  source: string | null;
  hidden: boolean;
  location: string;
  purpose: string;
  dates: string;
  year: string;
  judge: Judge | null;
}

function judgesById(people: Record<string, unknown>[]): Map<string, Judge> {
  return new Map(
    people.map((p) => [
      str(p.person_id),
      {
        name: normalizeDisplayName(
          [p.name_first, p.name_middle, p.name_last, p.name_suffix].map((n) => str(n)).filter(Boolean).join(' ')
        ),
        fjcId: str(p.fjc_id),
      },
    ])
  );
}

function toTrips(
  entries: Record<string, unknown>[],
  disclosures: Record<string, unknown>[],
  people: Record<string, unknown>[]
): ReportedTrip[] {
  const reports = new Map(disclosures.map((d) => [str(d.financial_disclosure_id), d]));
  const judges = judgesById(people);
  return entries.map((row) => {
    const report = reports.get(str(row.financial_disclosure_id));
    const source = str(row.source);
    return {
      id: str(row.reimbursement_id),
      source: hasName(source) ? source : null,
      hidden: row.redacted === true,
      location: str(row.location, 'Not reported'),
      purpose: str(row.purpose, 'Not reported'),
      dates: str(row.date_raw, 'Not reported'),
      year: str(report?.year),
      judge: judges.get(str(report?.person_id)) ?? null,
    };
  });
}

function toTripRow(trip: ReportedTrip): DataTableRow {
  return {
    id: `judge-reimb-${trip.id}`,
    cells: {
      judge: trip.judge?.name || 'Judge not identified',
      sponsor: trip.source ?? (trip.hidden ? 'Hidden in the filing' : 'Not reported'),
      year: trip.year || 'Not reported',
      location: trip.location,
      purpose: trip.purpose,
      date: trip.dates,
    },
    sortValues: { year: num(trip.year) },
    cellDestinations: trip.judge?.fjcId
      ? { judge: { kind: 'archetype', archetype: 'federal-judge', key: trip.judge.fjcId } }
      : undefined,
  };
}

export function transformJudicialRecusal(
  base: InsightDashboard,
  releaseId: string,
  updatedDate: string,
  disclosures: ExtendedTableSlice,
  reimbursements: ExtendedTableSlice,
  gifts: ExtendedTableSlice,
  panelsTotal: number,
  people: Record<string, unknown>[] = []
): InsightDashboard {
  const { entries, repeated, blank } = reportedTrips(reimbursements.rows);
  const trips = toTrips(entries, disclosures.rows, people);
  const giftCount = reportedGifts(gifts.rows).entries.length;
  const period = spanOf(trips.map((t) => t.year));
  const sources = topCounts(
    trips.flatMap((t) => (t.source ? [{ source: t.source }] : [])),
    'source'
  );
  const unnamed = trips.filter((t) => !t.source).length;
  const top = sources[0];
  const reported = trips.length.toLocaleString('en-US');
  const leftOut = `Left out: ${repeated.toLocaleString('en-US')} repeated lines and ${blank.toLocaleString('en-US')} blank ones. ${unnamed.toLocaleString('en-US')} entries do not say who paid.`;
  const headline = top
    ? `${top.key} paid for judges' travel or meals more often than any other group: ${top.count.toLocaleString('en-US')} of ${reported} reported reimbursements`
    : 'No reimbursement in these reports names a source';

  return {
    ...base,
    updatedDate,
    releaseId,
    dataSource: 'live',
    cardHeadline: headline,
    cardSummary: `${headline}, in reports for ${period}.`,
    takeaways: [`${headline}, in reports for ${period}. ${leftOut}`],
    stats: [
      countStat({
        key: 'judge-disclosures',
        label: 'Judge disclosures',
        value: disclosures.totalRows,
        plainNote: 'Annual financial reports filed by federal judges',
        stafferNote: 'court_financial_disclosures · rows',
      }),
      countStat({
        key: 'judge-reimbursements',
        label: 'Reimbursement entries',
        value: trips.length,
        plainNote: `Travel, meals or lodging paid for by others, in reports for ${period}`,
        scopeNote: leftOut,
        stafferNote: 'court_financial_disclosure_reimbursements · distinct readable entries',
      }),
      countStat({
        key: 'judge-gifts',
        label: 'Reported gifts',
        value: giftCount,
        plainNote: 'Gifts that judges listed in the same reports',
        scopeNote: 'Repeated and blank lines are not counted',
        stafferNote: 'court_financial_disclosure_gifts · distinct entries that report a gift',
      }),
      countStat({
        key: 'panel-assignments',
        label: 'Panel assignments',
        value: panelsTotal,
        plainNote: 'Times a judge sat on an appeals panel for an opinion',
        stafferNote: 'court_opinion_cluster_panels · rows',
      }),
    ],
    comparisonChart: {
      id: 'judicial-travel-sponsors',
      sourceTable: 'court_financial_disclosure_reimbursements',
      title: "Groups that paid for judges' travel most often",
      subtitle: `Reimbursements in reports for ${period}, grouped by source name as filed, so spelling variations can appear separately. ${leftOut}`,
      primarySeriesName: 'Reimbursements',
      unit: 'count',
      points: makeBars(
        sources.map((s) => ({
          label: s.key,
          value: s.count,
          valueLabel: `${s.count.toLocaleString('en-US')} reimbursements`,
        }))
      ),
    },
    tables: [
      {
        id: 'judicial-reimbursements-table',
        title: "Who paid for judges' travel",
        subtitle: `The newest reports first. Dates are shown as the judge wrote them. ${leftOut}`,
        sourceTable: 'court_financial_disclosure_reimbursements',
        totalMatches: trips.length,
        columns: [
          { key: 'judge', label: 'Judge' },
          { key: 'sponsor', label: 'Paid by' },
          { key: 'year', label: 'Report year', mono: true },
          { key: 'location', label: 'Location' },
          { key: 'purpose', label: 'Stated purpose' },
          { key: 'date', label: 'Date or period', mono: true },
        ],
        rows: [...trips]
          .sort((a, b) => b.year.localeCompare(a.year) || num(b.id) - num(a.id))
          .slice(0, 12)
          .map(toTripRow),
      },
    ],
  };
}

export async function buildJudicialRecusalInsight(
  ctx: ExtendedInsightContext
): Promise<InsightDashboard> {
  const panels = ctx.count('court_opinion_cluster_panels');
  const [disclosures, reimbursements, people, gifts] = await Promise.all([
    ctx.read(
      'court_financial_disclosures',
      ['financial_disclosure_id', 'person_id', 'year'],
      60_000
    ),
    ctx.read(
      'court_financial_disclosure_reimbursements',
      [
        'reimbursement_id',
        'financial_disclosure_id',
        'source',
        'location',
        'purpose',
        'date_raw',
        'items_paid_or_provided',
        'redacted',
      ],
      60_000
    ),
    ctx.read(
      'court_people',
      ['person_id', 'fjc_id', 'name_first', 'name_middle', 'name_last', 'name_suffix'],
      30_000
    ),
    ctx.read(
      'court_financial_disclosure_gifts',
      ['financial_disclosure_id', 'source', 'description', 'value'],
      20_000
    ),
  ]);
  return transformJudicialRecusal(
    ctx.base,
    ctx.releaseId,
    ctx.updatedDate,
    disclosures,
    reimbursements,
    gifts,
    panels.totalRows,
    people.rows
  );
}
