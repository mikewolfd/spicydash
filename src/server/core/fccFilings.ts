import { asString as str } from '../../utils/civicPrimitives.ts';

export const FCC_FILINGS_BASE_COLUMNS = [
  'id_submission',
  'proceedings',
  'filers',
  'bureaus',
  'date_received',
  'submission_type',
] as const;

export interface ParsedFccFilingRow {
  submissionId: string;
  proceedingNames: string[];
  proceedingIds: string[];
  firstProceedingName: string;
  firstProceedingId: string;
  firstProceedingDescription: string;
  firstProceedingCreatedDate: unknown;
  firstProceedingBureauName: string;
  firstFilerName: string;
  firstBureauName: string;
  rawDateReceived: unknown;
  submissionType: string;
}

/** Joins "&" as "and" and lowercases small words, so one bureau has one spelling. */
export function formatFccLabelCase(raw: string): string {
  const cleaned = raw
    .replace(/\s+&\s+/g, ' and ')
    .replace(/\s+/g, ' ')
    .trim();
  return cleaned.replace(/\b(And|Of|The|For|In|On|To|At|By)\b/g, (word, _g, offset: number) =>
    offset === 0 ? word : word.toLowerCase()
  );
}

/** The bureau a filing counts under: its first listed one, or its first proceeding's. */
export function formatFccFilingBureau(
  filing: Pick<ParsedFccFilingRow, 'firstBureauName' | 'firstProceedingBureauName'>
): string {
  return (
    formatFccLabelCase(filing.firstBureauName || filing.firstProceedingBureauName) || 'Unspecified'
  );
}

/**
 * Shared parser for nested Parquet rows from `fcc_filings`.
 * Reused across the live activity stream, the Telecom & Independent Agencies
 * dashboard, and agency activity slices so nested array extraction stays uniform.
 */
export function parseFccFilingRow(r: Record<string, unknown>): ParsedFccFilingRow {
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

  const proceedingNames: string[] = [];
  const proceedingIds: string[] = [];
  for (const proc of procs) {
    const name = str(proc?.name);
    if (name) proceedingNames.push(name);
    const idOrName = str(proc?.name || proc?.id_proceeding);
    if (idOrName) proceedingIds.push(idOrName);
  }

  return {
    submissionId: str(r.id_submission),
    proceedingNames,
    proceedingIds,
    firstProceedingName: str(firstProc.name),
    firstProceedingId: str(firstProc.id_proceeding),
    firstProceedingDescription: str(
      firstProc.description_display || firstProc.description
    ),
    firstProceedingCreatedDate: firstProc.created_date,
    firstProceedingBureauName: str(firstProc.bureau_name),
    firstFilerName: str(firstFiler.name),
    firstBureauName: str(firstBureau.name),
    rawDateReceived: r.date_received,
    submissionType: str(r.submission_type),
  };
}
