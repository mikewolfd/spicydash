import type { DataTableRow, InsightDashboard } from '../../../types/civic.ts';
import { asString as str } from '../../../utils/civicPrimitives.ts';
import { formatRowCount } from '../../../utils/formatters.ts';
import {
  composeFccFilingUrl,
  composeFccProceedingUrl,
} from '../../../utils/officialUrlComposer.ts';
import {
  formatDateOrFallback,
  makeBars,
  topCounts,
  type ExtendedInsightContext,
  type ExtendedTableSlice,
} from './extendedHelpers.ts';

export function transformTelecomIndependent(
  base: InsightDashboard,
  releaseId: string,
  updatedDate: string,
  fcc: ExtendedTableSlice,
  frDocketsTotal: number
): InsightDashboard {
  const submissionsByProceeding = new Map<string, Set<string>>();
  const normalizedFcc = fcc.rows.map((r) => {
    const procs = Array.isArray(r.proceedings)
      ? (r.proceedings as Record<string, unknown>[])
      : [];
    const filers = Array.isArray(r.filers)
      ? (r.filers as Record<string, unknown>[])
      : [];
    const bureaus = Array.isArray(r.bureaus)
      ? (r.bureaus as Record<string, unknown>[])
      : [];
    const firstProc = procs[0] ?? {};
    const firstFiler = filers[0] ?? {};
    const firstBureau = bureaus[0] ?? {};
    const proceeding = str(firstProc.name, 'Not listed');
    const submission = str(r.id_submission);
    for (const proc of procs) {
      const key = str(proc.name);
      if (!key || !submission) continue;
      const ids = submissionsByProceeding.get(key) ?? new Set<string>();
      ids.add(submission);
      submissionsByProceeding.set(key, ids);
    }
    return {
      submissionId: submission,
      proceeding,
      filer: str(firstFiler.name, 'Filer unavailable'),
      bureau: str(firstBureau.name || firstProc.bureau_name, 'Unspecified')
        .replace(/\s+&\s+/g, ' and ')
        .replace(/\s+/g, ' '),
      subType: str(r.submission_type, 'Filing'),
      date: formatDateOrFallback(r.date_received),
    };
  });

  const byBureau = topCounts(
    normalizedFcc as unknown as Record<string, unknown>[],
    'bureau',
    'FCC Bureau'
  ).slice(0, 7);

  const recentFcc = [...normalizedFcc]
    .filter((r) => r.filer || r.proceeding)
    .sort((a, b) => {
      const da = /^\d{4}-\d{2}-\d{2}$/.test(a.date) ? a.date : '';
      const db = /^\d{4}-\d{2}-\d{2}$/.test(b.date) ? b.date : '';
      return db.localeCompare(da);
    })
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
      cellHrefs: Object.keys(cellHrefs).length > 0 ? cellHrefs : undefined,
      cellSubtext:
        Object.keys(cellSubtext).length > 0 ? cellSubtext : undefined,
    };
  });

  const fccScopeLabel = `across all ${fcc.totalRows.toLocaleString('en-US')} filings in this release`;

  return {
    ...base,
    updatedDate,
    releaseId,
    dataSource: 'live',
    cardHeadline: `${fcc.totalRows.toLocaleString('en-US')} FCC ECFS filings & ${formatRowCount(frDocketsTotal)} possible Federal Register docket links`,
    cardSummary: `${fcc.totalRows.toLocaleString('en-US')} FCC filings reference ${submissionsByProceeding.size.toLocaleString('en-US')} proceedings. One filing can name more than one proceeding.`,
    whyItMatters: `Independent commissions like the FCC run their own electronic comment and proceeding systems outside executive rulemaking portals, making direct ECFS docket tracking essential for telecom and broadband oversight.`,
    takeaways: [
      `${fcc.totalRows.toLocaleString('en-US')} FCC ECFS filings are indexed in this release, with latest receipts dated ${recentFcc[0]?.date ?? 'Undated'}.`,
      `${byBureau[0]?.key ?? 'Top FCC bureau'} leads filing volume with ${(byBureau[0]?.count ?? 0).toLocaleString('en-US')} submissions ${fccScopeLabel}.`,
      `${frDocketsTotal.toLocaleString('en-US')} Federal Register docket candidates link regulatory notices across independent and executive agencies.`,
    ],
    stats: [
      {
        label: 'FCC Filings',
        value: fcc.totalRows.toLocaleString('en-US'),
        plainNote: 'ECFS submissions in release',
        stafferNote: 'Total rows in fcc_filings',
      },
      {
        label: 'Possible docket links',
        value: frDocketsTotal.toLocaleString('en-US'),
        plainNote: 'Candidate references in the Federal Register',
        stafferNote: 'Total rows in federal_register_docket_candidates',
      },
      {
        label: 'Proceedings',
        value: submissionsByProceeding.size.toLocaleString('en-US'),
        plainNote: 'Distinct proceedings across all filing references',
        stafferNote: 'Distinct proceedings.name in fcc_filings',
      },
      {
        label: 'Latest Filing',
        value: recentFcc[0]?.date ?? 'Undated',
        plainNote: 'Most recent receipt date',
        stafferNote: 'Max date_received in fcc_filings',
      },
    ],
    comparisonChart: {
      id: 'fcc-filings-by-bureau',
      sourceTable: 'fcc_filings',
      title: 'FCC submissions by first listed bureau',
      subtitle: `Each filing counts once under its first listed bureau or the bureau of its first proceeding. We group “&” with “and” in bureau names.`,
      primarySeriesName: 'Filings',
      unit: 'count',
      points: makeBars(
        byBureau.map((b) => ({
          label: b.key,
          value: b.count,
          valueLabel: `${b.count.toLocaleString('en-US')} filings`,
        }))
      ),
    },
    tables: [
      {
        id: 'fcc-recent-filings-table',
        title: 'Recent Federal Communications Commission Filings',
        subtitle: `Latest submissions by receipt date. Only the first proceeding is displayed. Its filing count includes mentions anywhere in a submission.`,
        sourceTable: 'fcc_filings',
        columns: [
          {
            key: 'proceeding',
            label: 'Proceeding',
            mono: true,
            officialIdType: 'fcc-proceeding',
          },
          { key: 'filer', label: 'Filer / Proceeding Name' },
          { key: 'bureau', label: 'Bureau' },
          { key: 'type', label: 'Submission Type' },
          { key: 'date', label: 'Filed Date', mono: true },
        ],
        rows,
      },
    ],
  };
}

export async function buildTelecomIndependentInsight(
  ctx: ExtendedInsightContext
): Promise<InsightDashboard> {
  const [fcc, frDockets] = await Promise.all([
    ctx.read(
      'fcc_filings',
      [
        'id_submission',
        'proceedings',
        'filers',
        'bureaus',
        'submission_type',
        'date_received',
        'filing_status',
      ],
      50_000
    ),
    ctx.count('federal_register_docket_candidates'),
  ]);
  return transformTelecomIndependent(
    ctx.base,
    ctx.releaseId,
    ctx.updatedDate,
    fcc,
    frDockets.totalRows
  );
}
