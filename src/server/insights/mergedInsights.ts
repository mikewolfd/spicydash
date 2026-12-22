import type { DdkTableRef } from '../../types/navigation.ts';
import type { ComparisonChartSection, DataTableSection, KeyStat } from '../../types/visualizations.ts';
import type { InsightDashboard } from '../../types/entities.ts';
import { getDashboardCatalogEntry } from '../../data/dashboardCatalog.ts';
import { DASHBOARD_DIRECTORY_BY_ID } from '../../data/dashboardDirectory.ts';
import { extractSourceTableFromNote } from '../../utils/homepageFormatting.ts';
import { BANKRUPTCY_DATE_CHART_ID, BANKRUPTCY_UNDATED_LABEL } from './extended/corporateDistress.ts';
import { partOf, takeawayList } from './findings.ts';

type PartsMap = ReadonlyMap<string, InsightDashboard>;

function pickLatestDisplayDate(dates: string[]): string {
  let bestStr = '';
  let bestMs = -Infinity;
  for (const raw of dates) {
    const trimmed = raw.trim();
    if (!trimmed) continue;
    const ms = Date.parse(trimmed);
    if (!Number.isNaN(ms)) {
      if (ms > bestMs) {
        bestMs = ms;
        bestStr = trimmed;
      }
    } else if (!bestStr) {
      bestStr = trimmed;
    }
  }
  return bestStr;
}

function dedupeInsightTables(lists: DataTableSection[][]): DataTableSection[] {
  const seen = new Set<string>();
  const out: DataTableSection[] = [];
  for (const list of lists) {
    for (const tbl of list) {
      if (seen.has(tbl.id)) continue;
      seen.add(tbl.id);
      out.push(tbl);
    }
  }
  return out;
}

function dedupeInsightSources(lists: DdkTableRef[][]): DdkTableRef[] {
  const seen = new Set<string>();
  const out: DdkTableRef[] = [];
  for (const list of lists) {
    for (const src of list) {
      const key = `${src.tableName}::${src.plainRole}`;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(src);
    }
  }
  return out;
}

function dedupeTextList(lists: string[][]): string[] {
  return Array.from(new Set(lists.flat().filter(Boolean)));
}

function ensureStatSourceNote(stat: KeyStat, fallbackTable?: string): KeyStat {
  if (extractSourceTableFromNote(stat.stafferNote)) {
    return stat;
  }
  if (!fallbackTable) {
    return stat;
  }
  const existing = stat.stafferNote?.trim();
  return {
    ...stat,
    stafferNote: existing ? `${fallbackTable} · ${existing}` : fallbackTable,
  };
}

function withSourceTable(stats: KeyStat[], sourceTable?: string): KeyStat[] {
  return stats.map((st) => ensureStatSourceNote(st, sourceTable));
}

function dedupeStats(stats: KeyStat[]): KeyStat[] {
  const seen = new Set<string>();
  const out: KeyStat[] = [];
  for (const st of stats) {
    const key = st.label.trim().toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(st);
  }
  return out;
}

/** Every source keeps its own chart. The first one with bars leads the page. */
function orderCharts(
  parts: InsightDashboard[]
): Pick<InsightDashboard, 'comparisonChart' | 'supportingCharts'> {
  const charts = parts
    .flatMap((p): ComparisonChartSection[] => [p.comparisonChart, ...(p.supportingCharts ?? [])])
    .filter((chart) => chart.points.length > 0);
  const [lead, ...rest] = charts;
  return { comparisonChart: lead ?? parts[0].comparisonChart, supportingCharts: rest };
}

function applyCanonicalMeta(base: InsightDashboard, slug: string): InsightDashboard {
  const entry = getDashboardCatalogEntry(slug);
  return {
    ...base,
    id: slug,
    title: entry?.title ?? base.title,
    cardSummary: entry?.cardSummary ?? base.cardSummary,
    searchKeywords: entry ? [...entry.searchKeywords] : base.searchKeywords,
  };
}

