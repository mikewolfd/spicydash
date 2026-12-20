import type { EntityArchetypeId } from '../../../types/navigation.ts';
import type {
  DashboardExplorerFilterOption,
  DashboardExplorerTab,
} from '../../../types/entities.ts';
import {
  asNumber as n,
  asString as s,
  formatBillCode as fmtBillCode,
} from '../../../utils/civicPrimitives.ts';
import {
  normalizeDisplayName,
} from '../../../utils/displayNormalization.ts';
import {
  formatBillVersionCode,
} from '../../../utils/civicLabelFormatters.ts';
import { composeCongressBillUrl } from '../../../utils/officialUrlComposer.ts';
import { readBoundedParquetSlice } from '../../core/parquetSlice.ts';
import { logDegradedRead, warnEmpty } from '../../logger.ts';
import { getLiveManifest } from '../../manifestService.ts';
import {
  formatBillIdLabel,
  formatCongressFilter,
  formatCongressSession,
} from '../../topics.ts';
import {
  readExplorerSliceRows,
  topFilterOptions,
  type ExplorerDataset,
  type ExplorerLoaderContext,
  type ExplorerRow,
} from '../explorerCore.ts';

const BILL_DIFFS_TABS: DashboardExplorerTab[] = [
  { id: 'diffs', label: 'Bill version comparisons', sourceTable: 'section_diffs' },
  { id: 'sections', label: 'Section-level changes', sourceTable: 'section_diff_items' },
  { id: 'bills', label: 'Bills and resolutions', sourceTable: 'bill_subjects' },
];

interface BillIndexEntry {
  code: string;
  title: string;
  policy: string;
  congress: string;
}

function parseBillIdShortLabel(bid: string): string {
  const m = bid.match(/^(\d+)-([a-z]+)-(\d+)$/i);
  if (!m) return bid;
  return `${fmtBillCode(m[2], m[3])} (${m[1]}th)`;
}

function buildBillLookupMap(billRows: Record<string, unknown>[]): Map<string, BillIndexEntry> {
  const billMap = new Map<string, BillIndexEntry>();
  for (const b of billRows) {
    const bid = s(b.bill_id);
    if (!bid) continue;
    billMap.set(bid, {
      code: fmtBillCode(s(b.bill_type), s(b.bill_number)),
      title: s(b.title),
      policy: s(b.policy_area),
      congress: s(b.congress),
    });
  }
  return billMap;
}

export function transformBillSectionDiffItemRows(
  raw: Record<string, unknown>[],
  billRows: Record<string, unknown>[]
): ExplorerRow[] {
  const billMap = buildBillLookupMap(billRows);
  return raw
    .map((r, i) => {
      const bid = s(r.bill_id);
      const b = billMap.get(bid);
      const rawOp = s(r.op, 'modified').toLowerCase();
      const op = normalizeDisplayName(rawOp);
      const heading = s(r.heading);
      const secNum = s(r.section_number);
      const isSubstantive = rawOp !== 'unchanged' && rawOp !== 'equal' ? 2 : 0;
      const hasHeading = heading && heading !== '0' ? 2 : 0;
      const hasDollar = r.financial_amounts_changed ? 1 : 0;
      return {
        score: isSubstantive + hasHeading + hasDollar,
        row: {
          id: `sdi-${bid}-${i}`,
          _filterVal: op,
          cells: {
            bill: b ? `${b.code} (${b.congress}th)` : parseBillIdShortLabel(bid),
            section:
              [secNum && secNum !== '0' ? `Sec. ${secNum}` : '', heading].filter(Boolean).join(' — ') ||
              (rawOp === 'unchanged' ? 'Unchanged statutory provision' : 'Statutory text revision'),
            versions: `${formatBillVersionCode(s(r.from_version_code))} → ${formatBillVersionCode(s(r.to_version_code))}`,
            op,
            dollarFlag: r.financial_amounts_changed ? 'Dollar figures changed' : '—',
          },
          cellSubtext: b?.title ? { bill: b.title.slice(0, 96) } : undefined,
          cellDestinations: bid
            ? { bill: { kind: 'archetype' as const, archetype: 'bill-diff' as EntityArchetypeId, key: bid } }
            : undefined,
        } as ExplorerRow,
      };
    })
    .sort((a, b) => b.score - a.score)
    .map((x) => x.row);
}

