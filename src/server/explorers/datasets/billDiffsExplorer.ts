import {
  billWithCongress,
  asNumber as n,
  asString as s,
  truncateText,
} from '../../../utils/civicPrimitives.ts';
import { normalizeDisplayName } from '../../../utils/displayNormalization.ts';
import { billVersionLabel, isAmendmentDocument } from '../../billVersions.ts';
import { readFullTableColumns } from '../../core/parquetSlice.ts';
import {
  readExplorerSliceRows,
  reportedSortValues,
  topFilterOptions,
  type ExplorerDataset,
  type ExplorerLoaderContext,
  type ExplorerRow,
} from '../explorerCore.ts';
import { BILL_TABS, readTitledBillRows } from './congressBillsExplorer.ts';
import { NOT_REPORTED } from '../../reportedText.ts';

const NO_POLICY_AREA = 'No policy area assigned';

function textByBillId(rows: Record<string, unknown>[], column: string): Map<string, string> {
  const out = new Map<string, string>();
  for (const row of rows) {
    const value = s(row[column]);
    if (value) out.set(s(row.bill_id), value);
  }
  return out;
}

function billCell(billId: string, titles: Map<string, string>): Partial<ExplorerRow> {
  const title = titles.get(billId);
  return {
    cellSubtext: title ? { bill: truncateText(title, 140) } : undefined,
    cellDestinations: billId
      ? { bill: { kind: 'archetype', archetype: 'bill-diff', key: billId } }
      : undefined,
  };
}

function formatVersionPair(row: Record<string, unknown>): string {
  return `${billVersionLabel(s(row.from_version_code))} → ${billVersionLabel(s(row.to_version_code))}`;
}

function formatDollarFlag(value: unknown): string {
  if (value === null || value === undefined) return NOT_REPORTED;
  return value ? 'Dollar figures changed' : 'No dollar change';
}

export function transformBillSectionDiffItemRows(
  raw: Record<string, unknown>[],
  billRows: Record<string, unknown>[]
): ExplorerRow[] {
  const titles = textByBillId(billRows, 'title');
  return raw
    .map((r, i) => {
      const billId = s(r.bill_id);
      const op = s(r.op);
      const isUnchanged = /^(?:unchanged|equal)$/i.test(op);
      const heading = s(r.heading) === '0' ? '' : s(r.heading);
      const sectionNumber = s(r.section_number) === '0' ? '' : s(r.section_number);
      const row: ExplorerRow = {
        id: `sdi-${billId}-${i}`,
        _filterVal: op ? normalizeDisplayName(op) : NOT_REPORTED,
        cells: {
          bill: billWithCongress(billId),
          section:
            [sectionNumber ? `Section ${sectionNumber.replace(/^sec(?:tion|\.)\s*/i, '')}` : '', heading].filter(Boolean).join(': ') ||
            'Unnumbered text',
          versions: formatVersionPair(r),
          op: op ? normalizeDisplayName(op) : NOT_REPORTED,
          dollarFlag: formatDollarFlag(r.financial_amounts_changed),
        },
        ...billCell(billId, titles),
      };
      const score = (isUnchanged ? 0 : 2) + (heading ? 2 : 0) + (r.financial_amounts_changed ? 1 : 0);
      return { row, score };
    })
    .sort((a, b) => b.score - a.score)
    .map((x) => x.row);
}

/**
 * Version pairs of two full bill texts, largest change first, then the pairs in which one side
 * is only an amendment document: their counts are not edits. The policy area comes from the
 * subject table, which covers every bill here.
 */
