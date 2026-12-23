import { countOf } from '../../../utils/joinNames.ts';
import type { DataTableRow } from '../../../types/visualizations.ts';
import type { InsightDashboard } from '../../../types/entities.ts';
import {
  asString as str,
  formatIsoDate,
} from '../../../utils/civicPrimitives.ts';
import { AGENCY_REVIEW_CASE_TYPE, describeCaseType } from '../../courtCaseTypes.ts';
import { countStat } from '../insightStats.ts';
import { cfrTitleLabel } from './cfrTitles.ts';
import {
  formatDateOrFallback,
  makeBars,
  readableSpan,
  topCounts,
  yearSpan,
  type ExtendedInsightContext,
  type ExtendedTableSlice,
} from './extendedHelpers.ts';

function toDocketRow(row: Record<string, unknown>, idx: number): DataTableRow {
  const docketId = str(row.cl_docket_id);
  const caseName = str(row.case_name, 'Case name not reported');
  const link = /^\d+$/.test(docketId)
    ? {
        url: `https://www.courtlistener.com/docket/${docketId}/`,
        label: `Open ${caseName} on CourtListener`,
        external: true,
      }
    : null;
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
    cellHrefs: link ? { caseName: link, docket: link } : undefined,
  };
}

export function transformLoperBrightRisk(
  base: InsightDashboard,
  releaseId: string,
  updatedDate: string,
  cfrRefs: ExtendedTableSlice,
  cfrSectionsTotal: number,
  dockets: ExtendedTableSlice
): InsightDashboard {
  const byCfrTitle = topCounts(cfrRefs.rows, 'title', '').slice(0, 7);
  const published = cfrRefs.rows.map((r) => formatIsoDate(r.publication_date));
  const dates = readableSpan(published);
  const reviewCases = dockets.rows
    .filter((r) => describeCaseType(r.nature_of_suit) === AGENCY_REVIEW_CASE_TYPE)
    .sort((a, b) =>
      formatIsoDate(b.date_filed).localeCompare(formatIsoDate(a.date_filed))
    );
  const rows: DataTableRow[] = reviewCases.slice(0, 12).map(toDocketRow);
  const citations = cfrRefs.totalRows.toLocaleString('en-US');
  const top = byCfrTitle[0];
  const headline = `We hold ${countOf(reviewCases.length, 'court case that asks', 'court cases that ask')} a judge to review a federal agency’s decision`;
  const citationNote = top
    ? `Rules on ${cfrTitleLabel(top.key)} are cited most in the Federal Register: ${top.count.toLocaleString('en-US')} of ${citations} citations, ${yearSpan(published)}.`
    : 'No citations to federal regulations are on record.';
  const docketNote = `${reviewCases.length.toLocaleString('en-US')} of ${dockets.totalRows.toLocaleString('en-US')} court cases in this selection ask a judge to review an agency decision.`;

  return {
    ...base,
    updatedDate,
    releaseId,
    dataSource: 'live',
    cardHeadline: headline,
    cardSummary: `${docketNote} ${citationNote}`,
    takeaways: [],
    stats: [
      countStat({
        key: 'fr-citations',
        label: 'Federal Register citations',
        value: cfrRefs.totalRows,
        plainNote: 'Parts of the federal rulebook that published rules and notices cite',
        scopeNote: `Published ${dates}`,
        stafferNote: 'federal_register_cfr_references · rows',
      }),
      ...(top
        ? [
            {
              label: 'Most cited subject',
              value: cfrTitleLabel(top.key),
              plainNote: `${top.count.toLocaleString('en-US')} citations`,
              stafferNote: 'federal_register_cfr_references · by title',
            },
          ]
        : []),
      countStat({
        key: 'agency-review-cases',
        label: 'Court dockets',
        value: reviewCases.length,
        plainNote: 'Cases that ask a judge to review an agency decision',
        scopeNote: `From a selection of ${dockets.totalRows.toLocaleString('en-US')} cases, not every federal case`,
        stafferNote: 'court_dockets · administrative review',
        targetSectionId: 'loper-admin-dockets',
      }),
      countStat({
        key: 'cfr-entries',
        label: 'CFR section records',
        value: cfrSectionsTotal,
        plainNote: 'Entries in the Code of Federal Regulations data',
        scopeNote:
          'Counts headings and more than one yearly edition, so it is larger than the number of rules in force',
        stafferNote: 'cfr_sections · rows',
      }),
    ],
    comparisonChart: {
      id: 'loper-cfr-titles',
      title: 'Regulation subjects cited most in the Federal Register',
      subtitle: `Citations to each title of the Code of Federal Regulations, ${dates}. Each part that a document cites counts once, and one document can cite many.`,
      sourceTable: 'federal_register_cfr_references',
      primarySeriesName: 'Citations',
      unit: 'count',
      points: makeBars(
        byCfrTitle.map((t) => ({
          label: cfrTitleLabel(t.key),
          value: t.count,
          valueLabel: `${t.count.toLocaleString('en-US')} citations`,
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
  const cfrSections = ctx.count('cfr_sections');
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
    cfrSections.totalRows,
    dockets
  );
}