export function transformBillVersionDiffRows(
  raw: Record<string, unknown>[],
  billRows: Record<string, unknown>[]
): ExplorerRow[] {
  const billMap = buildBillLookupMap(billRows);
  return raw
    .sort((a, b) => {
      const aHasTitle = billMap.has(s(a.bill_id)) ? 1 : 0;
      const bHasTitle = billMap.has(s(b.bill_id)) ? 1 : 0;
      if (bHasTitle !== aHasTitle) return bHasTitle - aHasTitle;
      return (
        n(b.added_count) + n(b.modified_count) + n(b.removed_count) -
        (n(a.added_count) + n(a.modified_count) + n(a.removed_count))
      );
    })
    .map((r, i) => {
      const bid = s(r.bill_id);
      const b = billMap.get(bid);
      const added = n(r.added_count);
      const mod = n(r.modified_count);
      const rem = n(r.removed_count);
      const changed = added + mod + rem;
      const billCode = b ? `${b.code} (${b.congress}th)` : parseBillIdShortLabel(bid);
      const toStage = formatBillVersionCode(s(r.to_version_code));
      return {
        id: `sd-${bid}-${i}`,
        _filterVal: b?.policy || toStage || 'Other',
        cells: {
          bill: billCode,
          title: b?.title || `${billCode} — Version revision`,
          versions: `${formatBillVersionCode(s(r.from_version_code))} → ${toStage}`,
          changes: `+${added} / ~${mod} / -${rem}`,
          date: s(r.to_version_date).slice(0, 10) || '—',
        },
        cellDestinations: bid
          ? {
              bill: { kind: 'archetype', archetype: 'bill-diff', key: bid },
              title: { kind: 'archetype', archetype: 'bill-diff', key: bid },
            }
          : undefined,
        sortValues: { changes: changed, date: s(r.to_version_date) },
      };
    });
}

