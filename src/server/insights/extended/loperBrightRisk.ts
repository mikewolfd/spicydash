import { formatCourtName } from '../../../utils/civicLabelFormatters.ts';
import { SITE_NAME } from '../../../data/siteName.ts';
import { normalizeCaseName } from '../../../utils/displayNormalization.ts';
import { countOf } from '../../../utils/joinNames.ts';
import type { DataTableRow } from '../../../types/visualizations.ts';
import type { InsightDashboard } from '../../../types/entities.ts';
import {
  asString as str,
  formatIsoDate,
} from '../../../utils/civicPrimitives.ts';
import { AGENCY_REVIEW_CASE_TYPE, describeCaseType } from '../../courtCaseTypes.ts';
import { linkTo } from '../../dossiers/dossierHelpers.ts';
import { countStat } from '../insightStats.ts';
import {
  formatDateOrFallback,
  makeBars,
  topCounts,
  type ExtendedInsightContext,
  type ExtendedTableSlice,
} from './extendedHelpers.ts';

function toDocketRow(row: Record<string, unknown>, idx: number): DataTableRow {
  const docketId = str(row.cl_docket_id);
  const caseName = normalizeCaseName(str(row.case_name)) || 'Case name not reported';
  const page = /^\d+$/.test(docketId) ? linkTo('agency-lawsuit', docketId, `Open ${caseName}`) : undefined;
  return {
    id: `agency-case-${docketId || idx}`,
    cells: {
      caseName,
      court: str(row.court, 'Not reported'),
      docket: str(row.docket_number, 'Not reported'),
      filed: formatDateOrFallback(row.date_filed),
      suit: describeCaseType(row.nature_of_suit),
    },
    sortValues: { filed: formatIsoDate(row.date_filed) },
    cellDestinations: page ? { caseName: page } : undefined,
  };
}

export function transformLoperBrightRisk(
  base: InsightDashboard,
  releaseId: string,
  updatedDate: string,
  cfrRefs: ExtendedTableSlice,
  dockets: ExtendedTableSlice
): InsightDashboard {
  const reviewCases = dockets.rows
    .filter((r) => describeCaseType(r.nature_of_suit) === AGENCY_REVIEW_CASE_TYPE)
    .sort((a, b) =>
      formatIsoDate(b.date_filed).localeCompare(formatIsoDate(a.date_filed))
    );
  const byCourt = topCounts(
    reviewCases.map((r) => ({ court: str(r.court) ? formatCourtName(str(r.court)) : 'Court not reported' })),
    'court',
    'Court not reported'
  ).slice(0, 7);
  const rows: DataTableRow[] = reviewCases.slice(0, 12).map(toDocketRow);
  const topCourt = byCourt[0];
  const headline = `${SITE_NAME} has ${countOf(reviewCases.length, 'court case that asks', 'court cases that ask')} a judge to review a federal agency’s decision`;
  const appellateCaveat = 'District-court heavy: many direct appellate challenges to agency rules are not in this selection.';
  const docketNote = `${reviewCases.length.toLocaleString('en-US')} of ${dockets.totalRows.toLocaleString('en-US')} court cases in this selection ask a judge to review an agency decision.`;

  return {
    ...base,
    updatedDate,
    releaseId,
    dataSource: 'live',
    cardHeadline: headline,
    cardSummary: `${docketNote} ${appellateCaveat}`,
    plainSummary: `${docketNote} ${appellateCaveat}`,
    takeaways: [],
    stats: [
      countStat({
        key: 'agency-review-cases',
        label: 'Cases against agency decisions',
        value: reviewCases.length,
        plainNote: 'Cases that ask a judge to review an agency decision',
        scopeNote: `${appellateCaveat} Selection of ${dockets.totalRows.toLocaleString('en-US')} cases.`,
        stafferNote: 'court_dockets · administrative review',
        targetSectionId: 'loper-admin-dockets',
      }),
      ...(topCourt
        ? [
            {
              label: 'Court with the most cases',
              value: topCourt.key,
              plainNote: `${topCourt.count.toLocaleString('en-US')} agency-review cases in this selection`,
              stafferNote: 'court_dockets · by court',
            },
          ]
        : []),
      countStat({
        key: 'fr-citations',
        label: 'Federal Register CFR citations',
        value: cfrRefs.totalRows,
        plainNote: 'Background reference: parts of the federal rulebook cited in published rules and notices',
        stafferNote: 'federal_register_cfr_references · rows',
      }),
    ],
    comparisonChart: {
      id: 'loper-cases-by-court',
      title: 'Agency-review cases by federal court',
      subtitle: `${appellateCaveat} Counts reflect the ${reviewCases.length.toLocaleString('en-US')} agency-review cases in this selection.`,
      sourceTable: 'court_dockets',
      primarySeriesName: 'Cases',
      unit: 'count',
      points: makeBars(
        byCourt.map((c) => ({
          label: c.key,
          value: c.count,
          valueLabel: `${c.count.toLocaleString('en-US')} ${c.count === 1 ? 'case' : 'cases'}`,
          tableFilter: c.key === 'Court not reported' ? undefined : { filter: c.key },
        }))
      ),
    },
    tables: [
      {
        id: 'loper-admin-dockets',
        title: 'Newest court cases against agency decisions',
        subtitle: `The newest of ${reviewCases.length.toLocaleString('en-US')} cases that the court itself files under review of an agency decision.`,
        totalMatches: reviewCases.length,
        scopeNote:
          'The court label does not say which rule is challenged or who won.',
        sourceTable: 'court_dockets',
        columns: [
          { key: 'caseName', label: 'Case name' },
          { key: 'court', label: 'Court', mono: true },
          { key: 'docket', label: 'Docket number', mono: true },
          { key: 'filed', label: 'Date filed', mono: true },
          { key: 'suit', label: 'Type of case' },
        ],
        rows,
      },
    ],
  };
}

export async function buildLoperBrightRiskInsight(
  ctx: ExtendedInsightContext
): Promise<InsightDashboard> {
  const [cfrRefs, dockets] = await Promise.all([
    ctx.read(
      'federal_register_cfr_references',
      ['title', 'publication_date'],
      400_000
    ),
    ctx.read(
      'court_dockets',
      ['cl_docket_id', 'case_name', 'court', 'docket_number', 'date_filed', 'nature_of_suit'],
      30_000
    ),
  ]);
  return transformLoperBrightRisk(
    ctx.base,
    ctx.releaseId,
    ctx.updatedDate,
    cfrRefs,
    dockets
  );
}