function mergeDashboardParts(opts: {
  slug: string;
  base: InsightDashboard;
  primary: InsightDashboard;
  secondary?: InsightDashboard;
  kicker: string;
  plainSummary: string;
  stats: KeyStat[];
  tables: DataTableSection[];
}): InsightDashboard {
  const parts = [opts.primary, opts.secondary].filter((p): p is InsightDashboard => Boolean(p));
  const merged = applyCanonicalMeta(opts.base, opts.slug);
  const updatedDate = pickLatestDisplayDate(parts.map((p) => p.updatedDate).filter(Boolean));
  return {
    ...merged,
    kicker: opts.kicker,
    dataSource: 'live',
    updatedDate,
    releaseId: parts.find((p) => p.releaseId)?.releaseId ?? '',
    cardHeadline: parts.find((p) => p.cardHeadline)?.cardHeadline ?? merged.title,
    plainSummary: opts.plainSummary,
    whyItMatters: parts.map((p) => p.whyItMatters).filter(Boolean).slice(0, 1).join(' '),
    takeaways: dedupeTextList(parts.map((p) => p.takeaways)).slice(0, 6),
    stafferBrief: parts.map((p) => p.stafferBrief).filter(Boolean).join(' '),
    stats: dedupeStats(opts.stats).slice(0, 6),
    ...orderCharts(parts),
    tables: opts.tables,
    relatedRecordIds: dedupeTextList(parts.map((p) => p.relatedRecordIds)),
    ddkTables: dedupeInsightSources(parts.map((p) => p.ddkTables)),
  };
}

function buildLobbyingMerged(base: InsightDashboard, parts: PartsMap): InsightDashboard | null {
  const money = parts.get('insight-money-influence');
  const enf = parts.get('insight-fec-fara-enforcement');
  if (!money) return null;
  return mergeDashboardParts({
    slug: 'lobbying-and-outside-spending',
    base,
    primary: money,
    secondary: enf,
    kicker: 'Elections & lobbying · Senate LDA + FEC',
    plainSummary:
      'Compare Senate lobbying spending, FEC outside election spending, and campaign-finance enforcement records in one place. Use the tabs below to search policy-issue lobbying filings, independent spenders, FEC legal matters, and LD-203 conviction disclosures.',
    stats: [
      ...withSourceTable(money.stats.slice(0, 3), money.ddkTables[0]?.tableName),
      ...withSourceTable(enf?.stats.slice(0, 2) ?? [], enf?.ddkTables[0]?.tableName),
    ],
    tables: dedupeInsightTables([money.tables, enf?.tables ?? []]),
  });
}

function buildCampaignCommitteesMerged(base: InsightDashboard, parts: PartsMap): InsightDashboard | null {
  const jfc = parts.get('insight-jfc-coalitions');
  const irs = parts.get('insight-nonprofit-grant-flow');
  const primary = jfc ?? irs;
  if (!primary) return null;
  return mergeDashboardParts({
    slug: 'campaign-committees-and-groups',
    base,
    primary,
    secondary: jfc ? irs : undefined,
    kicker: 'Elections & lobbying · FEC + IRS Form 8872',
    plainSummary:
      'Compare federal campaign committees and joint fundraising coalitions alongside IRS Section 527 political organizations. Every committee record, 527 group, Schedule A contribution, and Schedule B expenditure stays searchable underneath.',
    stats: [
      ...withSourceTable(jfc?.stats.slice(0, 3) ?? [], jfc?.ddkTables[0]?.tableName),
      ...withSourceTable(irs?.stats.slice(0, 3) ?? [], irs?.ddkTables[0]?.tableName),
    ],
    tables: dedupeInsightTables([jfc?.tables ?? [], irs?.tables ?? []]),
  });
}

function buildCompanyOwnershipMerged(base: InsightDashboard, parts: PartsMap): InsightDashboard | null {
  const shadow = parts.get('insight-corporate-shadow-footprint');
  const interlock = parts.get('insight-ownership-interlocks');
  const primary = shadow ?? interlock;
  if (!primary) return null;
  return mergeDashboardParts({
    slug: 'company-ownership-and-boards',
    base,
    primary,
    secondary: shadow ? interlock : undefined,
    kicker: 'Companies & ownership · Corporate trees + SEC governance',
    plainSummary:
      'See how companies connect through parent-subsidiary trees, corporate-sponsored PACs, 10% beneficial owners, and shared board directors. Switch tabs underneath to explore ownership hierarchies or board and officer interlocks.',
    stats: [
      ...withSourceTable(shadow?.stats.slice(0, 2) ?? [], shadow?.ddkTables[0]?.tableName),
      ...withSourceTable(interlock?.stats.slice(0, 2) ?? [], interlock?.ddkTables[0]?.tableName),
    ],
    tables: dedupeInsightTables([shadow?.tables ?? [], interlock?.tables ?? []]),
  });
}