export function transformCongressBillsCatalog(
  subjectRows: Record<string, unknown>[],
  recentBillRows: Record<string, unknown>[],
  queryRaw: string | undefined,
  filterRaw: string | undefined
): {
  rows: ExplorerRow[];
  filterOptions: DashboardExplorerFilterOption[];
  matchedTotal: number;
} {
  const billMeta = new Map<
    string,
    { title: string; sponsor: string; date: string; policy: string; congress: number }
  >();
  for (const r of recentBillRows) {
    const bid = s(r.bill_id);
    if (!bid) continue;
    billMeta.set(bid, {
      title: s(r.title),
      sponsor: s(r.sponsor_full_name) ? normalizeDisplayName(s(r.sponsor_full_name)) : '',
      date: s(r.latest_action_date).slice(0, 10),
      policy: s(r.policy_area),
      congress: Math.round(n(r.congress)),
    });
  }

  const congressCounts = new Map<number, number>();
  const q = (queryRaw ?? '').trim().toLowerCase();
  const qTerms = q ? q.split(/\s+/).filter(Boolean) : [];
  const filter = (filterRaw ?? 'all').trim();
  const filterCongressMatch = filter !== 'all' ? filter.match(/(\d{2,3})/) : null;
  const targetCongress = filterCongressMatch ? Number(filterCongressMatch[1]) : null;

  const seenIds = new Set<string>();
  const matched: Array<{
    billId: string;
    congress: number;
    subjects: string[];
    meta?: { title: string; sponsor: string; date: string; policy: string; congress: number };
    exactSubjectHit: boolean;
  }> = [];

  for (const r of subjectRows) {
    const bid = s(r.bill_id);
    if (!bid || seenIds.has(bid)) continue;
    seenIds.add(bid);
    const congress = Number(bid.split('-')[0]);
    if (!Number.isInteger(congress) || congress < 90) continue;
    congressCounts.set(congress, (congressCounts.get(congress) ?? 0) + 1);
    if (targetCongress !== null && congress !== targetCongress) continue;

    const rawSubs = Array.isArray(r.subjects)
      ? Array.from(new Set((r.subjects as unknown[]).map((x) => s(x)).filter(Boolean)))
      : [];
    const meta = billMeta.get(bid);

    let exactSubjectHit = false;
    if (qTerms.length > 0) {
      exactSubjectHit = rawSubs.some((sub) => sub.toLowerCase() === q);
      if (!exactSubjectHit) {
        const hay = [
          bid,
          formatBillIdLabel(bid),
          meta?.title ?? '',
          meta?.sponsor ?? '',
          meta?.policy ?? '',
          rawSubs.join(' '),
        ]
          .join(' ')
          .toLowerCase();
        if (!qTerms.every((t) => hay.includes(t))) continue;
      }
    }
    matched.push({ billId: bid, congress, subjects: rawSubs, meta, exactSubjectHit });
  }

  for (const [bid, meta] of billMeta.entries()) {
    if (seenIds.has(bid)) continue;
    const congress = meta.congress || Number(bid.split('-')[0]);
    if (!Number.isInteger(congress) || congress < 90) continue;
    congressCounts.set(congress, (congressCounts.get(congress) ?? 0) + 1);
    if (targetCongress !== null && congress !== targetCongress) continue;
    if (qTerms.length > 0) {
      const hay = [bid, formatBillIdLabel(bid), meta.title, meta.sponsor, meta.policy]
        .join(' ')
        .toLowerCase();
      if (!qTerms.every((t) => hay.includes(t))) continue;
    }
    matched.push({
      billId: bid,
      congress,
      subjects: meta.policy ? [meta.policy] : [],
      meta,
      exactSubjectHit: false,
    });
  }

  matched.sort((a, b) => {
    if (a.exactSubjectHit !== b.exactSubjectHit) return a.exactSubjectHit ? -1 : 1;
    if (b.congress !== a.congress) return b.congress - a.congress;
    const aTitled = a.meta?.title ? 1 : 0;
    const bTitled = b.meta?.title ? 1 : 0;
    if (bTitled !== aTitled) return bTitled - aTitled;
    const dateCmp = (b.meta?.date ?? '').localeCompare(a.meta?.date ?? '');
    if (dateCmp !== 0) return dateCmp;
    return b.billId.localeCompare(a.billId);
  });

  const filterOptions: DashboardExplorerFilterOption[] = Array.from(congressCounts.entries())
    .sort(([a], [b]) => b - a)
    .slice(0, 20)
    .map(([cong, count]) => ({
      value: formatCongressFilter(cong),
      label: formatCongressSession(cong),
      count,
    }));

  const rows: ExplorerRow[] = matched.slice(0, 3000).map((item) => {
    const billLabel = formatBillIdLabel(item.billId);
    const filterVal = formatCongressFilter(item.congress);
    const subjectLine =
      item.subjects.slice(0, 3).join(' · ') || item.meta?.policy || 'Federal legislation';
    const titleText = item.meta?.title || `${billLabel} — ${subjectLine}`;
    const ext = composeCongressBillUrl(item.billId);
    return {
      id: `bill-${item.billId}`,
      _filterVal: filterVal,
      _searchBlob: [
        item.billId,
        billLabel,
        titleText,
        item.meta?.sponsor ?? '',
        item.subjects.join(' '),
        filterVal,
      ]
        .join(' ')
        .toLowerCase(),
      cells: {
        bill: billLabel,
        title: titleText,
        congress: formatCongressSession(item.congress),
        subjects: subjectLine,
        action: item.meta?.date || 'Congress.gov',
      },
      cellSubtext: item.meta?.sponsor ? { title: `Sponsor: ${item.meta.sponsor}` } : undefined,
      cellDestinations: {
        bill: { kind: 'archetype', archetype: 'bill-diff', key: item.billId, label: `Open bill profile for ${billLabel}` },
        title: { kind: 'archetype', archetype: 'bill-diff', key: item.billId, label: `Open bill profile for ${billLabel}` },
      },
      cellHrefs:
        !item.meta?.date && ext
          ? { action: { url: ext.url, label: ext.label, external: true } }
          : undefined,
      sortValues: { congress: item.congress, action: item.meta?.date || String(item.congress) },
    };
  });

  return { rows, filterOptions, matchedTotal: matched.length };
}

export async function buildCongressBillsDataset(
  queryRaw: string | undefined,
  filterRaw: string | undefined
): Promise<ExplorerDataset> {
  const manifest = await getLiveManifest();
  const tableCount = (tbl: string): number => manifest.tableRowCounts[tbl] ?? 0;

  const [subjectsRes, recentBillsRes] = await Promise.all([
    readBoundedParquetSlice(
      manifest,
      'bill_subjects',
      ['bill_id', 'subjects'],
      250000,
      250000,
      { fromHead: true }
    ).catch((err) => {
      logDegradedRead('dashboardExplorer', 'bill_subjects', err);
      return { rows: [] as Record<string, unknown>[], totalRows: 0, sampled: false };
    }),
    readBoundedParquetSlice(
      manifest,
      'congress_bills',
      ['bill_id', 'congress', 'bill_type', 'bill_number', 'title', 'sponsor_full_name', 'latest_action_date', 'policy_area'],
      12000,
      15000,
      { fromHead: true }
    ).catch((err) => {
      logDegradedRead('dashboardExplorer', 'congress_bills', err);
      return { rows: [] as Record<string, unknown>[], totalRows: 0, sampled: false };
    }),
  ]);

  const { rows, filterOptions, matchedTotal } = transformCongressBillsCatalog(
    subjectsRes.rows,
    recentBillsRes.rows,
    queryRaw,
    filterRaw
  );

  return {
    title: 'Explore congressional bills and resolutions',
    subtitle: 'Browse legislation across Congresses (103rd–119th) by policy subject, bill number, or Congress session — select any bill to open its legislative profile.',
    searchPlaceholder: 'Search policy subject, bill number, title, or sponsor (e.g. Medicare, H.R. 1, Energy)…',
    sourceTable: 'bill_subjects',
    tabs: BILL_DIFFS_TABS,
    activeTab: 'bills',
    filterLabel: 'Congress',
    filterOptions,
    sourceTotalRows: Math.max(tableCount('congress_bills'), tableCount('bill_subjects')),
    scannedRows: subjectsRes.rows.length + recentBillsRes.rows.length,
    sliceOrder: 'first',
    scopeNote:
      matchedTotal > 3000
        ? `Showing top 3,000 of ${matchedTotal.toLocaleString('en-US')} matching bills. Narrow by Congress or subject.`
        : undefined,
    columns: [
      { key: 'bill', label: 'Bill', mono: true },
      { key: 'title', label: 'Title and sponsor' },
      { key: 'congress', label: 'Congress' },
      { key: 'subjects', label: 'CRS subjects' },
      { key: 'action', label: 'Latest action', mono: true },
    ],
    rows,
  };
}

