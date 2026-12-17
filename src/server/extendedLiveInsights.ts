import { formatFecMatterLabel, summarizeFecMatters } from './fecMatters.ts';
import { committeeReports, REPORT_COLUMNS } from './committeeReports.ts';
import { DashboardSources } from './dashboardSources.ts';
import {
  asyncBufferFromUrl,
  parquetMetadataAsync,
  parquetReadObjects,
} from 'hyparquet';
import { compressors } from 'hyparquet-compressors';
import type {
  CivicDestination,
  ComparisonPoint,
  DataTableRow,
  InsightDashboard,
} from '../types/civic.ts';
import { formatRowCount, formatUsdCompact } from '../utils/formatters.ts';
import {
  composeFccFilingUrl,
  composeFccProceedingUrl,
  composeOfficialSourceLink,
} from '../utils/officialUrlComposer.ts';
import {
  assertAllowedParquetUrl,
  resilientParquetFetch,
} from '../utils/parquetRangeReader.ts';

export interface ExtendedManifestEntry {
  url: string;
  rowCount: number;
  byteLength?: number;
}

export interface ExtendedManifestView {
  releaseId: string;
  releaseShortId: string;
  updatedDate: string;
  byTableName: Record<string, ExtendedManifestEntry>;
  tableRowCounts: Record<string, number>;
}

export const EXTENDED_LIVE_INSIGHT_IDS = new Set<string>([
  'insight-contracting-atlas',
  'insight-office-spending',
  'insight-foreign-footprint',
  'insight-nonprofit-grant-flow',
  'insight-fec-fara-enforcement',
  'insight-three-branch-trading',
  'insight-judicial-recusal',
  'insight-bill-diffs',
  'insight-exec-leg-friction',
  'insight-loper-bright-risk',
  'insight-telecom-independent',
  'insight-gao-oversight',
  'insight-provider-integrity',
  'insight-judiciary-precedent',
  'insight-corporate-distress',
]);

function num(v: unknown): number {
  if (typeof v === 'number' && Number.isFinite(v)) return v;
  if (typeof v === 'bigint') return Number(v);
  if (typeof v === 'string') {
    const cleaned = v.replace(/[$,\s]/g, '');
    const parsed = Number(cleaned);
    return Number.isFinite(parsed) ? parsed : 0;
  }
  return 0;
}

function str(v: unknown, fallback = ''): string {
  if (v === null || v === undefined) return fallback;
  const s = String(v).trim();
  return s || fallback;
}

function isoDateOrEmpty(v: unknown): string {
  if (!v) return '';
  if (v instanceof Date && !Number.isNaN(v.getTime())) {
    return v.toISOString().slice(0, 10);
  }
  const s = String(v).trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
  const parsed = Date.parse(s);
  if (!Number.isNaN(parsed)) return new Date(parsed).toISOString().slice(0, 10);
  return '';
}

function fmtDate(v: unknown, fallback = 'Undated'): string {
  const iso = isoDateOrEmpty(v);
  if (iso) return iso;
  const s = v === null || v === undefined ? '' : String(v).trim();
  return s ? s.slice(0, 16) : fallback;
}

function spanOf(values: Iterable<string>): string {
  let start = '', end = '';
  for (const value of values) {
    if (value && (!start || value < start)) start = value;
    if (value > end) end = value;
  }
  return !start ? 'Dates unavailable' : start === end ? start : `${start} to ${end}`;
}

function clip(text: string, maxLen = 78): string {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (clean.length <= maxLen) return clean;
  const budget = Math.max(8, maxLen - 3);
  const sliced = clean.slice(0, budget);
  const lastSpace = sliced.lastIndexOf(' ');
  const boundary = lastSpace >= Math.floor(budget * 0.55) ? sliced.slice(0, lastSpace) : sliced;
  return `${boundary.replace(/[,;:.\-\u2013\u2014]+$/, '').trimEnd()}...`;
}

interface CachedSlice {
  releaseId: string;
  cachedAt: number;
  rows: Record<string, unknown>[];
  totalRows: number;
  sampled: boolean;
}

const SLICE_CACHE_TTL_MS = 15 * 60 * 1000;
const sliceCache = new Map<string, CachedSlice>();
const sliceInFlight = new Map<string, Promise<{ rows: Record<string, unknown>[]; totalRows: number; sampled: boolean }>>();

/**
 * Reads a bounded slice of rows from a remote Parquet file via HTTP Range requests
 * with release-keyed caching, in-flight deduplication, and transient network retry
 * so multi-gigabyte DDK tables never exhaust memory or egress proxy limits.
 */
export async function readBoundedParquetSlice<T extends Record<string, unknown>>(
  manifest: ExtendedManifestView,
  tableName: string,
  columns: string[],
  maxRows = 1500,
  hardCap = 1500
): Promise<{ rows: T[]; totalRows: number; sampled: boolean }> {
  const entry = manifest.byTableName[tableName];
  if (!entry?.url) {
    throw new Error(`Live table "${tableName}" not found in DDK catalog manifest.`);
  }
  assertAllowedParquetUrl(entry.url);

  const boundedMax = Math.min(maxRows, Math.max(1500, hardCap));
  const cacheKey = `${manifest.releaseId}::${tableName}::${columns.join(',')}::${boundedMax}`;
  const cached = sliceCache.get(cacheKey);
  if (
    cached &&
    cached.releaseId === manifest.releaseId &&
    Date.now() - cached.cachedAt < SLICE_CACHE_TTL_MS
  ) {
    return {
      rows: cached.rows as T[],
      totalRows: cached.totalRows,
      sampled: cached.sampled,
    };
  }

  let pending = sliceInFlight.get(cacheKey);
  if (!pending) {
    pending = (async () => {
      let lastErr: unknown;
      for (let attempt = 0; attempt < 4; attempt++) {
        try {
          const canBufferDirectly =
            typeof entry.byteLength === 'number' &&
            entry.byteLength > 0 &&
            entry.byteLength <= 8 * 1024 * 1024;

          let file: ArrayBuffer | Awaited<ReturnType<typeof asyncBufferFromUrl>>;
          if (canBufferDirectly) {
            const res = await resilientParquetFetch(
              entry.url,
              { redirect: 'error' },
              { retries: 3, timeoutMs: 35_000 }
            );
            if (!res.ok) {
              throw new Error(`HTTP ${res.status} fetching ${tableName}`);
            }
            file = await res.arrayBuffer();
          } else {
            file = await asyncBufferFromUrl({
              url: entry.url,
              byteLength: entry.byteLength,
              fetch: (input, init) =>
                resilientParquetFetch(input, init, {
                  retries: 3,
                  timeoutMs: 30_000,
                }),
            });
          }

          const meta = await parquetMetadataAsync(file);
          const fileRows = Number(meta.num_rows ?? 0);
          const totalRows = entry.rowCount;
          if (fileRows !== totalRows) throw new Error('Incomplete release table ' + tableName);
          if (fileRows === 0 || totalRows === 0) {
            return { rows: [], totalRows, sampled: false };
          }
          const readCount = Math.min(fileRows, boundedMax);
          const rowStart = fileRows > readCount ? Math.max(0, fileRows - readCount) : 0;
          const rows = (await parquetReadObjects({
            file,
            compressors,
            columns,
            rowStart,
            rowEnd: rowStart + readCount,
          })) as unknown as Record<string, unknown>[];
          const result = {
            rows,
            totalRows,
            sampled: totalRows > readCount,
          };
          sliceCache.set(cacheKey, {
            releaseId: manifest.releaseId,
            cachedAt: Date.now(),
            ...result,
          });
          return result;
        } catch (err) {
          lastErr = err;
          const msg = err instanceof Error ? err.message : String(err);
          if (msg.startsWith('Incomplete release table') || msg.includes('parquet column not found') || msg.includes('not found in DDK catalog')) {
            throw err;
          }
          if (attempt < 3) {
            const jitter = Math.floor(Math.random() * 250);
            await new Promise((r) => setTimeout(r, 450 * (attempt + 1) + jitter));
          }
        }
      }
      throw lastErr instanceof Error ? lastErr : new Error(String(lastErr));
    })().finally(() => {
      sliceInFlight.delete(cacheKey);
    });
    sliceInFlight.set(cacheKey, pending);
  }

  const res = await pending;
  return {
    rows: res.rows as T[],
    totalRows: res.totalRows,
    sampled: res.sampled,
  };
}

export function describeCoverage(
  table: string,
  result: { rows: unknown[]; totalRows: number; sampled: boolean },
  expected: number,
  preview = false
): string {
  const n = result.rows.length;
  const complete = !result.sampled && n === expected;
  const partial = preview && result.sampled && n > 0 && n < expected;
  if (result.totalRows !== expected || !(complete || partial)) {
    throw new Error('Incomplete release table ' + table);
  }
  const total = expected.toLocaleString('en-US');
  return n === expected ? `All ${total} rows`
    : `Last ${n.toLocaleString('en-US')} of ${total} rows in file order`;
}

function makeBars(
  entries: {
    label: string;
    value: number;
    valueLabel?: string;
    meta?: string;
    destination?: CivicDestination;
  }[],
  limit = 7
): ComparisonPoint[] {
  return entries.slice(0, limit).map((e) => ({
    label: e.label,
    meta: e.meta,
    primaryValue: e.value,
    primaryLabel: e.valueLabel ?? e.value.toLocaleString('en-US'),
    destination: e.destination,
  }));
}

