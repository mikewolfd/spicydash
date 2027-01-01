import { SITE_NAME } from '../../../data/siteName.ts';
import type { CoverageState } from '../../../types/coverage.ts';
import type { DataTableSection } from '../../../types/visualizations.ts';
import { asString as s, sanitizeExternalUrl } from '../../../utils/civicPrimitives.ts';
import { formatAdministrationTag } from '../../../utils/civicLabelFormatters.ts';
import { dossierIsoDay, stripDossierHtml, type RawDossierRow } from '../dossierHelpers.ts';
import { isUnreadCoverage } from '../reportedValues.ts';

export const BILL_COST_ESTIMATE_COLUMNS = ['bill_id', 'publication_id', 'pub_date', 'title', 'description'];
export const BILL_POLICY_LINK_COLUMNS = ['bill_id', 'statement_id'];
export const POLICY_STATEMENT_COLUMNS = [
  'statement_id', 'administration', 'document_title', 'date_issued', 'archived_pdf_url',
];

/** Who examined a bill before it was voted on: committees, the budget office and the White House. */
export interface BillReviewRows {
  committees: RawDossierRow[];
  costEstimates: { rows: RawDossierRow[]; coverage: CoverageState };
  policyLinks: { rows: RawDossierRow[]; coverage: CoverageState };
  policyStatements: { rows: RawDossierRow[]; coverage: CoverageState };
}

/** A failed read shows as a table that could not load. An empty one shows nothing. */
function sectionOrGap(table: DataTableSection, coverage: CoverageState): DataTableSection[] {
  if (table.rows.length > 0) return [table];
  return isUnreadCoverage(coverage) ? [{ ...table, coverage }] : [];
}

function buildCommitteesTable(rows: RawDossierRow[]): DataTableSection[] {
  const byCode = new Map(rows.filter((r) => s(r.system_code)).map((r) => [s(r.system_code), r]));
  if (byCode.size === 0) return [];
  const parentName = (row: RawDossierRow) => s(byCode.get(s(row.parent_system_code))?.name);
  // Each subcommittee follows the committee it belongs to
  const sortKey = (row: RawDossierRow) => `${s(row.parent_system_code) || s(row.system_code)} ${s(row.system_code)}`;
  return [
    {
      id: 'bill-committees',
      title: 'Committees that handled it',
      subtitle: 'Congress sends a bill to committees, which can change it, hold hearings on it or let it lapse.',
      sourceTable: 'bill_committees',
      coverage: { state: 'complete', count: byCode.size },
      columns: [
        { key: 'committee', label: 'Committee' },
        { key: 'part', label: 'Part of' },
        { key: 'chamber', label: 'Chamber' },
      ],
      rows: [...byCode.values()]
        .sort((a, b) => sortKey(a).localeCompare(sortKey(b)))
        .map((row) => {
          const code = s(row.system_code);
          return {
            id: `committee-${code}`,
            cells: {
              committee: s(row.name) || code.toUpperCase(),
              part: s(row.parent_system_code) ? parentName(row) || 'Not reported' : 'Full committee',
              chamber: s(row.chamber) || s(byCode.get(s(row.parent_system_code))?.chamber) || 'Not reported',
            },
            cellDestinations: {
              committee: { kind: 'archetype', archetype: 'congressional-committee', key: code },
            },
          };
        }),
    },
  ];
}

function buildCostEstimatesTable(source: BillReviewRows['costEstimates']): DataTableSection[] {
  const byPublication = new Map(source.rows.map((r) => [s(r.publication_id), r]));
  return sectionOrGap(
    {
      id: 'bill-cost-estimates',
      title: 'What it would cost',
      subtitle:
        'The Congressional Budget Office (CBO), which serves both parties in Congress, estimated the effect on federal spending and revenue. The dollar figures are in each report.',
      sourceTable: 'cbo_cost_estimates',
      columns: [
        { key: 'date', label: 'Published', mono: true },
        { key: 'report', label: 'CBO report' },
        { key: 'version', label: 'Version of the bill' },
      ],
      rows: [...byPublication]
        .sort(([, a], [, b]) => s(b.pub_date).localeCompare(s(a.pub_date)))
        .map(([id, row]) => ({
          id: `cbo-${id}`,
          cells: {
            date: dossierIsoDay(row.pub_date) || 'Not reported',
            report: stripDossierHtml(s(row.title)) || `CBO report ${id}`,
            version: stripDossierHtml(s(row.description)) || 'Not reported',
          },
          cellHrefs: /^\d+$/.test(id)
            ? { report: { url: `https://www.cbo.gov/publication/${id}`, label: 'Read the estimate on cbo.gov', external: true } }
            : undefined,
        })),
    },
    source.coverage
  );
}

function buildWhiteHouseTable(
  links: BillReviewRows['policyLinks'],
  statements: BillReviewRows['policyStatements']
): DataTableSection[] {
  const wanted = new Set(links.rows.map((r) => s(r.statement_id)));
  const rows = statements.rows
    .filter((r) => wanted.has(s(r.statement_id)))
    .sort((a, b) => s(b.date_issued).localeCompare(s(a.date_issued)));
  return sectionOrGap(
    {
      id: 'bill-white-house',
      title: 'What the White House said',
      subtitle:
        `Statements of Administration Policy tell Congress whether the president backs or opposes a bill. ${SITE_NAME} has the documents but not the position, so open one to read it.`,
      sourceTable: 'administration_policy_statements',
      columns: [
        { key: 'date', label: 'Issued', mono: true },
        { key: 'statement', label: 'Statement' },
        { key: 'administration', label: 'Administration' },
      ],
      rows: rows.map((row) => {
        const url = sanitizeExternalUrl(s(row.archived_pdf_url));
        return {
          id: `sap-${s(row.statement_id)}`,
          cells: {
            date: dossierIsoDay(row.date_issued) || 'Not reported',
            statement: s(row.document_title) || 'Untitled statement',
            administration: formatAdministrationTag(s(row.administration)),
          },
          cellHrefs: url
            ? { statement: { url, label: 'Read the White House statement (PDF)', external: true } }
            : undefined,
        };
      }),
    },
    isUnreadCoverage(links.coverage) ? links.coverage : statements.coverage
  );
}

export function buildBillReviewTables(review: BillReviewRows): DataTableSection[] {
  return [
    ...buildCostEstimatesTable(review.costEstimates),
    ...buildWhiteHouseTable(review.policyLinks, review.policyStatements),
    ...buildCommitteesTable(review.committees),
  ];
}
