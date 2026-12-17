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
          const totalRows = Math.max(fileRows, entry.rowCount ?? 0);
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
          if (msg.includes('parquet column not found') || msg.includes('not found in DDK catalog')) {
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
    label: clip(e.label, 38),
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
  manifest: ExtendedManifestView
): Promise<InsightDashboard> {
  const releaseId = manifest.releaseId;
  const updatedDate = manifest.updatedDate;

  switch (base.id) {
    case 'insight-contracting-atlas': {
      const [txs, leases] = await Promise.all([
        readBoundedParquetSlice(
          manifest,
          'usaspending_transactions',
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
          5_000,
          5_000
        ),
        readBoundedParquetSlice(
          manifest,
          'gsa_iolp_leases',
          [
            'asset_name',
            'city',
            'state',
            'rentable_square_feet_raw',
            'lease_expiration_date',
            'gsa_region',
          ],
          10_000,
          10_000
        ),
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

      const leaseScopeLabel = leases.sampled
        ? `across ${leases.rows.length.toLocaleString('en-US')} sampled leases`
        : `across all ${leases.totalRows.toLocaleString('en-US')} GSA leases in this release`;

      return {
        ...base,
        title: 'Federal assistance awards and GSA leases',
        kicker: 'Awards and property',
        updatedDate,
        releaseId,
        dataSource: 'live',
        cardHeadline: `${formatUsdCompact(totalNetObligated)} net in ${txScopePhrase} and ${leases.totalRows.toLocaleString('en-US')} GSA leases`,
        cardSummary: `USAspending ${txScopePhrase} (${txs.totalRows.toLocaleString('en-US')} transactions, ${distinctAwards.size.toLocaleString('en-US')} awards) alongside ${leases.totalRows.toLocaleString('en-US')} GSA building leases nationwide.`,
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
            plainNote: 'Nationwide leased properties',
            scopeNote: 'Full GSA building lease inventory (separate dataset)',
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
          subtitle: `Full state distribution ${leaseScopeLabel} (separate from the USAspending assistance extract).`,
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
        readBoundedParquetSlice(manifest, 'house_allowance_summary_pages', [
          'report_year',
          'report_period_start',
          'report_period_end',
          'native_word_count',
          'record_count',
          'page_status',
        ], 250),
        readBoundedParquetSlice(manifest, 'house_activity_reports', [
          'congress',
          'title',
          'committee_name',
          'date_issued',
          'distinct_bills',
          'stated_page_count',
        ], 200),
        readBoundedParquetSlice(manifest, 'house_disclosure_filings', [
          'first',
          'last',
          'state_district',
          'year_raw',
          'filing_type',
          'filing_date_raw',
        ], 2000),
      ]);

      const byYear = topCounts(allowancePages.rows, 'report_year', 'Recent')
        .sort((a, b) => b.key.localeCompare(a.key))
        .slice(0, 7);
      const totalExtractedRecords = allowancePages.rows.reduce(
        (s, r) => s + num(r.record_count),
        0
      );
      const topCommittees = [...activityReports.rows]
        .sort((a, b) => num(b.distinct_bills) - num(a.distinct_bills))
        .slice(0, 12);

      const rows: DataTableRow[] = topCommittees.map((r, idx) => ({
        id: `office-${idx}`,
        cells: {
          committee: clip(str(r.committee_name || r.title, 'House Committee'), 46),
          congress: `${str(r.congress, '118')}th`,
          bills: num(r.distinct_bills).toLocaleString('en-US'),
          pages: num(r.stated_page_count).toLocaleString('en-US'),
          issued: fmtDate(r.date_issued),
        },
        sortValues: {
          bills: num(r.distinct_bills),
          pages: num(r.stated_page_count),
        },
      }));

      return {
        ...base,
        title: 'Congressional office disbursements',
        kicker: 'Congressional operations',
        updatedDate,
        releaseId,
        dataSource: 'live',
        cardHeadline: `${allowancePages.totalRows.toLocaleString('en-US')} House allowance pages & ${activityReports.totalRows} committee reports`,
        cardSummary: `House Member Representational Allowance summaries, committee activity reports, and ${formatRowCount(houseDisclosures.totalRows)} House financial filings.`,
        cardStats: [
          { label: 'Allowance Pages', value: allowancePages.totalRows.toLocaleString('en-US') },
          { label: 'Committee Reports', value: String(activityReports.totalRows) },
          { label: 'House Filings', value: formatRowCount(houseDisclosures.totalRows) },
        ],
        whyItMatters: `House office budgets and committee reports show where taxpayer funds support constituent offices, staff, and legislative workload across each Congress.`,
        takeaways: [
          `${allowancePages.totalRows.toLocaleString('en-US')} House allowance summary pages containing ${totalExtractedRecords.toLocaleString('en-US')} parsed expense entries are loaded live.`,
          `${activityReports.totalRows.toLocaleString('en-US')} official House committee activity reports document bill volume and committee output.`,
          `${topCommittees[0]?.committee_name ?? 'Top committee'} tracked ${num(topCommittees[0]?.distinct_bills).toLocaleString('en-US')} distinct bills in its latest activity report.`,
        ],
        stats: [
          {
            label: 'Allowance Pages',
            value: allowancePages.totalRows.toLocaleString('en-US'),
            plainNote: 'Parsed House MRA summaries',
            stafferNote: 'Total rows in house_allowance_summary_pages',
          },
          {
            label: 'Parsed Entries',
            value: totalExtractedRecords.toLocaleString('en-US'),
            plainNote: 'Office budget line records',
            stafferNote: 'Sum of record_count across summary pages',
          },
          {
            label: 'Activity Reports',
            value: String(activityReports.totalRows),
            plainNote: 'Committee oversight reports',
            stafferNote: 'Total rows in house_activity_reports',
          },
          {
            label: 'House Disclosures',
            value: formatRowCount(houseDisclosures.totalRows),
            plainNote: 'Member financial filings',
            stafferNote: 'Total rows in house_disclosure_filings',
          },
        ],
        comparisonChart: {
          id: 'office-allowance-by-year',
          title: 'House Allowance Summary Coverage by Year',
          subtitle: 'Number of parsed House office allowance summary pages per reporting year in the live catalog.',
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
            title: 'House Committee Activity & Legislative Workload',
            subtitle: 'Live committee activity reports ranked by distinct bills handled.',
            sourceTable: 'house_activity_reports',
            columns: [
              { key: 'committee', label: 'House Committee' },
              { key: 'congress', label: 'Congress', mono: true },
              { key: 'bills', label: 'Distinct Bills', align: 'right', mono: true },
              { key: 'pages', label: 'Report Pages', align: 'right', mono: true },
              { key: 'issued', label: 'Date Issued', mono: true },
            ],
            rows,
          },
        ],
      };
    }

    case 'insight-foreign-footprint': {
      const [principals, registrants, foreignLobby] = await Promise.all([
        readBoundedParquetSlice(
          manifest,
          'fara_foreign_principals',
          [
            'registration_number',
            'principal_name',
            'country',
            'registration_date',
            'termination_date',
            'relationship_status',
          ],
          25_000,
          25_000
        ),
        readBoundedParquetSlice(
          manifest,
          'fara_registrants',
          [
            'registration_number',
            'registrant_name',
            'registration_status',
            'registration_date',
          ],
          10_000,
          10_000
        ),
        readBoundedParquetSlice(
          manifest,
          'lobbying_foreign_entities',
          [
            'name',
            'country_display',
            'country',
            'contribution',
            'ownership_percentage',
          ],
          10_000,
          10_000
        ),
      ]);

      const noTerminationRows = principals.rows.filter(
        (r) =>
          !str(r.termination_date) ||
          str(r.relationship_status).toLowerCase() === 'no_termination_reported'
      );
      const topCountries = topCounts(principals.rows, 'country', 'Unspecified').slice(0, 7);
      const topForeignContrib = [...foreignLobby.rows]
        .filter((r) => str(r.name))
        .sort((a, b) => num(b.contribution) - num(a.contribution))
        .slice(0, 12);

      const rows: DataTableRow[] = topForeignContrib.map((r, idx) => ({
        id: `foreign-${idx}`,
        cells: {
          entity: clip(str(r.name, 'Foreign entity'), 46),
          country: str(r.country_display || r.country, 'Unspecified'),
          contribution:
            num(r.contribution) > 0
              ? formatUsdCompact(num(r.contribution))
              : 'Disclosed tie',
          ownership:
            num(r.ownership_percentage) > 0
              ? `${num(r.ownership_percentage)}%`
              : 'Listed',
        },
        sortValues: {
          contribution: num(r.contribution),
          ownership: num(r.ownership_percentage),
        },
      }));

      const faraScopeLabel = principals.sampled
        ? `across ${principals.rows.length.toLocaleString('en-US')} sampled rows`
        : `across all ${principals.totalRows.toLocaleString('en-US')} FARA principal rows in this release`;

      return {
        ...base,
        title: 'Foreign agent registrations',
        kicker: 'Foreign registrations',
        updatedDate,
        releaseId,
        dataSource: 'live',
        cardHeadline: `${principals.totalRows.toLocaleString('en-US')} FARA foreign principals and ${foreignLobby.totalRows.toLocaleString('en-US')} LDA foreign entities`,
        cardSummary: `DOJ Foreign Agents Registration Act principal and registrant records alongside foreign entities listed in Senate LDA filings.`,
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
            plainNote: 'Registered U.S. agents',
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
          subtitle: `Counts ${faraScopeLabel}. Includes historical records and rows with no termination date reported.`,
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
            subtitle: `Highest reported contributions from ${foreignLobby.totalRows.toLocaleString('en-US')} rows in lobbying_foreign_entities.`,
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
      const [form8872, eains] = await Promise.all([
        readBoundedParquetSlice(manifest, 'irs527_form8872', [
          'organization_name',
          'ein',
          'mailing_address_state',
          'period_end_date',
          'total_sched_a',
          'total_sched_b',
        ], 4000),
        readBoundedParquetSlice(manifest, 'irs527_eains', [
          'election_authority_id_number',
          'state_issued',
        ], 2500),
      ]);

      const byOrg = new Map<
        string,
        { name: string; ein: string; state: string; receipts: number; spending: number; filings: number }
      >();
      for (const r of form8872.rows) {
        const name = str(r.organization_name);
        if (!name) continue;
        const key = str(r.ein) || name.toLowerCase();
        const prev = byOrg.get(key) ?? {
          name,
          ein: str(r.ein, 'N/A'),
          state: str(r.mailing_address_state, 'US'),
          receipts: 0,
          spending: 0,
          filings: 0,
        };
        prev.receipts += Math.max(0, num(r.total_sched_a));
        prev.spending += Math.max(0, num(r.total_sched_b));
        prev.filings += 1;
        byOrg.set(key, prev);
      }

      const ranked = Array.from(byOrg.values())
        .sort((a, b) => b.spending + b.receipts - (a.spending + a.receipts))
        .slice(0, 12);
      const totalSampleSpend = ranked.reduce((s, r) => s + r.spending, 0);
      const irs990Count = manifest.tableRowCounts['irs990_filings'] ?? 0;

      const rows: DataTableRow[] = ranked.map((r, idx) => ({
        id: `527-${idx}`,
        cells: {
          org: clip(r.name, 46),
          ein: r.ein,
          state: r.state,
          receipts: formatUsdCompact(r.receipts),
          spending: formatUsdCompact(r.spending),
        },
        sortValues: {
          receipts: r.receipts,
          spending: r.spending,
        },
      }));

      return {
        ...base,
        title: 'Political organization filings',
        kicker: 'Political organizations',
        updatedDate,
        releaseId,
        dataSource: 'live',
        cardHeadline: `${formatRowCount(form8872.totalRows)} IRS 527 reports and ${formatRowCount(eains.totalRows)} authority ID links`,
        cardSummary: `IRS Section 527 Form 8872 periodic receipts and expenditures alongside election authority crosswalks${irs990Count > 0 ? ` and ${formatRowCount(irs990Count)} IRS 990 filings` : ''}.`,
        cardStats: [
          { label: '527 reports', value: formatRowCount(form8872.totalRows) },
          { label: 'ID crosswalks', value: formatRowCount(eains.totalRows) },
          { label: 'Top 12 spend (sample)', value: formatUsdCompact(totalSampleSpend) },
        ],
        whyItMatters: `IRS Section 527 political organizations operate outside standard candidate committees, making Form 8872 filings and election authority IDs essential for following political money.`,
        takeaways: [
          `${form8872.totalRows.toLocaleString('en-US')} live IRS Form 8872 periodic financial reports are indexed in the current DDK release.`,
          `${eains.totalRows.toLocaleString('en-US')} election authority ID links bridge IRS 527 tax-exempt groups to state and FEC committee registries.`,
          `In the latest ${form8872.rows.length.toLocaleString('en-US')} sampled Form 8872 reports, the top 12 groups reported ${formatUsdCompact(totalSampleSpend)} in Schedule B expenditures.`,
        ],
        stats: [
          {
            label: 'IRS 527 Reports',
            value: formatRowCount(form8872.totalRows),
            plainNote: 'Form 8872 financial filings',
            stafferNote: 'Total rows in irs527_form8872',
          },
          {
            label: 'Authority ID Links',
            value: formatRowCount(eains.totalRows),
            plainNote: 'Bridges to FEC & state IDs',
            stafferNote: 'Total rows in irs527_eains',
          },
          {
            label: 'Top 12 Spend (Sample)',
            value: formatUsdCompact(totalSampleSpend),
            plainNote: 'Schedule B expenditures',
            stafferNote: 'Sum of total_sched_b for top 12 orgs in sample',
          },
          {
            label: 'IRS 990 Filings',
            value: irs990Count > 0 ? formatRowCount(irs990Count) : 'Linked in DDK',
            plainNote: 'Nonprofit tax returns',
            stafferNote: 'Catalog row count for irs990_filings',
          },
        ],
        comparisonChart: {
          id: 'nonprofit-527-top-groups',
          title: 'Highest-Activity IRS 527 Political Organizations (Sampled Filings)',
          subtitle: `Combined reported Schedule A receipts and Schedule B spending across ${form8872.rows.length.toLocaleString('en-US')} recent Form 8872 filings.`,
          primarySeriesName: 'Reported Activity',
          unit: 'usd',
          points: makeBars(
            ranked.slice(0, 7).map((r) => ({
              label: r.name,
              value: Math.round(r.spending + r.receipts),
              valueLabel: formatUsdCompact(r.spending + r.receipts),
              meta: `${r.state} · ${r.filings} reports`,
            }))
          ),
        },
        tables: [
          {
            id: 'nonprofit-527-table',
            title: 'Active IRS Section 527 Organizations by Reported Financials',
            subtitle: `Aggregated from ${form8872.rows.length.toLocaleString('en-US')} recent Form 8872 reports (${form8872.totalRows.toLocaleString('en-US')} total in catalog; open DuckDB SQL for full-table aggregation).`,
            sourceTable: 'irs527_form8872',
            columns: [
              { key: 'org', label: '527 Organization' },
              { key: 'ein', label: 'EIN', mono: true, officialIdType: 'ein' },
              { key: 'state', label: 'State', mono: true },
              { key: 'receipts', label: 'Receipts (Sched A)', align: 'right', mono: true },
              { key: 'spending', label: 'Spending (Sched B)', align: 'right', mono: true },
            ],
            rows,
          },
        ],
      };
    }

    case 'insight-fec-fara-enforcement': {
      const [matters, convictions] = await Promise.all([
        readBoundedParquetSlice(
          manifest,
          'fec_legal_matters',
          [
            'native_matter_id',
            'matter_type',
            'title',
            'status',
            'final_determination_amount',
            'payment_amount',
            'report_year',
          ],
          5_000,
          5_000
        ),
        readBoundedParquetSlice(
          manifest,
          'lobbying_conviction_disclosures',
          ['filing_uuid', 'first_name', 'last_name', 'date', 'description'],
          5_000,
          5_000
        ),
      ]);

      const distinctConvictionFilings = new Set(
        convictions.rows.map((r) => str(r.filing_uuid)).filter(Boolean)
      ).size;

      const totalFines = matters.rows.reduce(
        (s, r) => s + Math.max(0, num(r.final_determination_amount || r.payment_amount)),
        0
      );
      const byType = topCounts(matters.rows, 'matter_type', 'Enforcement matter').slice(0, 7);
      const rankedMatters = [...matters.rows]
        .sort(
          (a, b) =>
            num(b.final_determination_amount || b.payment_amount) -
            num(a.final_determination_amount || a.payment_amount)
        )
        .slice(0, 12);

      const rows: DataTableRow[] = rankedMatters.map((r, idx) => {
        const amt = num(r.final_determination_amount || r.payment_amount);
        return {
          id: `fec-legal-${idx}`,
          cells: {
            matter: clip(str(r.title || r.native_matter_id, 'FEC legal matter'), 50),
            type: str(r.matter_type, 'MUR'),
            status: str(r.status, 'Logged'),
            penalty: amt > 0 ? formatUsdCompact(amt) : 'None / pending',
          },
          sortValues: {
            penalty: amt,
          },
        };
      });

      const convictionScopeNote =
        distinctConvictionFilings > 0
          ? `${convictions.totalRows.toLocaleString('en-US')} disclosure rows across ${distinctConvictionFilings.toLocaleString('en-US')} distinct filings (row count, not unique individuals)`
          : `${convictions.totalRows.toLocaleString('en-US')} disclosure rows in lobbying_conviction_disclosures (not unique individuals)`;

      return {
        ...base,
        title: 'FEC enforcement and lobbying conviction filings',
        kicker: 'Enforcement',
        updatedDate,
        releaseId,
        dataSource: 'live',
        cardHeadline: `${matters.totalRows.toLocaleString('en-US')} FEC legal matters and ${convictions.totalRows.toLocaleString('en-US')} conviction disclosure rows`,
        cardSummary: `FEC enforcement matters and civil penalties alongside ${convictionScopeNote}.`,
        cardStats: [
          { label: 'FEC matters', value: matters.totalRows.toLocaleString('en-US') },
          { label: 'Disclosure rows', value: convictions.totalRows.toLocaleString('en-US') },
          { label: 'Distinct filings', value: distinctConvictionFilings > 0 ? distinctConvictionFilings.toLocaleString('en-US') : 'Listed' },
        ],
        whyItMatters: `FEC enforcement dockets and Senate LDA conviction disclosure filings recorded in public federal tables.`,
        takeaways: [
          `${matters.totalRows.toLocaleString('en-US')} Federal Election Commission legal enforcement matters are indexed in fec_legal_matters.`,
          `Logged FEC penalty determinations and payments total ${formatUsdCompact(totalFines)}.`,
          `${convictionScopeNote}.`,
        ],
        stats: [
          {
            label: 'FEC legal matters',
            value: matters.totalRows.toLocaleString('en-US'),
            plainNote: 'Enforcement dockets in fec_legal_matters',
            stafferNote: 'Total rows in fec_legal_matters',
          },
          {
            label: 'Logged penalties',
            value: formatUsdCompact(totalFines),
            plainNote: 'Reported fines and payments',
            stafferNote: 'Sum of final_determination_amount / payment_amount',
          },
          {
            label: 'Conviction disclosure rows',
            value: convictions.totalRows.toLocaleString('en-US'),
            plainNote:
              distinctConvictionFilings > 0
                ? `Across ${distinctConvictionFilings.toLocaleString('en-US')} distinct filings`
                : 'Senate LDA disclosure rows',
            scopeNote: 'Counts filing disclosure rows, not unique individuals',
            stafferNote: 'Total rows and distinct filing_uuid in lobbying_conviction_disclosures',
          },
          {
            label: 'Top matter type',
            value: byType[0]?.key ?? 'MUR',
            plainNote: `${byType[0]?.count ?? 0} tracked cases`,
            stafferNote: 'Most common matter_type in fec_legal_matters',
          },
        ],
        comparisonChart: {
          id: 'fec-enforcement-by-type',
          title: 'FEC enforcement matters by case type',
          subtitle: `Breakdown across all ${matters.totalRows.toLocaleString('en-US')} rows in fec_legal_matters.`,
          sourceTable: 'fec_legal_matters',
          primarySeriesName: 'Matters',
          unit: 'count',
          points: makeBars(
            byType.map((t) => ({
              label: t.key,
              value: t.count,
              valueLabel: `${t.count} cases`,
            }))
          ),
        },
        tables: [
          {
            id: 'fec-legal-matters-table',
            title: 'FEC legal enforcement matters',
            subtitle: 'Ordered by reported civil penalty or determination amount.',
            scopeNote: `Senate LDA conviction archive separately holds ${convictionScopeNote}.`,
            sourceTable: 'fec_legal_matters',
            columns: [
              { key: 'matter', label: 'Matter / case title' },
              { key: 'type', label: 'Type', mono: true },
              { key: 'status', label: 'Status' },
              { key: 'penalty', label: 'Logged penalty', align: 'right', mono: true },
            ],
            rows,
          },
        ],
      };
    }

    case 'insight-three-branch-trading': {
      const [execTx, senateTx, houseFilings, courtGifts] = await Promise.all([
        readBoundedParquetSlice(manifest, 'executive_disclosure_transactions', [
          'description_raw',
          'transaction_type_raw',
          'transaction_date_raw',
          'amount_raw',
          'notification_over_30_days_raw',
        ], 500),
        readBoundedParquetSlice(manifest, 'senate_disclosure_transactions', [
          'filing_year',
          'transaction_date',
          'owner',
          'ticker',
          'asset_name',
          'transaction_type',
          'amount_raw',
          'amount_upper_usd',
        ], 1200),
        readBoundedParquetSlice(manifest, 'house_disclosure_filings', [
          'year_raw',
          'filing_type',
        ], 2000),
        readBoundedParquetSlice(manifest, 'court_financial_disclosure_gifts', [
          'source',
          'description',
          'value',
        ], 2500),
      ]);

      const topAssets = topCounts(senateTx.rows, 'ticker', 'Non-Public Asset')
        .filter((a) => a.key !== '--' && a.key !== 'N/A' && a.key !== 'Non-Public Asset')
        .slice(0, 7);

      const combinedRows: DataTableRow[] = [
        ...senateTx.rows
          .filter((r) => str(r.asset_name))
          .slice(0, 8)
          .map((r, idx) => ({
            id: `sen-tx-${idx}`,
            cells: {
              branch: 'Senate',
              asset: clip(str(r.asset_name, 'Disclosed Asset'), 44),
              ticker: str(r.ticker, 'Private'),
              action: str(r.transaction_type, 'Transaction'),
              amount: str(r.amount_raw, 'Reported'),
              date: fmtDate(r.transaction_date),
            },
          })),
        ...execTx.rows.slice(0, 4).map((r, idx) => ({
          id: `exec-tx-${idx}`,
          cells: {
            branch: 'Executive',
            asset: clip(str(r.description_raw, 'Executive Holding'), 44),
            ticker: 'OGE 278-T',
            action: str(r.transaction_type_raw, 'Transaction'),
            amount: str(r.amount_raw, 'Reported'),
            date: fmtDate(r.transaction_date_raw),
          },
        })),
      ];

      return {
        ...base,
        title: 'Official financial disclosure transactions',
        kicker: 'Financial disclosures',
        updatedDate,
        releaseId,
        dataSource: 'live',
        cardHeadline: `${senateTx.totalRows.toLocaleString('en-US')} Senate trades, ${execTx.totalRows} executive trades, and ${formatRowCount(houseFilings.totalRows)} House filings`,
        cardSummary: `Periodic transaction disclosures across Congress, Executive Branch officials, and federal judicial gift filings.`,
        cardStats: [
          { label: 'Senate trades', value: senateTx.totalRows.toLocaleString('en-US') },
          { label: 'Exec trades', value: execTx.totalRows.toLocaleString('en-US') },
          { label: 'Judicial gifts', value: courtGifts.totalRows.toLocaleString('en-US') },
        ],
        whyItMatters: `Officials across all three branches file financial disclosures under separate systems. Putting Senate, House, Executive OGE, and federal court disclosures side by side makes cross-branch ethics review transparent.`,
        takeaways: [
          `${senateTx.totalRows.toLocaleString('en-US')} Senate Periodic Transaction Reports and ${execTx.totalRows.toLocaleString('en-US')} Executive Branch OGE transactions are indexed live.`,
          `${houseFilings.totalRows.toLocaleString('en-US')} House financial disclosure filings and ${courtGifts.totalRows.toLocaleString('en-US')} judicial gift disclosures round out the three-branch record.`,
          `${topAssets[0]?.key ?? 'Public equities'} is the most frequently traded ticker in the live Senate transaction table (${topAssets[0]?.count ?? 0} disclosures).`,
        ],
        stats: [
          {
            label: 'Senate Transactions',
            value: senateTx.totalRows.toLocaleString('en-US'),
            plainNote: 'STOCK Act trades',
            stafferNote: 'Total rows in senate_disclosure_transactions',
          },
          {
            label: 'Executive Trades',
            value: execTx.totalRows.toLocaleString('en-US'),
            plainNote: 'OGE 278-T filings',
            stafferNote: 'Total rows in executive_disclosure_transactions',
          },
          {
            label: 'House Filings',
            value: formatRowCount(houseFilings.totalRows),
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
          title: 'Most Frequently Disclosed Stock Tickers (Senate STOCK Act)',
          subtitle: 'Live frequency across all indexed Senate periodic transaction disclosures.',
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
            title: 'Recent Senate & Executive Financial Transactions',
            subtitle: 'Live periodic transaction entries spanning legislative and executive disclosures.',
            sourceTable: 'senate_disclosure_transactions',
            columns: [
              { key: 'branch', label: 'Branch' },
              { key: 'asset', label: 'Asset / Security' },
              { key: 'ticker', label: 'Ticker / Form', mono: true },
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
        readBoundedParquetSlice(manifest, 'court_financial_disclosures', [
          'year',
          'report_type',
          'is_amended',
        ], 4000),
        readBoundedParquetSlice(manifest, 'court_financial_disclosure_reimbursements', [
          'source',
          'location',
          'purpose',
          'date_raw',
        ], 3000),
        readBoundedParquetSlice(manifest, 'court_financial_disclosure_gifts', [
          'source',
          'description',
          'value',
        ], 2100),
        readBoundedParquetSlice(manifest, 'court_opinion_cluster_panels', [
          'cluster_id',
          'person_id',
        ], 1000),
      ]);

      const topSponsors = topCounts(reimbursements.rows, 'source', 'Unspecified Sponsor').slice(0, 7);
      const rows: DataTableRow[] = reimbursements.rows
        .filter((r) => str(r.source))
        .slice(0, 12)
        .map((r, idx) => ({
          id: `judge-reimb-${idx}`,
          cells: {
            sponsor: clip(str(r.source, 'Travel Sponsor'), 42),
            location: clip(str(r.location, 'Not listed'), 28),
            purpose: clip(str(r.purpose, 'Judicial conference / speaking'), 42),
            date: str(r.date_raw, 'Reported'),
          },
        }));

      return {
        ...base,
        title: 'Judicial disclosures and travel',
        kicker: 'Judicial disclosures',
        updatedDate,
        releaseId,
        dataSource: 'live',
        cardHeadline: `${formatRowCount(disclosures.totalRows)} judicial disclosures and ${formatRowCount(reimbursements.totalRows)} funded trips`,
        cardSummary: `Federal judge annual financial disclosures, outside-funded travel reimbursements, gifts, and ${formatRowCount(panels.totalRows)} appellate panel assignments.`,
        cardStats: [
          { label: 'Judge filings', value: formatRowCount(disclosures.totalRows) },
          { label: 'Funded trips', value: formatRowCount(reimbursements.totalRows) },
          { label: 'Panel seats', value: formatRowCount(panels.totalRows) },
        ],
        whyItMatters: `Annual judicial disclosures, outside-funded travel reimbursements, gifts, and opinion panel records from public court datasets.`,
        takeaways: [
          `${disclosures.totalRows.toLocaleString('en-US')} federal judicial financial disclosure filings and ${reimbursements.totalRows.toLocaleString('en-US')} travel reimbursement records are indexed in this release.`,
          `${gifts.totalRows.toLocaleString('en-US')} judicial gift entries and ${panels.totalRows.toLocaleString('en-US')} panel assignment records are stored in separate court tables.`,
          `${topSponsors[0]?.key ?? 'Top sponsor'} appears most frequently in the sampled travel reimbursement filings (${topSponsors[0]?.count ?? 0} entries).`,
        ],
        stats: [
          {
            label: 'Judge Disclosures',
            value: formatRowCount(disclosures.totalRows),
            plainNote: 'Annual judicial filings',
            stafferNote: 'Total rows in court_financial_disclosures',
          },
          {
            label: 'Travel Reimbursements',
            value: formatRowCount(reimbursements.totalRows),
            plainNote: 'Outside-funded trips',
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
            value: formatRowCount(panels.totalRows),
            plainNote: 'Opinion panel records',
            stafferNote: 'Total rows in court_opinion_cluster_panels',
          },
        ],
        comparisonChart: {
          id: 'judicial-travel-sponsors',
          title: 'Most Frequent Sponsors of Judicial Travel Reimbursements',
          subtitle: `Counts across ${reimbursements.rows.length.toLocaleString('en-US')} sampled judicial reimbursement entries (${reimbursements.totalRows.toLocaleString('en-US')} total in catalog).`,
          primarySeriesName: 'Reimbursements',
          unit: 'count',
          points: makeBars(
            topSponsors.map((s) => ({
              label: s.key,
              value: s.count,
              valueLabel: `${s.count} trips`,
            }))
          ),
        },
        tables: [
          {
            id: 'judicial-reimbursements-table',
            title: 'Recent Privately Funded Judicial Travel Reimbursements',
            subtitle: 'Live travel reimbursement records disclosed by federal judges.',
            sourceTable: 'court_financial_disclosure_reimbursements',
            columns: [
              { key: 'sponsor', label: 'Funding Source' },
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
        readBoundedParquetSlice(
          manifest,
          'section_diffs',
          [
            'bill_id',
            'from_version_code',
            'to_version_code',
            'from_version_date',
            'to_version_date',
            'added_count',
            'removed_count',
            'modified_count',
          ],
          50_000,
          50_000
        ),
        readBoundedParquetSlice(
          manifest,
          'administration_policy_statements',
          ['administration', 'congress', 'document_title', 'date_issued'],
          5_000,
          5_000
        ),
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

      const diffScopeLabel = diffs.sampled
        ? `across ${diffs.rows.length.toLocaleString('en-US')} sampled section diffs`
        : `across all ${diffs.totalRows.toLocaleString('en-US')} section diffs in this release`;

      return {
        ...base,
        title: 'Changes between bill versions',
        kicker: 'Legislation',
        updatedDate,
        releaseId,
        dataSource: 'live',
        cardHeadline: `${diffs.totalRows.toLocaleString('en-US')} bill section diffs and ${saps.totalRows.toLocaleString('en-US')} policy statements`,
        cardSummary: `Section-level additions, modifications, and removals between congressional bill printings alongside White House Statements of Administration Policy.`,
        cardStats: [
          { label: 'Section diffs', value: formatRowCount(diffs.totalRows) },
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
            label: 'Section diffs',
            value: diffs.totalRows.toLocaleString('en-US'),
            plainNote: 'Version-to-version comparisons',
            stafferNote: 'Total rows in section_diffs',
          },
          {
            label: 'Policy statements',
            value: saps.totalRows.toLocaleString('en-US'),
            plainNote: 'White House SAPs',
            stafferNote: 'Total rows in administration_policy_statements',
          },
          {
            label: 'Largest rewrite',
            value: largestDiffs[0]?.billId ?? 'Listed',
            plainNote: `${(largestDiffs[0]?.totalChurn ?? 0).toLocaleString('en-US')} sections changed`,
            scopeNote: diffs.sampled ? 'Within sampled rows' : 'Full table ranking',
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
          title: 'Bills with the most sections changed between versions',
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
        readBoundedParquetSlice(
          manifest,
          'executive_order_observations',
          [
            'executive_order_number',
            'document_number',
            'publication_date',
            'signing_date',
            'title',
            'president_name',
          ],
          5_000,
          5_000
        ),
        readBoundedParquetSlice(
          manifest,
          'administration_policy_statements',
          ['administration', 'congress', 'document_title', 'date_issued', 'rescinded'],
          5_000,
          5_000
        ),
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
        title: 'Executive orders and White House bill statements',
        kicker: 'Executive actions',
        updatedDate,
        releaseId,
        dataSource: 'live',
        cardHeadline: `${distinctEoNumbers.toLocaleString('en-US')} distinct executive orders (${eos.totalRows.toLocaleString('en-US')} observations) and ${saps.totalRows.toLocaleString('en-US')} SAPs`,
        cardSummary: `Federal Register executive orders sorted by signing date alongside White House Statements of Administration Policy.`,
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
        readBoundedParquetSlice(manifest, 'federal_register_cfr_references', [
          'title',
          'part',
          'document_number',
          'publication_date',
        ], 3000),
        readBoundedParquetSlice(manifest, 'cfr_sections', [
          'cfr_ref',
          'title',
          'part',
          'heading',
          'edition_year',
        ], 1500),
        readBoundedParquetSlice(manifest, 'court_dockets', [
          'case_name',
          'court',
          'docket_number',
          'date_filed',
          'nature_of_suit',
        ], 2500),
      ]);

      const byCfrTitle = topCounts(cfrRefs.rows, 'title', 'CFR').slice(0, 7);
      const adminCases = dockets.rows
        .filter((r) =>
          /agency|epa|ftc|fcc|sec|ferc|hhs|labor|interior|commerce|administrative|apa/i.test(
            `${str(r.case_name)} ${str(r.nature_of_suit)}`
          )
        )
        .slice(0, 12);
      const tableSource = adminCases.length >= 5 ? adminCases : dockets.rows.slice(0, 12);

      const rows: DataTableRow[] = tableSource.map((r, idx) => ({
        id: `loper-${idx}`,
        cells: {
          caseName: clip(str(r.case_name, 'Federal Court Case'), 48),
          court: str(r.court, 'Federal Court'),
          docket: str(r.docket_number, 'N/A'),
          filed: fmtDate(r.date_filed),
          suit: clip(str(r.nature_of_suit, 'Administrative / Federal'), 30),
        },
      }));

      return {
        ...base,
        title: 'Agency and court records',
        kicker: 'Regulations and courts',
        updatedDate,
        releaseId,
        dataSource: 'live',
        cardHeadline: `${formatRowCount(cfrSections.totalRows)} CFR sections and ${formatRowCount(cfrRefs.totalRows)} Federal Register citations`,
        cardSummary: `Code of Federal Regulations sections and Federal Register citations alongside selected federal court dockets in the catalog.`,
        cardStats: [
          { label: 'CFR sections', value: formatRowCount(cfrSections.totalRows) },
          { label: 'FR citations', value: formatRowCount(cfrRefs.totalRows) },
          { label: 'Court dockets', value: formatRowCount(dockets.totalRows) },
        ],
        whyItMatters: `Code of Federal Regulations sections, Federal Register citations, and selected federal court dockets indexed in the current release.`,
        takeaways: [
          `${cfrSections.totalRows.toLocaleString('en-US')} Code of Federal Regulations sections and ${cfrRefs.totalRows.toLocaleString('en-US')} Federal Register CFR citations are indexed in this release.`,
          `CFR Title ${byCfrTitle[0]?.key ?? '40'} has ${(byCfrTitle[0]?.count ?? 0).toLocaleString('en-US')} citations in the recent sample.`,
          `${dockets.totalRows.toLocaleString('en-US')} selected federal court dockets are indexed in court_dockets (not all federal litigation).`,
        ],
        stats: [
          {
            label: 'CFR sections',
            value: formatRowCount(cfrSections.totalRows),
            plainNote: 'Codified agency rules',
            stafferNote: 'Total rows in cfr_sections',
          },
          {
            label: 'FR CFR citations',
            value: formatRowCount(cfrRefs.totalRows),
            plainNote: 'Rulemaking touchpoints',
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
            label: 'Most active title',
            value: `Title ${byCfrTitle[0]?.key ?? '40'}`,
            plainNote: `${byCfrTitle[0]?.count ?? 0} sampled citations`,
            stafferNote: 'Top CFR title in recent Federal Register citations',
          },
        ],
        comparisonChart: {
          id: 'loper-cfr-titles',
          title: 'Most frequently cited Code of Federal Regulations titles',
          subtitle: `Recent Federal Register citations sampled from ${cfrRefs.totalRows.toLocaleString('en-US')} rows in federal_register_cfr_references.`,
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
            title: 'Selected federal court dockets involving agency challenges',
            subtitle: `Surfaced from ${dockets.totalRows.toLocaleString('en-US')} indexed court dockets in court_dockets.`,
            scopeNote: 'court_dockets holds a selected set of federal cases in this release rather than all federal court filings.',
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
        readBoundedParquetSlice(
          manifest,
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
          20_000,
          20_000
        ),
        readBoundedParquetSlice(
          manifest,
          'federal_register_docket_candidates',
          ['docket_id', 'document_number', 'publication_date'],
          1500
        ),
      ]);

      const proceedingCounts = new Map<string, number>();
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
        const proceeding = str(firstProc.name || firstProc.id_proceeding, 'FCC');
        if (proceeding && proceeding !== 'FCC') {
          proceedingCounts.set(proceeding, (proceedingCounts.get(proceeding) ?? 0) + 1);
        }
        return {
          submissionId: str(r.id_submission),
          proceeding,
          filer: str(
            firstFiler.name || firstProc.description_display || firstProc.description,
            'FCC Filing'
          ),
          bureau: str(firstBureau.name || firstProc.bureau_name, 'FCC Bureau'),
          subType: str(r.submission_type, 'Filing'),
          date: fmtDate(r.date_received || firstProc.created_date),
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
        const procTotal = proceedingCounts.get(r.proceeding);
        const cellHrefs: NonNullable<DataTableRow['cellHrefs']> = {};
        if (procUrl) {
          cellHrefs.proceeding = {
            url: procUrl,
            label: `Open FCC ECFS proceeding ${r.proceeding}`,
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
          cellSubtext.proceeding = `${procTotal.toLocaleString('en-US')} in release`;
        }
        return {
          id: `fcc-${r.submissionId || idx}`,
          cells: {
            proceeding: r.proceeding,
            filer: clip(r.filer, 52),
            bureau: clip(r.bureau, 30),
            type: r.subType,
            date: r.date,
          },
          cellHrefs: Object.keys(cellHrefs).length > 0 ? cellHrefs : undefined,
          cellSubtext: Object.keys(cellSubtext).length > 0 ? cellSubtext : undefined,
        };
      });

      const fccScopeLabel = fcc.sampled
        ? `across ${fcc.rows.length.toLocaleString('en-US')} sampled filings`
        : `across all ${fcc.totalRows.toLocaleString('en-US')} filings in this release`;

      return {
        ...base,
        title: 'FCC proceedings and independent agency filings',
        kicker: 'Independent agencies',
        updatedDate,
        releaseId,
        dataSource: 'live',
        cardHeadline: `${fcc.totalRows.toLocaleString('en-US')} FCC ECFS filings & ${formatRowCount(frDockets.totalRows)} Federal Register docket links`,
        cardSummary: `Tracks Federal Communications Commission ECFS filings across broadband, spectrum, and consumer bureaus alongside Federal Register docket notices.`,
        cardStats: [
          { label: 'FCC Filings', value: formatRowCount(fcc.totalRows) },
          { label: 'FR Dockets', value: formatRowCount(frDockets.totalRows) },
          { label: 'Top Bureau', value: clip(byBureau[0]?.key ?? 'FCC', 20) },
        ],
        whyItMatters: `Independent commissions like the FCC run their own electronic comment and proceeding systems outside executive rulemaking portals, making direct ECFS docket tracking essential for telecom and broadband oversight.`,
        takeaways: [
          `${fcc.totalRows.toLocaleString('en-US')} FCC ECFS filings are indexed in this release, with latest receipts dated ${recentFcc[0]?.date ?? updatedDate}.`,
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
            label: 'FR Docket Links',
            value: formatRowCount(frDockets.totalRows),
            plainNote: 'Cross-agency docket matches',
            stafferNote: 'Total rows in federal_register_docket_candidates',
          },
          {
            label: 'Bureaus Tracked',
            value: String(byBureau.length),
            plainNote: 'Top active FCC bureaus',
            stafferNote: 'Distinct bureau entries in release',
          },
          {
            label: 'Latest Filing',
            value: recentFcc[0]?.date ?? updatedDate,
            plainNote: 'Most recent receipt date',
            stafferNote: 'Max date_received in fcc_filings',
          },
        ],
        comparisonChart: {
          id: 'fcc-filings-by-bureau',
          title: 'FCC Proceeding Filings by Bureau',
          subtitle: `Distribution ${fccScopeLabel}.`,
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
            subtitle: `Latest ECFS submissions sorted by receipt date ${fccScopeLabel}.`,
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
        readBoundedParquetSlice(
          manifest,
          'gao_recommendations',
          [
            'publication_number',
            'publication_title',
            'publication_date',
            'agency',
            'status',
            'listed_open',
            'priority',
          ],
          10_000,
          10_000
        ),
        readBoundedParquetSlice(
          manifest,
          'gao_reports',
          ['report_number', 'title', 'published_date', 'product_type'],
          1500
        ),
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

      const recsScope = recs.sampled
        ? `of ${recs.rows.length.toLocaleString('en-US')} sampled recommendations`
        : `of ${recs.totalRows.toLocaleString('en-US')} tracked recommendations`;

      return {
        ...base,
        title: 'GAO audits and open recommendations',
        kicker: 'Oversight',
        updatedDate,
        releaseId,
        dataSource: 'live',
        cardHeadline: `${openRecs.length.toLocaleString('en-US')} open GAO recommendations across ${openAgencySet.size.toLocaleString('en-US')} agencies`,
        cardSummary: `${openRecs.length.toLocaleString('en-US')} recommendations listed as open across ${openReportSet.size.toLocaleString('en-US')} GAO reports, alongside ${reports.totalRows.toLocaleString('en-US')} published GAO reports.`,
        cardStats: [
          {
            label: recs.sampled ? 'Open (sample)' : 'Open recommendations',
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
            label: recs.sampled ? 'Open recommendations (sample)' : 'Open recommendations',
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
        readBoundedParquetSlice(manifest, 'cms_open_payments_summaries', [
          'program_year',
          'name',
          'recipient_type',
          'state',
          'payment_category',
          'general_amount_usd',
        ], 2500),
        readBoundedParquetSlice(manifest, 'sam_exclusion_observations', [
          'native_id',
          'snapshot_date',
          'member_name',
        ], 1500),
        readBoundedParquetSlice(
          manifest,
          'hospital_cost_reports',
          ['ccn', 'cohort_year', 'fiscal_end'],
          5_000,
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
      const byState = topCounts(openPayments.rows, 'state', 'US').slice(0, 7);

      const rows: DataTableRow[] = topRecipients.map((r, idx) => ({
        id: `op-${idx}`,
        cells: {
          recipient: clip(str(r.name, 'Healthcare recipient'), 44),
          type: clip(str(r.recipient_type, 'Covered recipient'), 24),
          state: str(r.state, 'US'),
          category: clip(str(r.payment_category, 'General payments'), 24),
          amount: formatUsdCompact(num(r.general_amount_usd)),
        },
        sortValues: {
          amount: num(r.general_amount_usd),
        },
      }));

      return {
        ...base,
        title: 'Open Payments summaries and hospital cost reports',
        kicker: 'Healthcare providers',
        updatedDate,
        releaseId,
        dataSource: 'live',
        cardHeadline: `${formatRowCount(openPayments.totalRows)} Open Payments summary rows and ${hospReports.totalRows.toLocaleString('en-US')} hospital cost reports (${cohortLabel})`,
        cardSummary: `CMS Open Payments summary rows alongside SAM.gov exclusion observations and CMS hospital cost reports (${cohortLabel}).`,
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
            value: formatRowCount(openPayments.totalRows),
            plainNote: 'Summary rows (not raw payments)',
            stafferNote: 'Total rows in cms_open_payments_summaries',
          },
          {
            label: 'SAM exclusions',
            value: formatRowCount(exclusions.totalRows),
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
            value: formatUsdCompact(num(topRecipients[0]?.general_amount_usd)),
            plainNote: clip(str(topRecipients[0]?.name, 'Top recipient'), 22),
            scopeNote: `Within ${openPayments.rows.length.toLocaleString('en-US')} sampled summary rows`,
            stafferNote: 'Max general_amount_usd in sampled row group',
          },
        ],
        comparisonChart: {
          id: 'provider-payments-by-state',
          title: 'CMS Open Payments summary rows by state (sampled)',
          subtitle: `Distribution across ${openPayments.rows.length.toLocaleString('en-US')} sampled summary rows (${formatRowCount(openPayments.totalRows)} total summary rows in catalog).`,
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
            subtitle: `Highest general payment summaries within ${openPayments.rows.length.toLocaleString('en-US')} sampled rows (${formatRowCount(openPayments.totalRows)} total summary rows in catalog).`,
            scopeNote: `Summary rows from cms_open_payments_summaries; hospital cost reports in this release are from the ${cohortLabel}.`,
            sourceTable: 'cms_open_payments_summaries',
            columns: [
              { key: 'recipient', label: 'Hospital / physician' },
              { key: 'type', label: 'Recipient type' },
              { key: 'state', label: 'State', mono: true },
              { key: 'category', label: 'Category' },
              { key: 'amount', label: 'General payments', align: 'right', mono: true },
            ],
            rows,
          },
        ],
      };
    }

    case 'insight-judiciary-precedent': {
      const [scdbCases, justiceVotes, dockets] = await Promise.all([
        readBoundedParquetSlice(manifest, 'scdb_cases', [
          'term',
          'chief',
          'case_name',
          'date_decision',
          'maj_votes',
          'min_votes',
          'split_vote',
          'precedent_alteration',
          'us_cite',
        ], 3500),
        readBoundedParquetSlice(manifest, 'scdb_justice_votes', [
          'justice_name',
          'majority',
        ], 2500),
        readBoundedParquetSlice(manifest, 'court_dockets', [
          'court',
          'case_name',
        ], 1000),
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
      const byChief = topCounts(scdbCases.rows, 'chief', 'Supreme Court').slice(0, 7);
      const overturned = scdbCases.rows.filter((r) => num(r.precedent_alteration) === 1).length;

      const rows: DataTableRow[] = recentCases.slice(0, 12).map((r, idx) => ({
        id: `scdb-${idx}`,
        cells: {
          caseName: clip(str(r.case_name, 'Supreme Court decision'), 48),
          term: str(r.term, 'Listed'),
          vote: `${num(r.maj_votes)}-${num(r.min_votes)}`,
          cite: str(r.us_cite, fmtDate(r.date_decision)),
          precedent: num(r.precedent_alteration) === 1 ? 'Altered precedent' : 'Standing',
        },
        sortValues: {
          term: num(r.term),
        },
      }));

      return {
        ...base,
        title: 'Supreme Court cases and votes',
        kicker: 'Courts',
        updatedDate,
        releaseId,
        dataSource: 'live',
        cardHeadline: `${scdbCases.totalRows.toLocaleString('en-US')} Supreme Court decisions and ${formatRowCount(justiceVotes.totalRows)} justice votes`,
        cardSummary: `Historical and modern U.S. Supreme Court Database cases, vote margins, precedent alterations, and selected lower-court dockets.`,
        cardStats: [
          { label: 'SCOTUS cases', value: formatRowCount(scdbCases.totalRows) },
          { label: 'Justice votes', value: formatRowCount(justiceVotes.totalRows) },
          { label: 'Lower dockets', value: formatRowCount(dockets.totalRows) },
        ],
        whyItMatters: `Supreme Court Database cases and justice-level vote records track vote margins and formal precedent alterations across terms.`,
        takeaways: [
          `${scdbCases.totalRows.toLocaleString('en-US')} Supreme Court case records and ${justiceVotes.totalRows.toLocaleString('en-US')} justice vote records are indexed in this release.`,
          `${overturned.toLocaleString('en-US')} rulings in the recent sample flagged precedent_alteration = 1.`,
          `Latest indexed term spans through ${recentCases[0]?.term ?? 'recent'} (${clip(str(recentCases[0]?.case_name, ''), 42)}).`,
        ],
        stats: [
          {
            label: 'SCOTUS decisions',
            value: formatRowCount(scdbCases.totalRows),
            plainNote: 'Supreme Court Database cases',
            stafferNote: 'Total rows in scdb_cases',
          },
          {
            label: 'Justice votes',
            value: formatRowCount(justiceVotes.totalRows),
            plainNote: 'Individual justice ballots',
            stafferNote: 'Total rows in scdb_justice_votes',
          },
          {
            label: 'Precedent shifts',
            value: overturned.toLocaleString('en-US'),
            plainNote: 'In sampled cases',
            stafferNote: 'Rows with precedent_alteration=1 in sample',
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
          title: 'Sampled Supreme Court decisions by Chief Justice era',
          subtitle: `Distribution across ${scdbCases.rows.length.toLocaleString('en-US')} sampled Supreme Court Database decisions.`,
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
            subtitle: 'Supreme Court Database records ordered by term.',
            sourceTable: 'scdb_cases',
            columns: [
              { key: 'caseName', label: 'Case name' },
              { key: 'term', label: 'Term', mono: true },
              { key: 'vote', label: 'Vote split', mono: true },
              { key: 'cite', label: 'U.S. cite / date', mono: true },
              { key: 'precedent', label: 'Precedent status' },
            ],
            rows,
          },
        ],
      };
    }

    case 'insight-corporate-distress': {
      const [secFilings, secFacts, bankruptcies] = await Promise.all([
        readBoundedParquetSlice(manifest, 'sec_filings', [
          'cik',
          'form',
          'filing_date',
          'accession',
          'is_amendment',
        ], 1000),
        readBoundedParquetSlice(manifest, 'sec_reported_facts', [
          'cik',
          'concept',
          'unit',
          'value_text',
          'fiscal_year',
        ], 500),
        readBoundedParquetSlice(
          manifest,
          'courtlistener_bankruptcy_dockets',
          ['court_id', 'docket_number', 'case_name', 'date_filed', 'dump_date'],
          1500
        ),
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
        title: 'Bankruptcy dockets',
        kicker: 'Courts and filings',
        updatedDate,
        releaseId,
        dataSource: 'live',
        cardHeadline: `${formatRowCount(bankruptcies.totalRows)} bankruptcy dockets (${dumpDateLabel} snapshot) and ${secFilings.totalRows.toLocaleString('en-US')} SEC filings`,
        cardSummary: `CourtListener historical bankruptcy docket archive (${dumpDateLabel} snapshot, bounded sample shown) alongside SEC company filings.`,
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
            value: formatRowCount(bankruptcies.totalRows),
            plainNote: `CourtListener ${dumpDateLabel} snapshot`,
            scopeNote: `Bounded ${bankruptcies.rows.length.toLocaleString('en-US')}-row sample loaded`,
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
            subtitle: `Bounded ${bankruptcies.rows.length.toLocaleString('en-US')}-row sample from ${formatRowCount(bankruptcies.totalRows)} federal bankruptcy court dockets (${dumpDateLabel} snapshot).`,
            scopeNote: `Historical CourtListener snapshot (${dumpDateLabel}); query the full dataset directly for complete bankruptcy searches.`,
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