function topCounts(
  rows: Record<string, unknown>[],
  field: string,
  fallback = 'Unspecified'
): { key: string; count: number }[] {
  const counts = new Map<string, number>();
  for (const r of rows) {
    const key = str(r[field], fallback);
    if (!key || key === 'null' || key === 'undefined') continue;
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return Array.from(counts.entries())
    .map(([key, count]) => ({ key, count }))
    .sort((a, b) => b.count - a.count);
}

/**
 * Builds any of the 15 extended live insight dashboards directly from live DDK Parquet tables.
 * Throws cleanly on upstream failure so the server returns an explicit error with zero fallback data.
 */
export async function buildExtendedLiveInsight(
  base: InsightDashboard,
  manifest: ExtendedManifestView,
  sources = new DashboardSources()
): Promise<InsightDashboard> {
  // A count, a complete ranking and a file preview are different operations.
  // Keep an explicit ceiling for each scan. A larger release must never turn a
  // ranking into an unlabelled sample or a count into a file download.
  const count = (table: string) => ({ totalRows: sources.count(table, manifest.tableRowCounts) });
  const read = async (table: string, columns: string[], ceiling: number) => {
    const size = manifest.tableRowCounts[table];
    if (size > ceiling) throw new Error(`${table} exceeds the full-table limit of ${ceiling} rows`);
    sources.reserve(table);
    const result = await readBoundedParquetSlice(manifest, table, columns, ceiling, ceiling);
    sources.add(table, describeCoverage(table, result, size));
    return result;
  };
  const preview = async (table: string, columns: string[]) => {
    sources.reserve(table);
    const result = await readBoundedParquetSlice(manifest, table, columns);
    const scope = describeCoverage(table, result, manifest.tableRowCounts[table], true);
    sources.add(table, scope);
    return { ...result, scope };
  };
  const releaseId = manifest.releaseId;
  const updatedDate = manifest.updatedDate;

  switch (base.id) {
    case 'insight-contracting-atlas': {
      const [txs, leases] = await Promise.all([
        read('usaspending_transactions',
          [
            'recipient_name',
            'recipient_uei',
            'recipient_state_code',
            'awarding_agency_code',
            'award_family',
            'fiscal_year',
            'federal_action_obligation',
            'action_date',
            'award_key',
          ],
          5_000
        ),
        read('gsa_iolp_leases', ['snapshot_date', 'state'], 20_000),
      ]);

      let totalNetObligated = 0;
      let negativeAdjustmentCount = 0;
      const distinctAwards = new Set<string>();
      const distinctUeis = new Set<string>();
      const fiscalYears = new Set<string>();
      const agencyCodes = new Set<string>();
      const awardFamilies = new Set<string>();

      const byRecipient = new Map<
        string,
        {
          name: string;
          uei: string;
          agencyCode: string;
          state: string;
          netObligated: number;
          awards: Set<string>;
          txCount: number;
        }
      >();

      for (const r of txs.rows) {
        const amt = num(r.federal_action_obligation);
        totalNetObligated += amt;
        if (amt < 0) negativeAdjustmentCount += 1;

        const awardKey = str(r.award_key);
        if (awardKey) distinctAwards.add(awardKey);
        const uei = str(r.recipient_uei);
        if (uei) distinctUeis.add(uei);
        const fy = str(r.fiscal_year);
        if (fy) fiscalYears.add(fy);
        const ag = str(r.awarding_agency_code);
        if (ag) agencyCodes.add(ag);
        const fam = str(r.award_family);
        if (fam) awardFamilies.add(fam);

        const name = str(r.recipient_name, 'Unnamed recipient');
        const key = uei || name.toLowerCase();
        const prev = byRecipient.get(key) ?? {
          name,
          uei: uei || 'Not listed',
          agencyCode: ag || 'Listed',
          state: str(r.recipient_state_code, 'US'),
          netObligated: 0,
          awards: new Set<string>(),
          txCount: 0,
        };
        prev.netObligated += amt;
        if (awardKey) prev.awards.add(awardKey);
        prev.txCount += 1;
        byRecipient.set(key, prev);
      }

      const fyLabel =
        fiscalYears.size > 0
          ? Array.from(fiscalYears)
              .sort()
              .map((y) => `FY${y}`)
              .join(', ')
          : 'Observed fiscal years';
      const agencyLabel =
        agencyCodes.size > 0
          ? `agency ${Array.from(agencyCodes).sort().join(', ')}`
          : 'selected agency';
      const familyLabel =
        awardFamilies.size > 0
          ? Array.from(awardFamilies).sort().join(', ')
          : 'federal awards';
      const txScopePhrase = `${fyLabel} ${agencyLabel} ${familyLabel} extract`;

      const topRecipients = Array.from(byRecipient.values())
        .sort((a, b) => b.netObligated - a.netObligated)
        .slice(0, 12);

      const leasesByState = topCounts(leases.rows, 'state', 'Other').slice(0, 7);

      const rows: DataTableRow[] = topRecipients.map((r, idx) => ({
        id: `contract-${idx}`,
        cells: {
          recipient: clip(r.name, 48),
          uei: r.uei,
          awards: `${r.awards.size.toLocaleString('en-US')} (${r.txCount} tx)`,
          amount: formatUsdCompact(r.netObligated),
          scope: `${fyLabel} · Agency ${r.agencyCode}`,
        },
        sortValues: {
          awards: r.awards.size,
          amount: r.netObligated,
        },
      }));

      const leaseDates = spanOf(leases.rows.map(r => isoDateOrEmpty(r.snapshot_date)));

      return {
        ...base,
        updatedDate,
        releaseId,
        dataSource: 'live',
        cardHeadline: `${formatUsdCompact(totalNetObligated)} net in ${txScopePhrase} and ${leases.totalRows.toLocaleString('en-US')} GSA leases`,
        cardSummary: `This USAspending sample covers ${distinctAwards.size.toLocaleString('en-US')} awards from ${agencyLabel} in ${fyLabel}. The nationwide GSA lease inventory is separate.`,
        cardStats: [
          { label: 'Net obligations', value: formatUsdCompact(totalNetObligated) },
          { label: 'GSA leases', value: leases.totalRows.toLocaleString('en-US') },
          { label: 'Awards in extract', value: distinctAwards.size.toLocaleString('en-US') },
        ],
        whyItMatters: `This view separates the catalog's bounded USAspending assistance extract (${txScopePhrase}) from the full nationwide GSA building lease inventory.`,
        takeaways: [
          `Net obligations in the USAspending extract total ${formatUsdCompact(totalNetObligated)} across ${txs.totalRows.toLocaleString('en-US')} transactions (including ${negativeAdjustmentCount} downward adjustments), ${distinctAwards.size.toLocaleString('en-US')} distinct awards, and ${distinctUeis.size.toLocaleString('en-US')} recipient UEIs.`,
          `All ${leases.totalRows.toLocaleString('en-US')} GSA building leases are counted separately, led by ${leasesByState.slice(0, 3).map((s) => `${s.key} (${s.count})`).join(', ')}.`,
        ],
        stats: [
          {
            label: 'Net obligations (extract)',
            value: formatUsdCompact(totalNetObligated),
            plainNote: `${txScopePhrase}`,
            scopeNote: `Net sum of ${txs.totalRows.toLocaleString('en-US')} transactions (${negativeAdjustmentCount} downward adjustments); not nationwide spending`,
            stafferNote: 'Signed sum of federal_action_obligation in usaspending_transactions',
          },
          {
            label: 'Distinct awards',
            value: distinctAwards.size.toLocaleString('en-US'),
            plainNote: `${distinctUeis.size.toLocaleString('en-US')} recipient UEIs in extract`,
            scopeNote: 'Unique awards in the USAspending extract',
            stafferNote: 'Distinct award_key / recipient_uei in usaspending_transactions',
          },
          {
            label: 'GSA federal leases',
            value: leases.totalRows.toLocaleString('en-US'),
            plainNote: `Inventory dated ${leaseDates}`,
            scopeNote: 'Includes records with past expiration dates.',
            stafferNote: 'Total rows in gsa_iolp_leases',
          },
          {
            label: 'Top lease state',
            value: leasesByState[0]?.key ?? 'CA',
            plainNote: `${(leasesByState[0]?.count ?? 0).toLocaleString('en-US')} GSA leases`,
            scopeNote: leasesByState
              .slice(0, 3)
              .map((s) => `${s.key} ${s.count}`)
              .join(' · '),
            stafferNote: 'Full-table state counts in gsa_iolp_leases',
          },
        ],
        comparisonChart: {
          id: 'contracting-leases-state',
          title: 'GSA federal leases by state',
          subtitle: `The seven largest state totals in the ${leaseDates} inventory. Counts include all listed leases, regardless of expiration date.`,
          sourceTable: 'gsa_iolp_leases',
          primarySeriesName: 'GSA leases',
          unit: 'count',
          points: makeBars(
            leasesByState.map((s) => ({
              label: s.key,
              value: s.count,
              valueLabel: `${s.count.toLocaleString('en-US')} leases`,
            }))
          ),
        },
        tables: [
          {
            id: 'contracting-live-recipients',
            title: 'Top recipients by net obligations',
            subtitle: `Grouped by recipient UEI across all ${txs.totalRows.toLocaleString('en-US')} transactions in the ${txScopePhrase}.`,
            scopeNote: `Net obligations (${formatUsdCompact(totalNetObligated)} total, including ${negativeAdjustmentCount} downward adjustments) across ${distinctAwards.size.toLocaleString('en-US')} awards and ${distinctUeis.size.toLocaleString('en-US')} distinct recipient UEIs.`,
            sourceTable: 'usaspending_transactions',
            columns: [
              { key: 'recipient', label: 'Recipient' },
              { key: 'uei', label: 'Recipient UEI', mono: true, officialIdType: 'uei' },
              { key: 'awards', label: 'Awards (tx)', align: 'right', mono: true },
              { key: 'amount', label: 'Net obligations', align: 'right', mono: true },
              { key: 'scope', label: 'Extract scope' },
            ],
            rows,
          },
        ],
      };
    }

    case 'insight-office-spending': {
      const [allowancePages, activityReports, houseDisclosures] = await Promise.all([
        read('house_allowance_summary_pages', ['report_year', 'record_count', 'page_status'], 5_000),
        read('house_activity_reports', REPORT_COLUMNS, 1_000),
        count('house_disclosure_filings'),
      ]);

      const parsedPages = allowancePages.rows.filter(row => row.page_status === 'allowance_summary_read');
      const byYear = topCounts(allowancePages.rows, 'report_year', 'Undated')
        .sort((a, b) => b.key.localeCompare(a.key))
        .slice(0, 7);
      const totalExtractedRecords = parsedPages.reduce(
        (s, r) => s + num(r.record_count),
        0
      );
      const reports = committeeReports(activityReports.rows);
      const differing = reports.filter(report => report.differingCounts).length;
      const rows: DataTableRow[] = reports.map(({ packageId, meta, committee, rawTitle, date, bills }) => ({
        id: packageId,
        cells: {
          report: meta.reportCitation || packageId,
          committee: [meta.chamber, committee || rawTitle].filter(Boolean).join(' ') || 'Name unavailable',
          congress: meta.periodLabel || 'Not stated',
          bills: bills || 'Not stated',
          issued: date || 'Undated',
        },
        cellHrefs: meta.govInfoUrl ? {
          report: { url: meta.govInfoUrl, label: `Read ${meta.reportCitation || packageId} on GovInfo` },
        } : undefined,
      }));

      return {
        ...base,
        updatedDate,
        releaseId,
        dataSource: 'live',
        cardHeadline: `${allowancePages.totalRows.toLocaleString('en-US')} House allowance pages & ${reports.length} committee reports`,
        cardSummary: `${parsedPages.length.toLocaleString('en-US')} of ${allowancePages.totalRows.toLocaleString('en-US')} House allowance pages yielded ${totalExtractedRecords.toLocaleString('en-US')} entries. Browse ${reports.length} House and Senate committee reports by issue date.`,
        cardStats: [
          { label: 'Allowance Pages', value: allowancePages.totalRows.toLocaleString('en-US') },
          { label: 'Committee Reports', value: String(reports.length) },
          { label: 'House Filings', value: formatRowCount(houseDisclosures.totalRows) },
        ],
        stats: [
          {
            label: 'Allowance Pages',
            value: allowancePages.totalRows.toLocaleString('en-US'),
            plainNote: `${(allowancePages.totalRows - parsedPages.length).toLocaleString('en-US')} pages could not be read`,
            stafferNote: 'Total rows in house_allowance_summary_pages',
          },
          {
            label: 'Allowance entries',
            value: totalExtractedRecords.toLocaleString('en-US'),
            plainNote: `From ${parsedPages.length.toLocaleString('en-US')} readable pages`,
            stafferNote: 'Sum of record_count across summary pages',
          },
          {
            label: 'Activity Reports',
            value: String(reports.length),
            plainNote: `${reports.length} reports across ${activityReports.rows.length} text versions`,
            stafferNote: 'Distinct GovInfo package IDs',
          },
          {
            label: 'House Disclosures',
            value: houseDisclosures.totalRows.toLocaleString('en-US'),
            plainNote: 'Member financial filings',
            stafferNote: 'Total rows in house_disclosure_filings',
          },
        ],
        comparisonChart: {
          id: 'office-allowance-by-year',
          title: 'House Allowance Summary Coverage by Year',
          subtitle: 'Pages in the seven latest reporting years, including pages without usable entries. The last year may be incomplete.',
          primarySeriesName: 'Summary Pages',
          unit: 'count',
          points: makeBars(
            byYear.map((y) => ({
              label: `Year ${y.key}`,
              value: y.count,
              valueLabel: `${y.count.toLocaleString('en-US')} pages`,
            }))
          ),
        },
        tables: [
          {
            id: 'office-committee-activity',
            title: 'House and Senate committee reports',
            subtitle: 'Each report appears once, newest first. A report can cover an earlier Congress than the one that issued it.',
            scopeNote: `Bill counts differ across text versions for ${differing} reports. Ranges show the lowest and highest counts of distinct bills cited.`,
            sourceTable: 'house_activity_reports',
            columns: [
              { key: 'report', label: 'Report' },
              { key: 'committee', label: 'Committee' },
              { key: 'congress', label: 'Period covered' },
              { key: 'bills', label: 'Bills cited', align: 'right', mono: true, sortable: false },
              { key: 'issued', label: 'Date Issued', mono: true },
            ],
            rows,
          },
        ],
      };
    }

    case 'insight-foreign-footprint': {
      const [principals, registrants, foreignLobby] = await Promise.all([
        read('fara_foreign_principals',
          [
            'registration_number',
            'principal_name',
            'country',
            'registration_date',
            'termination_date',
            'relationship_status',
          ],
          25_000
        ),
        count('fara_registrants'),
        read('lobbying_foreign_entities',
          [
            'name',
            'country_display',
            'country',
            'contribution',
            'ownership_percentage',
          ], 50_000),
      ]);

      const noTerminationRows = principals.rows.filter(
        (r) =>
          !str(r.termination_date) ||
          str(r.relationship_status).toLowerCase() === 'no_termination_reported'
      );
      const topCountries = topCounts(principals.rows, 'country', 'Unspecified').slice(0, 7);
      const topForeignContrib = [...foreignLobby.rows]
        .filter((r) => str(r.name) && r.contribution != null)
        .sort((a, b) => num(b.contribution) - num(a.contribution))
        .slice(0, 12);

      const rows: DataTableRow[] = topForeignContrib.map((r, idx) => ({
        id: `foreign-${idx}`,
        cells: {
          entity: str(r.name, 'Name unavailable'),
          country: str(r.country_display || r.country, 'Unspecified'),
          contribution: formatUsdCompact(num(r.contribution)),
          ownership: r.ownership_percentage == null ? 'Not reported' : `${num(r.ownership_percentage)}%`,
        },
        sortValues: {
          contribution: num(r.contribution),
          ownership: num(r.ownership_percentage),
        },
      }));

      return {
        ...base,
        updatedDate,
        releaseId,
        dataSource: 'live',
        cardHeadline: `${principals.totalRows.toLocaleString('en-US')} FARA foreign principals and ${foreignLobby.totalRows.toLocaleString('en-US')} LDA foreign entities`,
        cardSummary: `See which countries appear most often in foreign agent registrations. Compare contributions reported separately in Senate lobbying filings.`,
        cardStats: [
          { label: 'FARA principals', value: formatRowCount(principals.totalRows) },
          { label: 'FARA registrants', value: formatRowCount(registrants.totalRows) },
          { label: 'LDA foreign ties', value: formatRowCount(foreignLobby.totalRows) },
        ],
        whyItMatters: `Foreign principals registered under DOJ FARA and foreign-affiliated entities disclosed in Senate lobbying reports.`,
        takeaways: [
          `${principals.totalRows.toLocaleString('en-US')} FARA foreign principal records and ${registrants.totalRows.toLocaleString('en-US')} registrant records are in this release.`,
          `${noTerminationRows.length.toLocaleString('en-US')} FARA principal rows have no termination date reported; absence of a termination date does not mean a registration is currently active.`,
          `${foreignLobby.totalRows.toLocaleString('en-US')} foreign-entity entries appear in Senate lobbying disclosures.`,
        ],
        stats: [
          {
            label: 'FARA principals',
            value: principals.totalRows.toLocaleString('en-US'),
            plainNote: 'Historical and recent records',
            stafferNote: 'Total rows in fara_foreign_principals',
          },
          {
            label: 'FARA registrants',
            value: registrants.totalRows.toLocaleString('en-US'),
            plainNote: 'Registration records in the Justice Department archive',
            stafferNote: 'Total rows in fara_registrants',
          },
          {
            label: 'No termination reported',
            value: noTerminationRows.length.toLocaleString('en-US'),
            plainNote: 'Rows without a termination date',
            scopeNote: 'Not necessarily currently active',
            stafferNote: 'Rows without termination_date in fara_foreign_principals',
          },
          {
            label: 'Foreign LDA ties',
            value: foreignLobby.totalRows.toLocaleString('en-US'),
            plainNote: 'Senate lobbying disclosures',
            stafferNote: 'Total rows in lobbying_foreign_entities',
          },
        ],
        comparisonChart: {
          id: 'foreign-fara-countries',
          title: 'Countries represented in DOJ FARA principal records',
          subtitle: `Top seven countries across ${principals.totalRows.toLocaleString('en-US')} principal records. Includes historical records and rows with no termination date reported.`,
          sourceTable: 'fara_foreign_principals',
          primarySeriesName: 'FARA principals',
          unit: 'count',
          points: makeBars(
            topCountries.map((c) => ({
              label: c.key,
              value: c.count,
              valueLabel: `${c.count.toLocaleString('en-US')} records`,
            }))
          ),
        },
        tables: [
          {
            id: 'foreign-lobby-entities',
            title: 'Foreign entities disclosed in Senate lobbying filings',
            subtitle: `Largest individual contributions in ${foreignLobby.totalRows.toLocaleString('en-US')} disclosure rows. An organization may appear in several filings.`,
            scopeNote: 'DOJ FARA rows without a termination date are not necessarily active; Senate LDA foreign entities reflect filer-reported disclosures.',
            sourceTable: 'lobbying_foreign_entities',
            columns: [
              { key: 'entity', label: 'Foreign organization' },
              { key: 'country', label: 'Country' },
              { key: 'contribution', label: 'Disclosed contribution', align: 'right', mono: true },
              { key: 'ownership', label: 'Ownership share', align: 'right', mono: true },
            ],
            rows,
          },
        ],
      };
    }

    case 'insight-nonprofit-grant-flow': {
      const filings = await read('irs527_form8872', [
        'form_id_number', 'organization_name', 'ein', 'period_begin_date', 'period_end_date',
        'total_sched_a', 'total_sched_b', 'amended_report_indicator',
      ], 90_000);
      // An amendment can cover the same period as an earlier report. Never
      // sum these filings into an organization total without a replacement key.
      const latest = filings.rows.reduce((end, r) => {
        const date = isoDateOrEmpty(r.period_end_date);
        return date > end ? date : end;
      }, '');
      if (!latest) throw new Error('Missing Form 8872 reporting periods');
      const year = latest.slice(0, 4);
      const inYear = filings.rows.filter(r => isoDateOrEmpty(r.period_end_date).startsWith(year));
      const amendments = inYear.filter(r => str(r.amended_report_indicator) === '1').length;
      const orgs = new Set(inYear.map(r => str(r.ein)).filter(Boolean)).size;
      const ranked = inYear.filter(r => str(r.amended_report_indicator) === '0' && r.total_sched_b != null)
        .sort((a, b) => num(b.total_sched_b) - num(a.total_sched_b) ||
          str(a.form_id_number).localeCompare(str(b.form_id_number))).slice(0, 12);
      const rows: DataTableRow[] = ranked.map(r => ({
        id: `form-${str(r.form_id_number)}`,
        cells: {
          org: str(r.organization_name, 'Name unavailable'),
          period: `${fmtDate(r.period_begin_date)} to ${fmtDate(r.period_end_date)}`,
          form: str(r.form_id_number),
          receipts: r.total_sched_a == null ? 'Not reported' : formatUsdCompact(num(r.total_sched_a)),
          spending: formatUsdCompact(num(r.total_sched_b)),
        },
        sortValues: { spending: num(r.total_sched_b), receipts: num(r.total_sched_a) },
      }));
      const reports = inYear.length.toLocaleString('en-US');
      const subtitle = `Reporting periods ending in ${year} through ${latest}. Each bar represents one original report. Amendments are excluded and later corrections may change the amounts.`;
      return {
        ...base,
        updatedDate, releaseId, dataSource: 'live',
        cardHeadline: `${reports} political organization reports for periods ending in ${year}`,
        cardSummary: `${orgs.toLocaleString('en-US')} organizations filed ${reports} IRS Form 8872 reports for periods ending in ${year}, including ${amendments.toLocaleString('en-US')} amendments. Compare receipts and spending by report.`,
        stats: [
          { label: `${year} reports`, value: reports, plainNote: `Periods ending through ${latest}`, stafferNote: 'period_end_date' },
          { label: 'Organizations', value: orgs.toLocaleString('en-US'), plainNote: 'Distinct employer identification numbers', stafferNote: 'Distinct EIN' },
          { label: 'Amendments', value: amendments.toLocaleString('en-US'), plainNote: 'Included in report count, excluded from ranking', stafferNote: 'amended_report_indicator' },
          { label: 'All reporting years', value: filings.totalRows.toLocaleString('en-US'), plainNote: 'Form 8872 reports in the archive', stafferNote: 'irs527_form8872' },
        ],
        comparisonChart: {
          id: 'irs-spending', title: 'Largest reported expenditures by filing', subtitle,
          sourceTable: 'irs527_form8872', primarySeriesName: 'Schedule B expenditures', unit: 'usd',
          points: makeBars(rows.map(r => ({
            label: r.cells.org, meta: `${r.cells.period} · ID ${r.cells.form}`, value: Number(r.sortValues!.spending), valueLabel: r.cells.spending,
          }))),
        },
        tables: [{
          id: 'irs-reports', title: 'Receipts and expenditures by reporting period',
          subtitle: 'Original reports ranked by Schedule B expenditures. Reporting periods vary in length and may overlap. Adding the rows can double-count money.',
          sourceTable: 'irs527_form8872',
          columns: [
            { key: 'org', label: 'Organization' }, { key: 'period', label: 'Period' },
            { key: 'form', label: 'Report ID', mono: true },
            { key: 'receipts', label: 'Receipts', align: 'right', mono: true },
            { key: 'spending', label: 'Expenditures', align: 'right', mono: true },
          ], rows,
        }],
      };
    }

    case 'insight-fec-fara-enforcement': {
      const [matters, convictions] = await Promise.all([
        read('fec_legal_matters', [
          'matter_id', 'native_matter_id', 'matter_type', 'title', 'report_year',
          'final_determination_amount', 'source_url',
        ], 5_000),
        read('lobbying_conviction_disclosures', ['filing_uuid'], 10_000),
      ]);
      const filings = new Set(convictions.rows.map(r => str(r.filing_uuid)).filter(Boolean)).size;
      const summary = summarizeFecMatters(matters.rows);
      const countLabel = summary.matters.length.toLocaleString('en-US');
      const usd = (amount: number) => amount.toLocaleString('en-US', {
        style: 'currency', currency: 'USD', minimumFractionDigits: 0, maximumFractionDigits: 2,
      });
      const total = summary.determinations.length ? usd(summary.total) : 'Unavailable';
      const rows: DataTableRow[] = summary.determinations.map(fine => ({
        id: fine.number,
        cells: {
          matter: fine.number, title: fine.title || 'Not listed',
          year: fine.year || 'Not stated', determination: usd(fine.amount),
        },
        sortValues: { determination: fine.amount },
        cellHrefs: /^https:\/\/www\.fec\.gov\/data\/legal\/administrative-fine\/\d+\/?$/.test(fine.url)
          ? { matter: { url: fine.url, label: `Read administrative fine ${fine.number} at the FEC` } } : undefined,
      }));

      return {
        ...base, updatedDate, releaseId, dataSource: 'live',
        cardHeadline: `${countLabel} distinct FEC legal matters`,
        cardSummary: `${countLabel} Federal Election Commission matters include ${rows.length} administrative fine determinations totaling ${total}. Lobbying filings report convictions separately.`,
        cardStats: [
          { label: 'FEC matters', value: countLabel },
          { label: 'Determinations', value: total },
          { label: 'Lobbying filings', value: filings.toLocaleString('en-US') },
        ],
        stats: [
          {
            label: 'FEC legal matters', value: countLabel,
            plainNote: `Counted once per matter across ${matters.totalRows.toLocaleString('en-US')} source rows`,
            stafferNote: 'Distinct matter_id',
          },
          {
            label: 'Final determinations', value: total,
            plainNote: `${rows.length} administrative fines with a reported amount. Payment amounts are separate.`,
            stafferNote: 'Sum of final_determination_amount once per matter',
          },
          {
            label: 'Lobbying filings', value: filings.toLocaleString('en-US'),
            plainNote: 'Distinct filings with a conviction disclosure',
            stafferNote: 'Distinct filing_uuid',
          },
          {
            label: 'Conviction disclosures', value: convictions.totalRows.toLocaleString('en-US'),
            plainNote: 'A filing can list several entries. A person can appear more than once.',
            stafferNote: 'Total rows in lobbying_conviction_disclosures',
          },
        ],
        comparisonChart: {
          id: 'fec-enforcement-by-type',
          title: 'FEC legal matters by type',
          subtitle: 'Counts cover the matters in this release. The FEC may have additional cases.',
          sourceTable: 'fec_legal_matters', primarySeriesName: 'Matters', unit: 'count',
          points: makeBars(topCounts(summary.matters, 'type').map(t => ({
            label: formatFecMatterLabel(t.key), value: t.count,
          }))),
        },
        tables: [{
          id: 'fec-legal-matters-table',
          title: 'Administrative fines by matter',
          subtitle: 'Final amounts determined by the FEC. Open a matter number for details, including payment status when available.',
          scopeNote: summary.missingOrConflicting
            ? `${summary.missingOrConflicting} fines excluded because amounts are missing or disagree.` : undefined,
          sourceTable: 'fec_legal_matters',
          columns: [
            { key: 'matter', label: 'Matter' },
            { key: 'title', label: 'Case title' },
            { key: 'year', label: 'Report year', mono: true },
            { key: 'determination', label: 'Final determination', align: 'right', mono: true },
          ],
          rows,
        }],
      };
    }

    case 'insight-three-branch-trading': {
      const [execTx, senateTx, houseFilings, courtGifts] = await Promise.all([
        read('executive_disclosure_transactions', [
          'description_raw',
          'transaction_type_raw',
          'transaction_date',
          'amount_raw',
          'notification_over_30_days_raw',
        ], 10_000),
        read('senate_disclosure_transactions', [
          'filing_year',
          'transaction_date',
          'owner',
          'ticker',
          'asset_name',
          'transaction_type',
          'amount_raw',
          'amount_upper_usd',
        ], 10_000),
        count('house_disclosure_filings'),
        count('court_financial_disclosure_gifts'),
      ]);

      const topAssets = topCounts(senateTx.rows, 'ticker', 'Non-Public Asset')
        .filter((a) => a.key !== '--' && a.key !== 'N/A' && a.key !== 'Non-Public Asset')
        .slice(0, 7);

      const dates = (items: Record<string, unknown>[]) =>
        spanOf(items.map(r => isoDateOrEmpty(r.transaction_date)));
      const senateDates = dates(senateTx.rows);
      const execDates = dates(execTx.rows);
      function latestEntries(branch: 'Senate' | 'Executive', data: Record<string, unknown>[]) {
        return data.filter(r => isoDateOrEmpty(r.transaction_date))
          .sort((a, b) => isoDateOrEmpty(b.transaction_date).localeCompare(isoDateOrEmpty(a.transaction_date)))
          .slice(0, 6).map((r, idx): DataTableRow => ({
            id: `${branch}-${idx}`,
            cells: {
              branch, asset: str(r.asset_name || r.description_raw, 'Not listed'),
              ticker: str(r.ticker, 'Not listed'),
              action: str(r.transaction_type || r.transaction_type_raw, 'Not listed'),
              amount: str(r.amount_raw, 'Not listed'), date: fmtDate(r.transaction_date),
            },
          }));
      }
      const combinedRows = [
        ...latestEntries('Senate', senateTx.rows), ...latestEntries('Executive', execTx.rows),
      ].sort((a, b) => b.cells.date.localeCompare(a.cells.date));

      return {
        ...base,
        updatedDate,
        releaseId,
        dataSource: 'live',
        cardHeadline: `${senateTx.totalRows.toLocaleString('en-US')} Senate trades, ${execTx.totalRows} executive trades, and ${formatRowCount(houseFilings.totalRows)} House filings`,
        cardSummary: `Senate transactions cover ${senateDates}. Executive disclosures cover ${execDates}. House filings and judicial gifts are counted separately.`,
        cardStats: [
          { label: 'Senate trades', value: senateTx.totalRows.toLocaleString('en-US') },
          { label: 'Exec trades', value: execTx.totalRows.toLocaleString('en-US') },
          { label: 'Judicial gifts', value: courtGifts.totalRows.toLocaleString('en-US') },
        ],
        stats: [
          {
            label: 'Senate Transactions',
            value: senateTx.totalRows.toLocaleString('en-US'),
            plainNote: senateDates,
            stafferNote: 'Total rows in senate_disclosure_transactions',
          },
          {
            label: 'Executive transactions',
            value: execTx.totalRows.toLocaleString('en-US'),
            plainNote: execDates,
            stafferNote: 'Total rows in executive_disclosure_transactions',
          },
          {
            label: 'House Filings',
            value: houseFilings.totalRows.toLocaleString('en-US'),
            plainNote: 'Member financial reports',
            stafferNote: 'Total rows in house_disclosure_filings',
          },
          {
            label: 'Judicial Gifts',
            value: courtGifts.totalRows.toLocaleString('en-US'),
            plainNote: 'Reported court gifts',
            stafferNote: 'Total rows in court_financial_disclosure_gifts',
          },
        ],
        comparisonChart: {
          id: 'three-branch-top-tickers',
          title: 'Most frequent tickers in Senate disclosures',
          subtitle: `Transactions dated ${senateDates}. Rows without a ticker are excluded from this chart.`,
          primarySeriesName: 'Disclosed Trades',
          unit: 'count',
          points: makeBars(
            topAssets.map((a) => ({
              label: a.key,
              value: a.count,
              valueLabel: `${a.count} trades`,
            }))
          ),
        },
        tables: [
          {
            id: 'three-branch-recent-tx',
            title: 'Latest transactions from each disclosure system',
            subtitle: 'Up to six dated entries per source. A missing ticker does not establish private ownership.',
            sourceTable: 'senate_disclosure_transactions',
            columns: [
              { key: 'branch', label: 'Branch' },
              { key: 'asset', label: 'Asset / Security' },
              { key: 'ticker', label: 'Ticker', mono: true },
              { key: 'action', label: 'Type' },
              { key: 'amount', label: 'Reported Range', align: 'right', mono: true },
              { key: 'date', label: 'Date', mono: true },
            ],
            rows: combinedRows,
          },
        ],
      };
    }

    case 'insight-judicial-recusal': {
      const [disclosures, reimbursements, gifts, panels] = await Promise.all([
        read('court_financial_disclosures', ['financial_disclosure_id', 'year'], 60_000),
        read('court_financial_disclosure_reimbursements', [
          'reimbursement_id', 'financial_disclosure_id', 'source', 'location', 'purpose', 'date_raw', 'redacted',
        ], 60_000),
        count('court_financial_disclosure_gifts'),
        count('court_opinion_cluster_panels'),
      ]);

      const reportYears = new Map(disclosures.rows.map(r => [str(r.financial_disclosure_id), str(r.year)]));
      const linked = reimbursements.rows.map(r => ({
        row: r, year: reportYears.get(str(r.financial_disclosure_id)) || '',
      }));
      const period = spanOf(linked.map(item => item.year));
      const named = linked.filter(({row}) => row.redacted !== true && str(row.source));
      const excluded = linked.length - named.length;
      const topSponsors = topCounts(named.map(item => item.row), 'source').slice(0, 7);
      const rows: DataTableRow[] = named
        .sort((a, b) => b.year.localeCompare(a.year) || num(b.row.reimbursement_id) - num(a.row.reimbursement_id))
        .slice(0, 12)
        .map(({row: r, year}) => ({
          id: `judge-reimb-${str(r.reimbursement_id)}`,
          cells: {
            sponsor: str(r.source), year: year || 'Unknown',
            location: str(r.location, 'Not listed'), purpose: str(r.purpose, 'Not listed'),
            date: str(r.date_raw, 'Not listed'),
          },
        }));
      return {
        ...base,
        updatedDate,
        releaseId,
        dataSource: 'live',
        cardHeadline: `${formatRowCount(disclosures.totalRows)} judicial disclosures and ${formatRowCount(reimbursements.totalRows)} reimbursement entries`,
        cardSummary: `Judges reported ${reimbursements.totalRows.toLocaleString('en-US')} reimbursements in disclosure years ${period}. A filing can include multiple entries for a single trip.`,
        cardStats: [
          { label: 'Judge filings', value: formatRowCount(disclosures.totalRows) },
          { label: 'Reimbursements', value: formatRowCount(reimbursements.totalRows) },
          { label: 'Panel seats', value: formatRowCount(panels.totalRows) },
        ],
        stats: [
          {
            label: 'Judge Disclosures',
            value: disclosures.totalRows.toLocaleString('en-US'),
            plainNote: 'Annual judicial filings',
            stafferNote: 'Total rows in court_financial_disclosures',
          },
          {
            label: 'Reimbursement entries',
            value: reimbursements.totalRows.toLocaleString('en-US'),
            plainNote: `Disclosure years ${period}`,
            stafferNote: 'Total rows in court_financial_disclosure_reimbursements',
          },
          {
            label: 'Reported Gifts',
            value: gifts.totalRows.toLocaleString('en-US'),
            plainNote: 'Disclosed judicial gifts',
            stafferNote: 'Total rows in court_financial_disclosure_gifts',
          },
          {
            label: 'Panel Assignments',
            value: panels.totalRows.toLocaleString('en-US'),
            plainNote: 'Opinion panel records',
            stafferNote: 'Total rows in court_opinion_cluster_panels',
          },
        ],
        comparisonChart: {
          id: 'judicial-travel-sponsors',
          title: 'Most frequently named reimbursement sources',
          subtitle: `Grouped by source name as filed. Excludes ${excluded.toLocaleString('en-US')} blank or redacted entries. Spelling variations can appear separately.`,
          primarySeriesName: 'Reimbursements',
          unit: 'count',
          points: makeBars(
            topSponsors.map((s) => ({
              label: s.key,
              value: s.count,
              valueLabel: `${s.count} entries`,
            }))
          ),
        },
        tables: [
          {
            id: 'judicial-reimbursements-table',
            title: 'Reimbursements by disclosure year',
            subtitle: 'Latest available reports first. The date field preserves the wording and any errors in the source.',
            sourceTable: 'court_financial_disclosure_reimbursements',
            columns: [
              { key: 'sponsor', label: 'Funding source' },
              { key: 'year', label: 'Report year', mono: true },
              { key: 'location', label: 'Location' },
              { key: 'purpose', label: 'Stated Purpose' },
              { key: 'date', label: 'Date / Period', mono: true },
            ],
            rows,
          },
        ],
      };
    }

    case 'insight-bill-diffs': {
      const [diffs, saps] = await Promise.all([
        read('section_diffs',
          [
            'bill_id',
            'from_version_code',
            'to_version_code',
            'from_version_date',
            'to_version_date',
            'added_count',
            'removed_count',
            'modified_count',
          ], 100_000),
        count('administration_policy_statements'),
      ]);

      const largestDiffs = [...diffs.rows]
        .map((r) => {
          const fromDate = isoDateOrEmpty(r.from_version_date);
          const toDate = isoDateOrEmpty(r.to_version_date);
          const dateLabel =
            fromDate && toDate
              ? `${fromDate} to ${toDate}`
              : toDate || fromDate || 'Undated';
          return {
            billId: str(r.bill_id, 'Bill'),
            transition: `${str(r.from_version_code, 'v1')} -> ${str(r.to_version_code, 'v2')}`,
            added: num(r.added_count),
            removed: num(r.removed_count),
            modified: num(r.modified_count),
            totalChurn:
              num(r.added_count) + num(r.removed_count) + num(r.modified_count),
            date: dateLabel,
            sortDate: toDate || fromDate,
          };
        })
        .sort((a, b) => b.totalChurn - a.totalChurn)
        .slice(0, 12);

      const latestVersionDate = diffs.rows.reduce((max, r) => {
        const d = isoDateOrEmpty(r.to_version_date) || isoDateOrEmpty(r.from_version_date);
        return d > max ? d : max;
      }, '');

      const rows: DataTableRow[] = largestDiffs.map((d, idx) => ({
        id: `diff-${idx}`,
        cells: {
          bill: d.billId,
          transition: d.transition,
          added: `+${d.added.toLocaleString('en-US')}`,
          modified: d.modified.toLocaleString('en-US'),
          removed: `-${d.removed.toLocaleString('en-US')}`,
          date: d.date,
        },
        sortValues: {
          added: d.added,
          modified: d.modified,
          removed: d.removed,
          date: d.sortDate,
        },
      }));

      const billCount = new Set(diffs.rows.map(row => str(row.bill_id)).filter(Boolean)).size;
      const diffScopeLabel = `across all ${diffs.totalRows.toLocaleString('en-US')} version comparisons in this release`;

      return {
        ...base,
        updatedDate,
        releaseId,
        dataSource: 'live',
        cardHeadline: `${diffs.totalRows.toLocaleString('en-US')} bill version comparisons and ${saps.totalRows.toLocaleString('en-US')} policy statements`,
        cardSummary: `Compare ${diffs.totalRows.toLocaleString('en-US')} pairs of bill versions across ${billCount.toLocaleString('en-US')} bills. Each comparison counts sections added, removed or edited.`,
        cardStats: [
          { label: 'Version comparisons', value: formatRowCount(diffs.totalRows) },
          { label: 'Policy statements', value: formatRowCount(saps.totalRows) },
          { label: 'Top bill churn', value: (largestDiffs[0]?.totalChurn ?? 0).toLocaleString('en-US') },
        ],
        whyItMatters: `Section-by-section diffs measure exact additions, edits, and deletions between consecutive congressional bill versions.`,
        takeaways: [
          `${diffs.totalRows.toLocaleString('en-US')} version-to-version legislative section diffs are indexed in section_diffs.`,
          `Largest rewrite ${diffScopeLabel}: ${largestDiffs[0]?.billId ?? 'Top bill'} (${(largestDiffs[0]?.totalChurn ?? 0).toLocaleString('en-US')} sections in ${largestDiffs[0]?.transition ?? 'transition'}).`,
          `${saps.totalRows.toLocaleString('en-US')} White House Statements of Administration Policy are indexed in administration_policy_statements.`,
        ],
        stats: [
          {
            label: 'Version comparisons',
            value: diffs.totalRows.toLocaleString('en-US'),
            plainNote: `Across ${billCount.toLocaleString('en-US')} distinct bills`,
            stafferNote: 'Total rows in section_diffs',
          },
          {
            label: 'Policy statements',
            value: saps.totalRows.toLocaleString('en-US'),
            plainNote: 'White House Statements of Administration Policy, counted separately',
            stafferNote: 'Total rows in administration_policy_statements',
          },
          {
            label: 'Largest rewrite',
            value: largestDiffs[0]?.billId ?? 'Listed',
            plainNote: `${(largestDiffs[0]?.totalChurn ?? 0).toLocaleString('en-US')} sections changed`,
            scopeNote: 'All version pairs in the release',
            stafferNote: 'Highest added+modified+removed in section_diffs',
          },
          {
            label: 'Latest version date',
            value: latestVersionDate || 'Undated',
            plainNote: 'Most recent dated bill printing',
            stafferNote: 'Max to_version_date in section_diffs',
          },
        ],
        comparisonChart: {
          id: 'bill-diffs-churn',
          title: 'Bill version pairs with the most section changes',
          subtitle: `Total sections added, modified, or removed ${diffScopeLabel}.`,
          sourceTable: 'section_diffs',
          primarySeriesName: 'Sections changed',
          unit: 'count',
          points: makeBars(
            largestDiffs.slice(0, 7).map((d) => ({
              label: d.billId,
              value: d.totalChurn,
              valueLabel: `${d.totalChurn.toLocaleString('en-US')} sections`,
              meta: d.transition,
            }))
          ),
        },
        tables: [
          {
            id: 'bill-diffs-table',
            title: 'Largest bill text transitions',
            subtitle: `Ranked by total sections changed ${diffScopeLabel}.`,
            sourceTable: 'section_diffs',
            columns: [
              { key: 'bill', label: 'Bill ID', mono: true, officialIdType: 'bill' },
              { key: 'transition', label: 'Version transition', mono: true },
              { key: 'added', label: 'Added', align: 'right', mono: true },
              { key: 'modified', label: 'Modified', align: 'right', mono: true },
              { key: 'removed', label: 'Removed', align: 'right', mono: true },
              { key: 'date', label: 'Version dates', mono: true },
            ],
            rows,
          },
        ],
      };
    }

    case 'insight-exec-leg-friction': {
      const [eos, saps] = await Promise.all([
        read('executive_order_observations',
          [
            'executive_order_number',
            'document_number',
            'publication_date',
            'signing_date',
            'title',
            'president_name',
          ],
          5_000
        ),
        count('administration_policy_statements'),
      ]);

      const distinctEoNumbers = new Set(
        eos.rows.map((r) => str(r.executive_order_number)).filter(Boolean)
      ).size;

      const byPresident = topCounts(eos.rows, 'president_name', 'Unspecified').slice(0, 7);
      const recentEos = [...eos.rows]
        .filter((r) => str(r.title) || str(r.executive_order_number))
        .sort((a, b) => {
          const da = isoDateOrEmpty(a.signing_date);
          const db = isoDateOrEmpty(b.signing_date);
          if (da !== db) return db.localeCompare(da);
          const numDiff = num(b.executive_order_number) - num(a.executive_order_number);
          if (numDiff !== 0) return numDiff;
          return isoDateOrEmpty(b.publication_date).localeCompare(
            isoDateOrEmpty(a.publication_date)
          );
        })
        .slice(0, 15);

      const rows: DataTableRow[] = recentEos.map((r, idx) => {
        const eoNum = str(r.executive_order_number);
        const docNum = str(r.document_number);
        const frUrl = docNum
          ? `https://www.federalregister.gov/d/${encodeURIComponent(docNum)}`
          : composeOfficialSourceLink(eoNum ? `EO ${eoNum}` : '', 'Executive Order')?.url;
        const cellHrefs: NonNullable<DataTableRow['cellHrefs']> = {};
        if (frUrl) {
          const label = eoNum
            ? `Open Executive Order ${eoNum} on FederalRegister.gov`
            : `Open Federal Register document ${docNum}`;
          cellHrefs.eo = { url: frUrl, label };
          cellHrefs.title = { url: frUrl, label };
        }
        const cellDestinations: NonNullable<DataTableRow['cellDestinations']> = {};
        if (eoNum) {
          cellDestinations.eo = {
            kind: 'archetype',
            archetype: 'executive-order',
            key: eoNum,
          };
          cellDestinations.title = {
            kind: 'archetype',
            archetype: 'executive-order',
            key: eoNum,
          };
        }
        const signed = isoDateOrEmpty(r.signing_date);
        const published = isoDateOrEmpty(r.publication_date);
        return {
          id: `eo-${eoNum || docNum || idx}`,
          cells: {
            eo: eoNum ? `EO ${eoNum}` : docNum || 'Unnumbered',
            title: clip(str(r.title, 'Executive order'), 58),
            president: str(r.president_name, 'Not listed'),
            signed: signed || 'Undated',
            published: published || 'Undated',
          },
          cellDestinations:
            Object.keys(cellDestinations).length > 0 ? cellDestinations : undefined,
          cellHrefs:
            Object.keys(cellDestinations).length === 0 && Object.keys(cellHrefs).length > 0
              ? cellHrefs
              : undefined,
          sortValues: {
            eo: num(r.executive_order_number),
            signed,
            published,
          },
        };
      });

      const latestEo = recentEos[0];
      const latestEoNum = str(latestEo?.executive_order_number);
      const latestSigned = isoDateOrEmpty(latestEo?.signing_date);
      const latestPub = isoDateOrEmpty(latestEo?.publication_date);
      const latestEoSummary = latestEoNum
        ? `EO ${latestEoNum}${latestSigned ? ` (signed ${latestSigned}${latestPub ? `, published ${latestPub}` : ''})` : ''}`
        : latestSigned || 'Available in table';

      return {
        ...base,
        updatedDate,
        releaseId,
        dataSource: 'live',
        cardHeadline: `${distinctEoNumbers.toLocaleString('en-US')} distinct executive orders (${eos.totalRows.toLocaleString('en-US')} observations) and ${saps.totalRows.toLocaleString('en-US')} SAPs`,
        cardSummary: `Browse ${distinctEoNumbers.toLocaleString('en-US')} executive orders by signing date and read the White House position on selected bills.`,
        cardStats: [
          { label: 'Distinct EOs', value: distinctEoNumbers.toLocaleString('en-US') },
          { label: 'Policy statements', value: saps.totalRows.toLocaleString('en-US') },
          { label: 'Latest EO', value: latestEoNum ? `EO ${latestEoNum}` : 'Listed' },
        ],
        whyItMatters: `Executive orders and formal White House Statements of Administration Policy document presidential directives and positions on pending bills.`,
        takeaways: [
          `${distinctEoNumbers.toLocaleString('en-US')} distinct executive order numbers across ${eos.totalRows.toLocaleString('en-US')} observation rows in executive_order_observations.`,
          `Most recent dated order: ${latestEoSummary}.`,
          `${saps.totalRows.toLocaleString('en-US')} White House Statements of Administration Policy are indexed in administration_policy_statements.`,
        ],
        stats: [
          {
            label: 'Distinct executive orders',
            value: distinctEoNumbers.toLocaleString('en-US'),
            plainNote: `${eos.totalRows.toLocaleString('en-US')} observation rows in release`,
            stafferNote: 'Distinct executive_order_number in executive_order_observations',
          },
          {
            label: 'White House SAPs',
            value: saps.totalRows.toLocaleString('en-US'),
            plainNote: 'Statements of Administration Policy',
            stafferNote: 'Total rows in administration_policy_statements',
          },
          {
            label: 'Latest order signed',
            value: latestSigned || 'Undated',
            plainNote: latestEoNum ? `EO ${latestEoNum}` : 'Most recent signed EO',
            scopeNote: latestPub ? `Published ${latestPub}` : undefined,
            stafferNote: 'Max signing_date in executive_order_observations',
          },
          {
            label: 'Presidents covered',
            value: String(byPresident.length),
            plainNote: 'Administrations in archive',
            stafferNote: 'Distinct president_name values in executive_order_observations',
          },
        ],
        comparisonChart: {
          id: 'exec-orders-by-president',
          title: 'Executive order observations by president',
          subtitle: `Counts across all ${eos.totalRows.toLocaleString('en-US')} rows in executive_order_observations.`,
          sourceTable: 'executive_order_observations',
          primarySeriesName: 'Observations',
          unit: 'count',
          points: makeBars(
            byPresident.map((p) => ({
              label: p.key,
              value: p.count,
              valueLabel: `${p.count.toLocaleString('en-US')} rows`,
            }))
          ),
        },
        tables: [
          {
            id: 'exec-recent-orders',
            title: 'Most recent executive orders',
            subtitle: `Sorted by signing date descending (undated rows last) across all ${eos.totalRows.toLocaleString('en-US')} observations.`,
            sourceTable: 'executive_order_observations',
            columns: [
              { key: 'eo', label: 'Order #', mono: true, officialIdType: 'eo' },
              { key: 'title', label: 'Executive order title' },
              { key: 'president', label: 'President' },
              { key: 'signed', label: 'Signed', mono: true },
              { key: 'published', label: 'Published', mono: true },
            ],
            rows,
          },
        ],
      };
    }

    case 'insight-loper-bright-risk': {
      const [cfrRefs, cfrSections, dockets] = await Promise.all([
        read('federal_register_cfr_references', ['title', 'publication_date'], 400_000),
        count('cfr_sections'),
        read('court_dockets', [
          'case_name',
          'court',
          'docket_number',
          'date_filed',
          'nature_of_suit',
        ], 30_000),
      ]);

      const byCfrTitle = topCounts(cfrRefs.rows, 'title', '').slice(0, 7);
      const dates = spanOf(cfrRefs.rows.map(r => isoDateOrEmpty(r.publication_date)));
      const tableSource = dockets.rows
        .filter(r => /\b(?:APA|administrative procedures? act|review (?:or appeal )?of agency)\b/i.test(str(r.nature_of_suit)))
        .sort((a, b) => isoDateOrEmpty(b.date_filed).localeCompare(isoDateOrEmpty(a.date_filed)))
        .slice(0, 12);

      const rows: DataTableRow[] = tableSource.map((r, idx) => ({
        id: `loper-${idx}`,
        cells: {
          caseName: str(r.case_name, 'Federal Court Case'),
          court: str(r.court, 'Federal Court'),
          docket: str(r.docket_number, 'N/A'),
          filed: fmtDate(r.date_filed),
          suit: str(r.nature_of_suit),
        },
      }));

      return {
        ...base,
        updatedDate,
        releaseId,
        dataSource: 'live',
        cardHeadline: `${formatRowCount(cfrSections.totalRows)} CFR sections and ${formatRowCount(cfrRefs.totalRows)} Federal Register citations`,
        cardSummary: `Federal Register documents cited the Code of Federal Regulations ${cfrRefs.totalRows.toLocaleString('en-US')} times from ${dates}. The court records below form a separate collection.`,
        cardStats: [
          { label: 'CFR sections', value: formatRowCount(cfrSections.totalRows) },
          { label: 'FR citations', value: formatRowCount(cfrRefs.totalRows) },
          { label: 'Court dockets', value: formatRowCount(dockets.totalRows) },
        ],
        stats: [
          {
            label: 'CFR sections',
            value: cfrSections.totalRows.toLocaleString('en-US'),
            plainNote: 'Codified agency rules',
            stafferNote: 'Total rows in cfr_sections',
          },
          {
            label: 'Federal Register citations',
            value: cfrRefs.totalRows.toLocaleString('en-US'),
            plainNote: 'References to CFR titles',
            stafferNote: 'Total rows in federal_register_cfr_references',
          },
          {
            label: 'Court dockets',
            value: dockets.totalRows.toLocaleString('en-US'),
            plainNote: 'Selected federal cases in catalog',
            scopeNote: 'Subset indexed in court_dockets',
            stafferNote: 'Total rows in court_dockets',
          },
          {
            label: 'Most cited title',
            value: byCfrTitle.length ? `Title ${byCfrTitle[0].key}` : 'Unavailable',
            plainNote: `${(byCfrTitle[0]?.count ?? 0).toLocaleString('en-US')} references`,
            stafferNote: 'Top CFR title in recent Federal Register citations',
          },
        ],
        comparisonChart: {
          id: 'loper-cfr-titles',
          title: 'Most frequently cited Code of Federal Regulations titles',
          subtitle: `The seven most cited titles across ${cfrRefs.totalRows.toLocaleString('en-US')} references, ${dates}. One document can cite several titles or parts.`,
          sourceTable: 'federal_register_cfr_references',
          primarySeriesName: 'FR citations',
          unit: 'count',
          points: makeBars(
            byCfrTitle.map((t) => ({
              label: `CFR Title ${t.key}`,
              value: t.count,
              valueLabel: `${t.count.toLocaleString('en-US')} citations`,
            }))
          ),
        },
        tables: [
          {
            id: 'loper-admin-dockets',
            title: 'Recent dockets classified as administrative review',
            subtitle: `The court’s nature-of-suit field mentions administrative procedure or agency review. Sorted by filing date within ${dockets.totalRows.toLocaleString('en-US')} selected dockets.`,
            scopeNote: 'The docket classification alone does not identify a challenged regulation or the outcome.',
            sourceTable: 'court_dockets',
            columns: [
              { key: 'caseName', label: 'Case name' },
              { key: 'court', label: 'Court', mono: true },
              { key: 'docket', label: 'Docket #', mono: true },
              { key: 'filed', label: 'Date filed', mono: true },
              { key: 'suit', label: 'Nature of suit' },
            ],
            rows,
          },
        ],
      };
    }

    case 'insight-telecom-independent': {
      const [fcc, frDockets] = await Promise.all([
        read('fcc_filings',
          [
            'id_submission',
            'proceedings',
            'filers',
            'bureaus',
            'submission_type',
            'date_received',
            'filing_status',
          ], 50_000),
        count('federal_register_docket_candidates'),
      ]);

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
          filer: str(
            firstFiler.name || firstProc.description_display || firstProc.description,
            'FCC Filing'
          ),
          bureau: str(firstBureau.name || firstProc.bureau_name, 'FCC Bureau'),
          subType: str(r.submission_type, 'Filing'),
          date: fmtDate(r.date_received),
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
        if (procTotal && procTotal > 1) {
          cellSubtext.proceeding = `${procTotal.toLocaleString('en-US')} filings`;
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
          cellSubtext: Object.keys(cellSubtext).length > 0 ? cellSubtext : undefined,
        };
      });

      const fccScopeLabel = `across all ${fcc.totalRows.toLocaleString('en-US')} filings in this release`;

      return {
        ...base,
        updatedDate,
        releaseId,
        dataSource: 'live',
        cardHeadline: `${fcc.totalRows.toLocaleString('en-US')} FCC ECFS filings & ${formatRowCount(frDockets.totalRows)} possible Federal Register docket links`,
        cardSummary: `${fcc.totalRows.toLocaleString('en-US')} FCC filings reference ${submissionsByProceeding.size.toLocaleString('en-US')} proceedings. One filing can name more than one proceeding.`,
        cardStats: [
          { label: 'FCC Filings', value: formatRowCount(fcc.totalRows) },
          { label: 'FR Dockets', value: formatRowCount(frDockets.totalRows) },
          { label: 'Top Bureau', value: clip(byBureau[0]?.key ?? 'FCC', 20) },
        ],
        whyItMatters: `Independent commissions like the FCC run their own electronic comment and proceeding systems outside executive rulemaking portals, making direct ECFS docket tracking essential for telecom and broadband oversight.`,
        takeaways: [
          `${fcc.totalRows.toLocaleString('en-US')} FCC ECFS filings are indexed in this release, with latest receipts dated ${recentFcc[0]?.date ?? 'Undated'}.`,
          `${byBureau[0]?.key ?? 'Top FCC bureau'} leads filing volume with ${(byBureau[0]?.count ?? 0).toLocaleString('en-US')} submissions ${fccScopeLabel}.`,
          `${frDockets.totalRows.toLocaleString('en-US')} Federal Register docket candidates link regulatory notices across independent and executive agencies.`,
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
            value: frDockets.totalRows.toLocaleString('en-US'),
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
          title: 'FCC Proceeding Filings by Bureau',
          subtitle: `Top seven labels ${fccScopeLabel}. Each filing counts once under its first listed bureau or the bureau of its first proceeding.`,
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
              { key: 'proceeding', label: 'Proceeding', mono: true, officialIdType: 'fcc-proceeding' },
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

    case 'insight-gao-oversight': {
      const [recs, reports] = await Promise.all([
        read('gao_recommendations',
          [
            'publication_number',
            'publication_title',
            'publication_date',
            'agency',
            'status',
            'listed_open',
            'priority',
          ],
          10_000
        ),
        count('gao_reports'),
      ]);

      const openRecs = recs.rows.filter((r) => r.listed_open === true);
      const priorityOpenRecs = openRecs.filter((r) =>
        /priority|yes|true/i.test(str(r.priority))
      );
      const openAgencySet = new Set(
        openRecs.map((r) => str(r.agency)).filter(Boolean)
      );
      const openReportSet = new Set(
        openRecs.map((r) => str(r.publication_number)).filter(Boolean)
      );
      const byAgency = topCounts(openRecs, 'agency', 'Unspecified agency').slice(0, 7);

      const recentOpen = [...openRecs]
        .sort((a, b) =>
          isoDateOrEmpty(b.publication_date).localeCompare(
            isoDateOrEmpty(a.publication_date)
          )
        )
        .slice(0, 15);

      const rows: DataTableRow[] = recentOpen.map((r, idx) => {
        const pubNum = str(r.publication_number, 'GAO');
        const gaoLink = composeOfficialSourceLink(pubNum, 'gaoReport');
        const cellHrefs: NonNullable<DataTableRow['cellHrefs']> = {};
        if (gaoLink) {
          cellHrefs.reportNum = { url: gaoLink.url, label: gaoLink.label };
          cellHrefs.title = { url: gaoLink.url, label: gaoLink.label };
        }
        return {
          id: `gao-${pubNum}-${idx}`,
          cells: {
            reportNum: pubNum,
            title: clip(str(r.publication_title, 'GAO audit report'), 60),
            agency: clip(str(r.agency, 'Federal agency'), 34),
            status: str(r.status, 'Open'),
            published: fmtDate(r.publication_date),
          },
          cellHrefs: Object.keys(cellHrefs).length > 0 ? cellHrefs : undefined,
        };
      });

      const recsScope = `of ${recs.totalRows.toLocaleString('en-US')} tracked recommendations`;

      return {
        ...base,
        updatedDate,
        releaseId,
        dataSource: 'live',
        cardHeadline: `${openRecs.length.toLocaleString('en-US')} open GAO recommendations across ${openAgencySet.size.toLocaleString('en-US')} agencies`,
        cardSummary: `${openRecs.length.toLocaleString('en-US')} recommendations listed as open across ${openReportSet.size.toLocaleString('en-US')} GAO reports, alongside ${reports.totalRows.toLocaleString('en-US')} published GAO reports.`,
        cardStats: [
          {
            label: 'Open recommendations',
            value: openRecs.length.toLocaleString('en-US'),
            tone: 'alert',
          },
          { label: 'Agencies with open items', value: openAgencySet.size.toLocaleString('en-US') },
          { label: 'GAO reports', value: formatRowCount(reports.totalRows) },
        ],
        whyItMatters: `Recommendations listed as open track unresolved GAO audit items separately from the full historical GAO report archive.`,
        takeaways: [
          `${openRecs.length.toLocaleString('en-US')} ${recsScope} are listed as open across ${openAgencySet.size.toLocaleString('en-US')} agencies and ${openReportSet.size.toLocaleString('en-US')} reports (${priorityOpenRecs.length.toLocaleString('en-US')} priority).`,
          `${byAgency[0]?.key ?? 'Leading agency'} has the highest open count (${(byAgency[0]?.count ?? 0).toLocaleString('en-US')} open recommendations).`,
          `The separate GAO reports archive holds ${reports.totalRows.toLocaleString('en-US')} published audit reports.`,
        ],
        stats: [
          {
            label: 'Open recommendations',
            value: openRecs.length.toLocaleString('en-US'),
            plainNote: `${openAgencySet.size.toLocaleString('en-US')} agencies · ${openReportSet.size.toLocaleString('en-US')} reports`,
            scopeNote: 'Items listed as open by GAO',
            stafferNote: 'Rows where listed_open === true in gao_recommendations',
          },
          {
            label: 'Priority open items',
            value: priorityOpenRecs.length.toLocaleString('en-US'),
            plainNote: 'High-priority open GAO items',
            stafferNote: 'listed_open=true and priority flagged in gao_recommendations',
          },
          {
            label: 'Tracked recommendations',
            value: recs.totalRows.toLocaleString('en-US'),
            plainNote: 'All tracked GAO recommendations',
            stafferNote: 'Total rows in gao_recommendations',
          },
          {
            label: 'Published GAO reports',
            value: reports.totalRows.toLocaleString('en-US'),
            plainNote: 'Separate GAO report archive',
            stafferNote: 'Total rows in gao_reports',
          },
        ],
        comparisonChart: {
          id: 'gao-open-by-agency',
          title: 'Agencies with the most open GAO recommendations',
          subtitle: `Recommendations listed as open (${openRecs.length.toLocaleString('en-US')} open across ${openAgencySet.size.toLocaleString('en-US')} agencies and ${openReportSet.size.toLocaleString('en-US')} reports).`,
          sourceTable: 'gao_recommendations',
          primarySeriesName: 'Open recommendations',
          unit: 'count',
          points: makeBars(
            byAgency.map((a) => ({
              label: a.key,
              value: a.count,
              valueLabel: `${a.count.toLocaleString('en-US')} open`,
            }))
          ),
        },
        tables: [
          {
            id: 'gao-open-recommendations-table',
            title: 'Recent open GAO recommendations',
            subtitle: `Recommendations listed as open (${openRecs.length.toLocaleString('en-US')} across ${openReportSet.size.toLocaleString('en-US')} reports), linked to GAO.gov.`,
            sourceTable: 'gao_recommendations',
            columns: [
              { key: 'reportNum', label: 'GAO #', mono: true, officialIdType: 'gao' },
              { key: 'title', label: 'Audit report title' },
              { key: 'agency', label: 'Target agency' },
              { key: 'status', label: 'Status' },
              { key: 'published', label: 'Published', mono: true },
            ],
            rows,
          },
        ],
      };
    }

    case 'insight-provider-integrity': {
      const [openPayments, exclusions, hospReports] = await Promise.all([
        preview('cms_open_payments_summaries', [
          'program_year',
          'name',
          'recipient_type',
          'state',
          'general_amount_usd',
        ]),
        count('sam_exclusion_observations'),
        read('hospital_cost_reports',
          ['ccn', 'cohort_year', 'fiscal_end'],
          5_000
        ),
      ]);

      const cohortYears = Array.from(
        new Set(
          hospReports.rows
            .map((r) => num(r.cohort_year))
            .filter((y) => y >= 1990 && y <= 2100)
        )
      ).sort((a, b) => a - b);
      const cohortLabel =
        cohortYears.length === 1
          ? `${cohortYears[0]} cohort`
          : cohortYears.length > 1
            ? `${cohortYears[0]}-${cohortYears[cohortYears.length - 1]} cohorts`
            : 'Historical cohort';

      const topRecipients = [...openPayments.rows]
        .filter((r) => str(r.name) && num(r.general_amount_usd) > 0)
        .sort((a, b) => num(b.general_amount_usd) - num(a.general_amount_usd))
        .slice(0, 12);
      const byState = topCounts(openPayments.rows, 'state', 'Not listed').slice(0, 7);

      const rows: DataTableRow[] = topRecipients.map((r, idx) => ({
        id: `op-${idx}`,
        cells: {
          recipient: str(r.name),
          type: str(r.recipient_type, 'Not listed'),
          state: str(r.state, 'Not listed'),
          year: str(r.program_year, 'Unknown'),
          amount: formatUsdCompact(num(r.general_amount_usd)),
        },
        sortValues: {
          amount: num(r.general_amount_usd),
        },
      }));

      return {
        ...base,
        updatedDate,
        releaseId,
        dataSource: 'live',
        cardHeadline: `${formatRowCount(openPayments.totalRows)} Open Payments summary rows and ${hospReports.totalRows.toLocaleString('en-US')} hospital cost reports (${cohortLabel})`,
        cardSummary: `Preview CMS general payment summaries alongside hospital cost reports (${cohortLabel}). The separate federal exclusion count does not identify any recipient shown here.`,
        cardStats: [
          { label: 'Summary rows', value: formatRowCount(openPayments.totalRows) },
          { label: 'SAM exclusions', value: formatRowCount(exclusions.totalRows), tone: 'alert' },
          { label: `Hospital reports (${cohortLabel})`, value: hospReports.totalRows.toLocaleString('en-US') },
        ],
        whyItMatters: `CMS Open Payments recipient summary rows, SAM.gov federal exclusion records, and CMS hospital cost reports indexed in separate federal tables.`,
        takeaways: [
          `${openPayments.totalRows.toLocaleString('en-US')} CMS Open Payments summary rows (not raw individual payment transactions) are indexed in cms_open_payments_summaries.`,
          `${exclusions.totalRows.toLocaleString('en-US')} SAM.gov exclusion observations are indexed in sam_exclusion_observations.`,
          `${hospReports.totalRows.toLocaleString('en-US')} CMS hospital cost reports cover the ${cohortLabel} in hospital_cost_reports.`,
        ],
        stats: [
          {
            label: 'Open Payments summary rows',
            value: openPayments.totalRows.toLocaleString('en-US'),
            plainNote: 'Summary rows (not raw payments)',
            stafferNote: 'Total rows in cms_open_payments_summaries',
          },
          {
            label: 'SAM exclusions',
            value: exclusions.totalRows.toLocaleString('en-US'),
            plainNote: 'Exclusion observations',
            stafferNote: 'Total rows in sam_exclusion_observations',
          },
          {
            label: 'Hospital cost reports',
            value: hospReports.totalRows.toLocaleString('en-US'),
            plainNote: `${cohortLabel}`,
            stafferNote: 'Total rows and cohort_year in hospital_cost_reports',
          },
          {
            label: 'Top sampled summary',
            value: topRecipients.length ? formatUsdCompact(num(topRecipients[0].general_amount_usd)) : 'Unavailable',
            plainNote: str(topRecipients[0]?.name, 'No positive amounts in preview'),
            scopeNote: openPayments.scope,
            stafferNote: 'Max general_amount_usd in sampled row group',
          },
        ],
        comparisonChart: {
          id: 'provider-payments-by-state',
          title: 'CMS Open Payments summary rows by state (sampled)',
          subtitle: `${openPayments.scope}. This selection is neither random nor representative of national payment patterns.`,
          sourceTable: 'cms_open_payments_summaries',
          primarySeriesName: 'Summary rows',
          unit: 'count',
          points: makeBars(
            byState.map((s) => ({
              label: s.key,
              value: s.count,
              valueLabel: `${s.count.toLocaleString('en-US')} rows`,
            }))
          ),
        },
        tables: [
          {
            id: 'provider-open-payments-table',
            title: 'Top sampled CMS Open Payments summary rows',
            subtitle: `Highest general payment amounts in this preview. A summary can combine several payments.`,
            scopeNote: openPayments.scope,
            sourceTable: 'cms_open_payments_summaries',
            columns: [
              { key: 'recipient', label: 'Recipient' },
              { key: 'type', label: 'Recipient type' },
              { key: 'state', label: 'State', mono: true },
              { key: 'year', label: 'Program year', mono: true },
              { key: 'amount', label: 'General payments', align: 'right', mono: true },
            ],
            rows,
          },
        ],
      };
    }

    case 'insight-judiciary-precedent': {
      const [scdbCases, justiceVotes, dockets] = await Promise.all([
        read('scdb_cases', [
          'term',
          'chief',
          'case_name',
          'date_decision',
          'maj_votes',
          'min_votes',
          'split_vote',
          'precedent_alteration',
          'us_cite',
        ], 60_000),
        count('scdb_justice_votes'),
        count('court_dockets'),
      ]);

      const recentCases = [...scdbCases.rows]
        .filter((r) => str(r.case_name))
        .sort(
          (a, b) =>
            num(b.term) - num(a.term) ||
            isoDateOrEmpty(b.date_decision).localeCompare(
              isoDateOrEmpty(a.date_decision)
            )
        );
      const byChief = topCounts(scdbCases.rows, 'chief', '');
      const terms = spanOf(scdbCases.rows.map(r => str(r.term)));
      const alterations = scdbCases.rows.filter((r) => num(r.precedent_alteration) === 1).length;

      const rows: DataTableRow[] = recentCases.slice(0, 12).map((r, idx) => ({
        id: `scdb-${idx}`,
        cells: {
          caseName: str(r.case_name, 'Supreme Court decision'),
          term: str(r.term, 'Listed'),
          vote: `${num(r.maj_votes)}-${num(r.min_votes)}`,
          cite: str(r.us_cite, fmtDate(r.date_decision)),
          precedent: r.precedent_alteration == null ? 'Unknown' : num(r.precedent_alteration) === 1 ? 'Yes' : 'No',
        },
        sortValues: {
          term: num(r.term),
        },
      }));

      return {
        ...base,
        updatedDate,
        releaseId,
        dataSource: 'live',
        cardHeadline: `${scdbCases.totalRows.toLocaleString('en-US')} Supreme Court decisions and ${formatRowCount(justiceVotes.totalRows)} justice votes`,
        cardSummary: `The Supreme Court Database covers ${scdbCases.totalRows.toLocaleString('en-US')} decisions from the ${terms} terms. It flags ${alterations.toLocaleString('en-US')} decisions as altering precedent.`,
        cardStats: [
          { label: 'SCOTUS cases', value: scdbCases.totalRows.toLocaleString('en-US') },
          { label: 'Justice votes', value: justiceVotes.totalRows.toLocaleString('en-US') },
          { label: 'Lower dockets', value: formatRowCount(dockets.totalRows) },
        ],
        stats: [
          {
            label: 'SCOTUS decisions',
            value: scdbCases.totalRows.toLocaleString('en-US'),
            plainNote: 'Supreme Court Database cases',
            stafferNote: 'Total rows in scdb_cases',
          },
          {
            label: 'Justice votes',
            value: justiceVotes.totalRows.toLocaleString('en-US'),
            plainNote: 'Individual justice ballots',
            stafferNote: 'Total rows in scdb_justice_votes',
          },
          {
            label: 'Altered precedent',
            value: alterations.toLocaleString('en-US'),
            plainNote: 'Decisions flagged by the Supreme Court Database',
            stafferNote: 'Rows with precedent_alteration=1 in the release',
          },
          {
            label: 'Court dockets',
            value: dockets.totalRows.toLocaleString('en-US'),
            plainNote: 'Selected lower-court dockets',
            stafferNote: 'Total rows in court_dockets',
          },
        ],
        comparisonChart: {
          id: 'scdb-by-chief',
          title: 'Chief justice eras with the most decisions',
          subtitle: `Leading eras by decision count across ${byChief.length} chief justices. Tenures vary in length, so these totals do not measure decisions per year.`,
          sourceTable: 'scdb_cases',
          primarySeriesName: 'Decisions',
          unit: 'count',
          points: makeBars(
            byChief.map((c) => ({
              label: `${c.key} Court`,
              value: c.count,
              valueLabel: `${c.count.toLocaleString('en-US')} rulings`,
            }))
          ),
        },
        tables: [
          {
            id: 'scdb-recent-decisions-table',
            title: 'Recent U.S. Supreme Court decisions and vote margins',
            subtitle: 'Ordered by term and decision date. The flag describes what the decision did to prior precedent. It does not indicate whether the ruling still stands.',
            sourceTable: 'scdb_cases',
            columns: [
              { key: 'caseName', label: 'Case name' },
              { key: 'term', label: 'Term', mono: true },
              { key: 'vote', label: 'Vote split', mono: true },
              { key: 'cite', label: 'U.S. cite / date', mono: true },
              { key: 'precedent', label: 'Altered precedent?' },
            ],
            rows,
          },
        ],
      };
    }

    case 'insight-corporate-distress': {
      const [secFilings, secFacts, bankruptcies] = await Promise.all([
        read('sec_filings', ['form'], 10_000),
        count('sec_reported_facts'),
        preview('courtlistener_bankruptcy_dockets',
          ['court_id', 'docket_number', 'case_name', 'date_filed', 'dump_date']),
      ]);

      const observedDumpDates = Array.from(
        new Set(
          bankruptcies.rows
            .map((r) => isoDateOrEmpty(r.dump_date))
            .filter(Boolean)
        )
      ).sort();
      const dumpDateLabel =
        observedDumpDates.length > 0
          ? observedDumpDates[observedDumpDates.length - 1]
          : 'Historical dump';

      const byForm = topCounts(secFilings.rows, 'form', 'SEC form').slice(0, 7);
      const recentBankruptcies = [...bankruptcies.rows]
        .filter((r) => str(r.case_name))
        .sort((a, b) =>
          isoDateOrEmpty(b.date_filed).localeCompare(isoDateOrEmpty(a.date_filed))
        )
        .slice(0, 12);

      const rows: DataTableRow[] = recentBankruptcies.map((r, idx) => ({
        id: `bk-${idx}`,
        cells: {
          debtor: clip(str(r.case_name, 'Bankruptcy filing'), 48),
          court: str(r.court_id, 'Bankr. Ct.').toUpperCase(),
          docket: str(r.docket_number, 'Listed'),
          filed: fmtDate(r.date_filed),
        },
      }));

      return {
        ...base,
        updatedDate,
        releaseId,
        dataSource: 'live',
        cardHeadline: `${formatRowCount(bankruptcies.totalRows)} bankruptcy dockets (${dumpDateLabel} snapshot) and ${secFilings.totalRows.toLocaleString('en-US')} SEC filings`,
        cardSummary: `Explore a preview of the ${dumpDateLabel} CourtListener bankruptcy archive. The SEC filings chart is a separate collection without a link to individual dockets.`,
        cardStats: [
          { label: 'Bankruptcy dockets', value: formatRowCount(bankruptcies.totalRows) },
          { label: 'Archive snapshot', value: dumpDateLabel },
          { label: 'SEC filings', value: secFilings.totalRows.toLocaleString('en-US') },
        ],
        whyItMatters: `Historical federal bankruptcy court dockets from CourtListener paired with SEC corporate filing records in the catalog.`,
        takeaways: [
          `${formatRowCount(bankruptcies.totalRows)} federal bankruptcy dockets are archived from the CourtListener ${dumpDateLabel} snapshot (bounded ${bankruptcies.rows.length.toLocaleString('en-US')}-row sample shown).`,
          `${secFilings.totalRows.toLocaleString('en-US')} SEC corporate filings and ${secFacts.totalRows.toLocaleString('en-US')} reported financial facts are indexed separately.`,
        ],
        stats: [
          {
            label: 'Bankruptcy dockets',
            value: bankruptcies.totalRows.toLocaleString('en-US'),
            plainNote: `CourtListener ${dumpDateLabel} snapshot`,
            scopeNote: bankruptcies.scope,
            stafferNote: 'Total rows in courtlistener_bankruptcy_dockets',
          },
          {
            label: 'Snapshot date',
            value: dumpDateLabel,
            plainNote: 'CourtListener archive snapshot date',
            stafferNote: 'Observed dump_date in courtlistener_bankruptcy_dockets',
          },
          {
            label: 'SEC filings',
            value: secFilings.totalRows.toLocaleString('en-US'),
            plainNote: 'Tracked corporate disclosures',
            stafferNote: 'Total rows in sec_filings',
          },
          {
            label: 'SEC financial facts',
            value: secFacts.totalRows.toLocaleString('en-US'),
            plainNote: 'Structured XBRL facts',
            stafferNote: 'Total rows in sec_reported_facts',
          },
        ],
        comparisonChart: {
          id: 'distress-sec-forms',
          title: 'Indexed SEC corporate filings by form type',
          subtitle: 'Counts across indexed SEC EDGAR filings.',
          sourceTable: 'sec_filings',
          primarySeriesName: 'SEC filings',
          unit: 'count',
          points: makeBars(
            byForm.map((f) => ({
              label: `Form ${f.key}`,
              value: f.count,
              valueLabel: `${f.count} filings`,
            }))
          ),
        },
        tables: [
          {
            id: 'distress-bankruptcy-table',
            title: 'Sampled federal bankruptcy court dockets',
            subtitle: `${bankruptcies.scope}. These examples show the latest filing dates within the preview only.`,
            scopeNote: `The CourtListener snapshot is dated ${dumpDateLabel}. Use the source table to search beyond these rows.`,
            sourceTable: 'courtlistener_bankruptcy_dockets',
            columns: [
              { key: 'debtor', label: 'Case / debtor name' },
              { key: 'court', label: 'Bankruptcy court', mono: true },
              { key: 'docket', label: 'Docket #', mono: true },
              { key: 'filed', label: 'Date filed', mono: true },
            ],
            rows,
          },
        ],
      };
    }

    default:
      throw new Error(`No extended live builder registered for ${base.id}`);
  }
}
