import type { DataTableRow } from '../../../types/visualizations.ts';
import type { InsightDashboard } from '../../../types/entities.ts';
import { formatUtcShortDate } from '../../../utils/civicPrimitives.ts';
import { countStat } from '../insightStats.ts';
import {
  composeFccFilingUrl,
  composeFccProceedingUrl,
} from '../../../utils/officialUrlComposer.ts';
import {
  FCC_FILINGS_BASE_COLUMNS,
  parseFccFilingRow,
} from '../../core/fccFilings.ts';
import {
  formatDateOrFallback,
  makeBars,
  readableSpan,
  topNames,
  type ExtendedInsightContext,
  type ExtendedTableSlice,
} from './extendedHelpers.ts';


/** What each FCC bureau handles, because its name alone says little to most readers. */
const BUREAU_SUBJECTS: Readonly<Record<string, string>> = {
  'Wireline Competition Bureau': 'landline phone and broadband networks',
  'Wireless Telecommunications Bureau': 'mobile phone networks and airwave licenses',
  'Media Bureau': 'radio, television and cable',
  'Consumer and Governmental Affairs Bureau': 'consumer complaints and accessibility',
  'Public Safety and Homeland Security Bureau': '911 service and emergency alerts',
  'Space Bureau': 'satellites',
};

