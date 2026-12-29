import type { CoverageState } from '../../../types/coverage.ts';
import type { DataTableSection, KeyStat } from '../../../types/visualizations.ts';
import { asOptionalNumber, asString as s } from '../../../utils/civicPrimitives.ts';
import { formatCoverageStatDisplay } from '../../../utils/coverageDisplay.ts';
import { billVersionLabel } from '../../billVersions.ts';
import { dossierIsoDay, type RawDossierRow } from '../dossierHelpers.ts';
import { countCoverage } from '../reportedValues.ts';

export const BILL_VERSION_COLUMNS = [
  'bill_id',
  'version_code',
  'version_date',
  'package_id',
  'section_count',
  'kind',
];

export interface BillTextVersions {
  /** The day of the newest text whose wording can differ from the one before it. The final bill and the law repeat the last text passed. */
  latestTextDay: string;
  stat: KeyStat;
  table?: DataTableSection;
}

const EASTERN_DAY = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'America/New_York',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

/**
 * The day a version is dated, as YYYY-MM-DD. Congress.gov stamps versions in Eastern time, so
 * "2025-07-05T03:59:59Z" is July 4. A bare day, or midnight UTC, already names the day.
 */
export function versionDay(raw: string): string {
  const day = raw.match(/^\d{4}-\d{2}-\d{2}/)?.[0] ?? '';
  if (!day || !raw.includes('T') || /T00:00:00(?:\.0+)?Z?$/.test(raw)) return day;
  const time = new Date(raw);
  return Number.isNaN(time.getTime()) ? day : EASTERN_DAY.format(time);
}

const WHAT_IT_IS: Record<string, string> = {
  full_text: 'Full text',
  procedural_amendments: 'Changes only, not the full bill',
  procedural_summary: 'Summary of steps, not the full bill',
};

const isLaw = (code: string) => /^(?:(?:public|private)-law|pl)$/i.test(code);
const isEnrolled = (code: string) => /^(?:enrolled-bill|enr)$/i.test(code);

/**
 * Newest first. The final bill sent to the President often has no date, so it goes by its
 * place in the process: after the law, before every earlier text. Others without a date go last.
 */
function sortVersions(rows: RawDossierRow[]): RawDossierRow[] {
  const rank = (row: RawDossierRow) => {
    const code = s(row.version_code);
    if (isLaw(code)) return 0;
    if (isEnrolled(code)) return 1;
    return s(row.version_date) ? 2 : 3;
  };
  return [...rows].sort(
    (a, b) => rank(a) - rank(b) || s(b.version_date).localeCompare(s(a.version_date))
  );
}

/**
 * `signedDate` is the day the bill became law. It dates the law's text, because the version's
 * own stamp is a day or more off for some laws (118-hr-82 was signed January 5, stamped the 4th).
 */
export function buildBillTextVersions(
  versionRows: RawDossierRow[],
  read: CoverageState,
  signedDate: unknown,
  today = new Date().toISOString().slice(0, 10)
): BillTextVersions {
  const rows = sortVersions(versionRows);
  const coverage = read.state === 'not_covered' ? read : countCoverage(read, rows.length);
  const { displayValue, scopeNote } = formatCoverageStatDisplay(coverage);
  const days = rows
    .filter((r) => !isLaw(s(r.version_code)) && !isEnrolled(s(r.version_code)))
    .map((r) => versionDay(s(r.version_date)))
    .filter((day) => day && day <= today);
  return {
    latestTextDay: days.sort().at(-1) ?? '',
    stat: {
      label: 'Text versions',
      value: displayValue,
      scopeNote: rows.length > 0 ? `Latest: ${billVersionLabel(s(rows[0].version_code))}` : scopeNote,
      coverage,
      targetSectionId: rows.length > 0 ? 'bill-text-versions' : undefined,
      plainNote: 'Texts of the bill published as it moved through Congress.',
      stafferNote: 'bill_versions by bill_id (row-group filtered full read). A law is dated by congress_bills.signed_date.',
    },
    table:
      rows.length > 0
        ? {
            id: 'bill-text-versions',
            title: 'Text versions',
            subtitle: 'Each published text of this bill, newest first, with a link to the official copy where there is one.',
            sourceTable: 'bill_versions',
            coverage,
            columns: [
              { key: 'title', label: 'Version' },
              { key: 'date', label: 'Date', mono: true },
              { key: 'what', label: 'What it holds' },
              { key: 'sections', label: 'Sections', align: 'right', mono: true },
            ],
            rows: rows.map((r, idx) => {
              const code = s(r.version_code);
              const label = billVersionLabel(code);
              const day = (isLaw(code) && dossierIsoDay(signedDate)) || versionDay(s(r.version_date));
              const packageId = s(r.package_id);
              return {
                id: `version-${idx}`,
                cells: {
                  title: label,
                  // A day in the future is a typing error in the source, not a date to repeat.
                  date: day > today ? 'Unclear in source' : day || 'Not reported',
                  what: WHAT_IT_IS[s(r.kind)] ?? 'Not reported',
                  sections: asOptionalNumber(r.section_count)?.toLocaleString('en-US') ?? 'Not counted',
                },
                cellHrefs: packageId
                  ? {
                      title: {
                        url: `https://www.govinfo.gov/app/details/${encodeURIComponent(packageId)}`,
                        label: `Read ${label} on GovInfo`,
                        external: true,
                      },
                    }
                  : undefined,
              };
            }),
          }
        : undefined,
  };
}