export function transformBillVersionDiffRows(
  raw: Record<string, unknown>[],
  subjectRows: Record<string, unknown>[],
  billRows: Record<string, unknown>[]
): ExplorerRow[] {
  const titles = textByBillId(billRows, 'title');
  const policyAreas = textByBillId(subjectRows, 'policy_area');
  return raw
    .map((r, i) => {
      const billId = s(r.bill_id);
      const added = n(r.added_count);
      const modified = n(r.modified_count);
      const removed = n(r.removed_count);
      const policyArea = policyAreas.get(billId) ?? NO_POLICY_AREA;
      const date = s(r.to_version_date).slice(0, 10);
      const comparesAmendment = [r.from_version_code, r.to_version_code].some((code) => isAmendmentDocument(s(code)));
      const bill = billCell(billId, titles);
      const row: ExplorerRow = {
        id: `sd-${billId}-${i}`,
        _filterVal: policyArea,
        _extraFilterVals: [billWithCongress(billId)],
        cells: {
          bill: billWithCongress(billId),
          policy: policyArea,
          versions: formatVersionPair(r),
          changes: `+${added} / ~${modified} / -${removed}`,
          date: date || NOT_REPORTED,
        },
        ...bill,
        ...(comparesAmendment
          ? { cellSubtext: { ...bill.cellSubtext, changes: 'Bill text against an amendment, not edits' } }
          : {}),
        sortValues: reportedSortValues({ changes: added + modified + removed, date }),
      };
      return { row, comparesAmendment, changed: added + modified + removed };
    })
    .sort((a, b) => Number(a.comparesAmendment) - Number(b.comparesAmendment) || b.changed - a.changed)
    .map((x) => x.row);
}

async function loadSectionChanges(ctx: ExplorerLoaderContext): Promise<ExplorerDataset> {
  const [raw, bills] = await Promise.all([
    readExplorerSliceRows(
      ctx.manifest,
      'section_diff_items',
      ['bill_id', 'from_version_code', 'to_version_code', 'op', 'section_number', 'heading', 'financial_amounts_changed'],
      2500,
      3500
    ),
    readTitledBillRows(ctx.manifest),
  ]);
  const rows = transformBillSectionDiffItemRows(raw, bills.rows);
  const total = ctx.tableCount('section_diff_items');
  return {
    title: 'Explore bill version changes and section diffs',
    subtitle: 'Sections added, modified, or removed between one version of a bill and the next.',
    searchPlaceholder: 'Search these sections by bill number or section heading…',
    sourceTable: 'section_diff_items',
    tabs: BILL_TABS,
    activeTab: 'sections',
    filterLabel: 'Change type',
    filterOptions: topFilterOptions(rows.map((r) => r._filterVal || '')),
    sourceTotalRows: total,
    scannedRows: raw.length,
    scopeNote:
      total !== undefined && total > raw.length
        ? 'Only a small sample of section changes is listed here. Open a bill to see its own changes.'
        : undefined,
    columns: [
      { key: 'bill', label: 'Bill' },
      { key: 'section', label: 'Section and heading' },
      { key: 'versions', label: 'Versions' },
      { key: 'op', label: 'Change' },
      { key: 'dollarFlag', label: 'Dollar amounts' },
    ],
    rows,
  };
}

async function loadVersionComparisons(ctx: ExplorerLoaderContext): Promise<ExplorerDataset> {
  const [raw, subjects, bills] = await Promise.all([
    readExplorerSliceRows(
      ctx.manifest,
      'section_diffs',
      ['bill_id', 'from_version_code', 'to_version_code', 'to_version_date', 'added_count', 'modified_count', 'removed_count'],
      2000,
      3000
    ),
    readFullTableColumns(ctx.manifest, 'bill_subjects', ['bill_id', 'policy_area']),
    readTitledBillRows(ctx.manifest),
  ]);
  const rows = transformBillVersionDiffRows(raw, subjects.rows, bills.rows);
  return {
    title: 'Explore bill version changes and section diffs',
    subtitle: 'How much a bill changed from one version to the next, largest changes first. Comparisons with an amendment document come last, because their counts are not edits. Select a bill to see its title and each changed section.',
    searchPlaceholder: 'Search bill number, policy area, or version stage (e.g. H.R. 1, Taxation, Enrolled)…',
    sourceTable: 'section_diffs',
    tabs: BILL_TABS,
    activeTab: 'diffs',
    filterLabel: 'Policy area',
    filterOptions: topFilterOptions(rows.map((r) => r._filterVal || ''), 40),
    sourceTotalRows: ctx.tableCount('section_diffs'),
    scannedRows: raw.length,
    columns: [
      { key: 'bill', label: 'Bill' },
      { key: 'policy', label: 'Policy area' },
      { key: 'versions', label: 'Version transition' },
      { key: 'changes', label: 'Added, modified, removed', align: 'right', mono: true },
      { key: 'date', label: 'Version date', mono: true },
    ],
    rows,
  };
}

export async function loadBillDiffsExplorer(ctx: ExplorerLoaderContext): Promise<ExplorerDataset> {
  return ctx.requestedTab === 'sections' ? loadSectionChanges(ctx) : loadVersionComparisons(ctx);
}