function buildSecReportsSplit(base: InsightDashboard, parts: PartsMap): InsightDashboard | null {
  const distress = parts.get('insight-corporate-distress');
  if (!distress) return null;
  const secStats = distress.stats.filter((s) => /sec/i.test(s.label));
  const secTables = distress.tables.filter((t) => /sec/i.test(t.id) || /sec/i.test(t.sourceTable ?? ''));
  const secSources = distress.ddkTables.filter((d) => /sec/i.test(d.tableName));
  const filingVal = secStats[0]?.value ?? '0';
  const factsVal = secStats[1]?.value ?? '0';
  const topForm = distress.comparisonChart.points[0];
  return {
    ...applyCanonicalMeta(base, 'sec-corporate-reports'),
    kicker: 'Companies & ownership · SEC EDGAR',
    dataSource: 'live',
    updatedDate: distress.updatedDate,
    releaseId: distress.releaseId,
    cardHeadline: `${filingVal} SEC filings and ${factsVal} reported financial facts`,
    plainSummary:
      'Public companies file periodic reports with the SEC alongside structured XBRL financial facts. This dashboard separates live corporate SEC reports from federal bankruptcy dockets so you can inspect form frequency and reported balance-sheet values directly.',
    whyItMatters: '',
    takeaways: takeawayList(
      topForm &&
        `${topForm.label} is the most common filing: ${partOf(topForm.primaryValue, secStats[0]?.numericValue ?? 0, 'SEC filings')}.`,
      'Filings and financial facts come from separate extracts. Several facts can come from one filing, so the two counts should not be compared.'
    ),
    stats: secStats,
    comparisonChart: distress.comparisonChart,
    tables: secTables,
    ddkTables: secSources.length > 0 ? secSources : distress.ddkTables,
  };
}

function buildBankruptcySplit(base: InsightDashboard, parts: PartsMap): InsightDashboard | null {
  const distress = parts.get('insight-corporate-distress');
  if (!distress) return null;
  const bkStats = distress.stats.filter((s) => !/sec/i.test(s.label));
  const bkSources = distress.ddkTables.filter((d) => /bankruptcy/i.test(d.tableName));
  const docketsVal = bkStats[0]?.value ?? '0';
  const snapDate = bkStats[1]?.value ?? '2022';
  const dateChart = distress.supportingCharts?.find((c) => c.id === BANKRUPTCY_DATE_CHART_ID);
  if (!dateChart) return null;
  const undated = dateChart.points.find((p) => p.label === BANKRUPTCY_UNDATED_LABEL)?.primaryValue ?? 0;
  return {
    ...applyCanonicalMeta(base, 'bankruptcy-filings'),
    kicker: 'Companies & ownership · CourtListener Bankruptcy Archive',
    dataSource: 'live',
    updatedDate: distress.updatedDate,
    releaseId: distress.releaseId,
    cardHeadline: `${docketsVal} bankruptcy dockets in the ${snapDate} archive snapshot`,
    plainSummary: `This archive holds ${docketsVal} named federal bankruptcy court dockets from the CourtListener ${snapDate} snapshot. It is kept separate from live SEC corporate filings because the datasets do not cross-link issuers to bankruptcy cases.`,
    whyItMatters: '',
    takeaways: takeawayList(
      undated > 0 &&
        `${partOf(undated, bkStats[0]?.numericValue ?? 0, 'dockets')} have no filing date, so a search by date misses them.`,
      `Cases added after the ${snapDate} snapshot are not included.`
    ),
    stats: withSourceTable(bkStats, 'courtlistener_bankruptcy_dockets'),
    comparisonChart: dateChart,
    tables: [],
    ddkTables: bkSources.length > 0 ? bkSources : distress.ddkTables,
  };
}

function buildOfficialDisclosuresMerged(base: InsightDashboard, parts: PartsMap): InsightDashboard | null {
  const trading = parts.get('insight-three-branch-trading');
  const judicial = parts.get('insight-judicial-recusal');
  const primary = trading ?? judicial;
  if (!primary) return null;
  return mergeDashboardParts({
    slug: 'official-financial-disclosures',
    base,
    primary,
    secondary: trading ? judicial : undefined,
    kicker: 'Ethics & disclosures · Congress + Executive + Judiciary',
    plainSummary:
      'Review financial disclosures across all three branches of federal government in one place: Senate and House STOCK Act trades, executive branch OGE Form 278-T filings, and federal judge travel reimbursements and reported gifts.',
    stats: [
      ...withSourceTable(trading?.stats.slice(0, 3) ?? [], trading?.ddkTables[0]?.tableName),
      ...withSourceTable(judicial?.stats.slice(0, 2) ?? [], judicial?.ddkTables[0]?.tableName),
    ],
    tables: dedupeInsightTables([trading?.tables ?? [], judicial?.tables ?? []]),
  });
}