export function transformTelecomIndependent(
  base: InsightDashboard,
  releaseId: string,
  updatedDate: string,
  fcc: ExtendedTableSlice,
  frDocketsTotal: number
): InsightDashboard {
  const submissionsByProceeding = new Map<string, Set<string>>();
  const normalizedFcc = fcc.rows.map((r) => {
    const parsed = parseFccFilingRow(r);
    const proceeding = parsed.firstProceedingName || 'Not reported';
    const submission = parsed.submissionId;
    for (const key of parsed.proceedingNames) {
      if (!key || !submission) continue;
      const ids = submissionsByProceeding.get(key) ?? new Set<string>();
      ids.add(submission);
      submissionsByProceeding.set(key, ids);
    }
    return {
      submissionId: submission,
      proceeding,
      filer: parsed.firstFilerName || 'Filer not reported',
      bureau: parsed.bureauNames[0] ?? 'Not reported',
      bureaus: parsed.bureauNames,
      subType: parsed.submissionType || 'Filing',
      date: formatDateOrFallback(parsed.rawDateReceived),
    };
  });

  const byBureau = topNames(normalizedFcc.flatMap(({ bureaus }) => bureaus)).slice(0, 7);

  const isoDay = (date: string): string => (/^\d{4}-\d{2}-\d{2}$/.test(date) ? date : '');
  const recentFcc = [...normalizedFcc]
    .sort((a, b) => isoDay(b.date).localeCompare(isoDay(a.date)))
    .slice(0, 15);

  const rows: DataTableRow[] = recentFcc.map((r, idx) => {
    const procUrl = composeFccProceedingUrl(r.proceeding);
    const filingUrl = composeFccFilingUrl(r.submissionId);
    const procTotal = submissionsByProceeding.get(r.proceeding)?.size;
    const cellHrefs: NonNullable<DataTableRow['cellHrefs']> = {};
    if (procUrl) {
      cellHrefs.proceeding = {
        url: procUrl,
        label: `Search FCC filings for proceeding ${r.proceeding}`,
      };
    }
    if (filingUrl) {
      cellHrefs.type = {
        url: filingUrl,
        label: `Open FCC ECFS submission ${r.submissionId}`,
      };
    }
    const cellSubtext: Record<string, string> = {};
    if (procTotal) {
      cellSubtext.proceeding = `${procTotal.toLocaleString('en-US')} ${procTotal === 1 ? 'filing' : 'filings'}`;
    }
    return {
      id: `fcc-${r.submissionId || idx}`,
      cells: {
        proceeding: r.proceeding,
        filer: r.filer,
        bureau: r.bureau,
        type: r.subType,
        date: r.date,
      },
      sortValues: { date: isoDay(r.date) },
      cellHrefs: Object.keys(cellHrefs).length > 0 ? cellHrefs : undefined,
      cellSubtext:
        Object.keys(cellSubtext).length > 0 ? cellSubtext : undefined,
    };
  });

  const filings = fcc.totalRows.toLocaleString('en-US');
  const dates = readableSpan(normalizedFcc.map((r) => isoDay(r.date)));
  const newest = isoDay(recentFcc[0]?.date ?? '');
  const top = byBureau[0];
  const headline = top
    ? `Cases of the ${top.key}${BUREAU_SUBJECTS[top.key] ? `, which covers ${BUREAU_SUBJECTS[top.key]},` : ''} drew the most FCC filings: ${top.count.toLocaleString('en-US')} of ${filings} received ${dates}`
    : 'No FCC filings are on record';

  return {
    ...base,
    updatedDate,
    releaseId,
    dataSource: 'live',
    cardHeadline: headline,
    cardSummary: `${headline}. They mention ${submissionsByProceeding.size.toLocaleString('en-US')} FCC cases, which the agency calls proceedings.`,
    takeaways: [],
    stats: [
      countStat({
        key: 'fcc-filings',
        label: 'FCC filings',
        value: fcc.totalRows,
        plainNote: 'Comments, letters and notices filed with the FCC',
        scopeNote: `Received ${dates}`,
        stafferNote: 'fcc_filings · rows',
        targetSectionId: 'fcc-recent-filings-table',
      }),
      countStat({
        key: 'proceedings',
        label: 'Proceedings',
        value: submissionsByProceeding.size,
        plainNote: 'Different FCC cases that the filings mention',
        stafferNote: 'fcc_filings · distinct proceedings',
      }),
      {
        label: 'Latest filing',
        value: newest ? formatUtcShortDate(newest) : 'Undated',
        unitKind: 'date',
        asOfDate: newest || undefined,
        plainNote: 'Most recent date received',
        stafferNote: 'fcc_filings · latest date received',
      },
      countStat({
        key: 'possible-references',
        label: 'Possible docket links',
        value: frDocketsTotal,
        plainNote: 'Text in the Federal Register that looks like a case number',
        scopeNote: 'Not confirmed',
        stafferNote: 'federal_register_docket_candidates · rows',
      }),
    ],
    comparisonChart: {
      id: 'fcc-filings-by-bureau',
      sourceTable: 'fcc_filings',
      title: 'FCC filings by bureau',
      subtitle: `Filings received ${dates}. A filing in cases of several bureaus counts once for each of them.`,
      primarySeriesName: 'Filings',
      unit: 'count',
      points: makeBars(
        byBureau.map((b) => ({
          label: b.key,
          value: b.count,
          valueLabel: `${b.count.toLocaleString('en-US')} filings`,
          tableFilter: { filter: b.key },
        }))
      ),
    },
    tables: [
      {
        id: 'fcc-recent-filings-table',
        title: 'Newest FCC filings',
        subtitle:
          'Newest first. Shows the first case each filing names, with the number of filings that mention that case.',
        totalMatches: fcc.totalRows,
        sourceTable: 'fcc_filings',
        columns: [
          {
            key: 'proceeding',
            label: 'Proceeding',
            mono: true,
            officialIdType: 'fcc-proceeding',
          },
          { key: 'filer', label: 'Filer or proceeding name' },
          { key: 'bureau', label: 'Bureau' },
          { key: 'type', label: 'Submission type' },
          { key: 'date', label: 'Filed date', mono: true },
        ],
        rows,
      },
    ],
  };
}

export async function buildTelecomIndependentInsight(
  ctx: ExtendedInsightContext
): Promise<InsightDashboard> {
  const frDockets = ctx.count('federal_register_docket_candidates');
  const fcc = await ctx.read(
    'fcc_filings',
    [...FCC_FILINGS_BASE_COLUMNS],
    50_000
  );
  return transformTelecomIndependent(
    ctx.base,
    ctx.releaseId,
    ctx.updatedDate,
    fcc,
    frDockets.totalRows
  );
}