export async function loadBillDiffsExplorer(
  ctx: ExplorerLoaderContext
): Promise<ExplorerDataset> {
  const activeTab = BILL_DIFFS_TABS.some((t) => t.id === ctx.requestedTab)
    ? ctx.requestedTab!
    : 'diffs';

  const billRows = await readExplorerSliceRows(
    ctx.manifest,
    'congress_bills',
    ['bill_id', 'congress', 'bill_type', 'bill_number', 'title', 'policy_area'],
    10000,
    15000,
    { fromHead: true }
  ).catch(warnEmpty('dashboardExplorer', 'slice'));

  if (activeTab === 'sections') {
    const raw = await readExplorerSliceRows(
      ctx.manifest,
      'section_diff_items',
      ['bill_id', 'from_version_code', 'to_version_code', 'op', 'section_number', 'heading', 'financial_amounts_changed'],
      2500,
      3500
    ).catch(warnEmpty('dashboardExplorer', 'slice'));
    const rows = transformBillSectionDiffItemRows(raw, billRows);
    return {
      title: 'Explore bill version changes and section diffs',
      subtitle: 'Individual statutory sections added, modified, or removed between sequential versions of congressional bills.',
      searchPlaceholder: 'Search bill number, section heading, or policy topic…',
      sourceTable: 'section_diff_items',
      tabs: BILL_DIFFS_TABS,
      activeTab,
      filterLabel: 'Change type',
      filterOptions: topFilterOptions(rows.map((r) => r._filterVal || '')),
      sourceTotalRows: ctx.tableCount('section_diff_items'),
      scannedRows: raw.length,
      columns: [
        { key: 'bill', label: 'Bill' },
        { key: 'section', label: 'Section and heading' },
        { key: 'versions', label: 'Versions' },
        { key: 'op', label: 'Change' },
        { key: 'dollarFlag', label: 'Fiscal flag' },
      ],
      rows,
    };
  }

  const raw = await readExplorerSliceRows(
    ctx.manifest,
    'section_diffs',
    ['bill_id', 'from_version_code', 'to_version_code', 'to_version_date', 'added_count', 'modified_count', 'removed_count', 'item_count'],
    2000,
    3000
  ).catch(warnEmpty('dashboardExplorer', 'slice'));
  const rows = transformBillVersionDiffRows(raw, billRows);
  return {
    title: 'Explore bill version changes and section diffs',
    subtitle: 'Congressional bill version pairs joined with full bill titles — click any bill to inspect section-by-section diffs.',
    searchPlaceholder: 'Search bill number, title, or version stage (e.g. H.R., Appropriations, Enrolled)…',
    sourceTable: 'section_diffs',
    tabs: BILL_DIFFS_TABS,
    activeTab,
    filterLabel: 'Policy area or stage',
    filterOptions: topFilterOptions(rows.map((r) => r._filterVal || '')),
    sourceTotalRows: ctx.tableCount('section_diffs'),
    scannedRows: raw.length,
    columns: [
      { key: 'bill', label: 'Bill', mono: true },
      { key: 'title', label: 'Bill title' },
      { key: 'versions', label: 'Version transition' },
      { key: 'changes', label: 'Added, modified, removed', align: 'right', mono: true },
      { key: 'date', label: 'Version date', mono: true },
    ],
    rows,
  };
}