function buildFormerOfficialsMerged(base: InsightDashboard, parts: PartsMap): InsightDashboard | null {
  const conflicts = parts.get('insight-pre-flagged-conflicts');
  const revDoor = parts.get('insight-revolving-door');
  const primary = conflicts ?? revDoor;
  if (!primary) return null;
  return mergeDashboardParts({
    slug: 'former-officials-and-data-flags',
    base,
    primary,
    secondary: conflicts ? revDoor : undefined,
    kicker: 'Ethics & disclosures · Revolving door + source record checks',
    plainSummary:
      'Track former federal officials disclosed in lobbying filings alongside source-data discrepancy flags where two public registries disagree on a role or date. Discrepancy flags mark differing source records, not findings of misconduct.',
    stats: [
      ...withSourceTable(conflicts?.stats.slice(0, 3) ?? [], conflicts?.ddkTables[0]?.tableName),
      ...withSourceTable(revDoor?.stats ?? [], revDoor?.ddkTables[0]?.tableName),
    ],
    tables: dedupeInsightTables([conflicts?.tables ?? [], revDoor?.tables ?? []]),
  });
}

function buildHearingsWitnessesMerged(base: InsightDashboard, parts: PartsMap): InsightDashboard | null {
  const hearings = parts.get('insight-hearing-intelligence');
  const revDoor = parts.get('insight-revolving-door');
  const primary = hearings ?? revDoor;
  if (!primary) return null;
  // Both sources list the accepted witness matches, so the page shows that table once.
  const matchTables = hearings?.tables.some((t) => t.id === 'hearing-witness-lobbyist-decisions')
    ? []
    : (revDoor?.tables ?? []);
  const baseStats = withSourceTable(
    primary.stats,
    primary.ddkTables[0]?.tableName
  );
  return mergeDashboardParts({
    slug: 'hearings-and-witnesses',
    base,
    primary,
    secondary: hearings ? revDoor : undefined,
    kicker: 'Congress & laws · Committee hearings + witnesses',
    plainSummary:
      'Search House, Senate, and Joint committee hearing recordings alongside congressional witness appearances matched to registered lobbyist disclosures. One person can testify multiple times, so recordings and witness appearances are counted separately.',
    stats: baseStats,
    tables: dedupeInsightTables([hearings?.tables ?? [], matchTables]),
  });
}

const MERGED_BUILDERS: Record<
  string,
  (base: InsightDashboard, parts: PartsMap) => InsightDashboard | null
> = {
  'lobbying-and-outside-spending': buildLobbyingMerged,
  'campaign-committees-and-groups': buildCampaignCommitteesMerged,
  'company-ownership-and-boards': buildCompanyOwnershipMerged,
  'sec-corporate-reports': buildSecReportsSplit,
  'bankruptcy-filings': buildBankruptcySplit,
  'official-financial-disclosures': buildOfficialDisclosuresMerged,
  'former-officials-and-data-flags': buildFormerOfficialsMerged,
  'hearings-and-witnesses': buildHearingsWitnessesMerged,
};

export function getRequiredLegacyIdsForSlug(slug: string): string[] {
  const entry = getDashboardCatalogEntry(slug);
  if (!entry) return [];
  if (slug === 'former-officials-and-data-flags') {
    return ['insight-pre-flagged-conflicts', 'insight-revolving-door'];
  }
  if (slug === 'hearings-and-witnesses') {
    return ['insight-hearing-intelligence', 'insight-revolving-door'];
  }
  return [...entry.legacyIds];
}

function listMissingSources(slug: string, parts: PartsMap): string[] {
  return dedupeTextList(
    getRequiredLegacyIdsForSlug(slug).map((id) => {
      const part = parts.get(id);
      return part ? (part.missingSources ?? []) : [DASHBOARD_DIRECTORY_BY_ID.get(id)?.title ?? id];
    })
  );
}

/** Builds a dashboard from the parts that loaded and names the ones that did not. */
export function buildCanonicalDashboardFromParts(
  slug: string,
  base: InsightDashboard,
  parts: PartsMap
): InsightDashboard | null {
  const dashboard = buildFromAvailableParts(slug, base, parts);
  if (!dashboard) return null;
  const missingSources = listMissingSources(slug, parts);
  return missingSources.length > 0 ? { ...dashboard, missingSources } : dashboard;
}

function buildFromAvailableParts(
  slug: string,
  base: InsightDashboard,
  parts: PartsMap
): InsightDashboard | null {
  const customBuilder = MERGED_BUILDERS[slug];
  if (customBuilder) {
    return customBuilder(base, parts);
  }
  const entry = getDashboardCatalogEntry(slug);
  if (!entry) return null;
  const source = parts.get(entry.primaryLegacyId);
  if (!source) return null;
  return {
    ...source,
    ...applyCanonicalMeta(source, slug),
    dataSource: 'live',
  };
}
