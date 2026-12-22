import type { DdkTableRef } from '../../types/navigation.ts';
import type { ComparisonPoint, DataTableSection, KeyStat } from '../../types/visualizations.ts';
import type { InsightDashboard } from '../../types/entities.ts';
import { getDashboardCatalogEntry } from '../../data/dashboardCatalog.ts';
import { extractSourceTableFromNote } from '../../utils/homepageFormatting.ts';

type PartsMap = ReadonlyMap<string, InsightDashboard>;

function getStatNumericValue(stat: KeyStat | undefined): number | null {
  if (!stat) return null;
  if (typeof stat.numericValue === 'number' && Number.isFinite(stat.numericValue)) {
    return stat.numericValue;
  }
  return null;
}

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

function buildSummaryBarPoints(
  items: Array<{ label: string; stat?: KeyStat; note?: string }>
): ComparisonPoint[] {
  const out: ComparisonPoint[] = [];
  for (const item of items) {
    const numeric = getStatNumericValue(item.stat);
    if (numeric === null || numeric <= 0) continue;
    out.push({
      label: item.label,
      primaryValue: numeric,
      primaryLabel: item.stat?.value ?? numeric.toLocaleString('en-US'),
      meta: item.note ?? item.stat?.plainNote,
    });
  }
  return out;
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
  chartTitle: string;
  chartSubtitle: string;
  chartPoints: ComparisonPoint[];
  chartOverride?: InsightDashboard['comparisonChart'];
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
    comparisonChart:
      opts.chartOverride ?? {
        id: `${opts.slug}-summary-chart`,
        title: opts.chartTitle,
        subtitle: opts.chartSubtitle,
        primarySeriesName: 'Records',
        unit: 'count',
        sourceTable: parts[0]?.comparisonChart.sourceTable,
        points: opts.chartPoints.length > 0 ? opts.chartPoints : opts.primary.comparisonChart.points,
      },
    tables: opts.tables,
    relatedRecordIds: dedupeTextList(parts.map((p) => p.relatedRecordIds)),
    ddkTables: dedupeInsightSources(parts.map((p) => p.ddkTables)),
  };
}

function buildLobbyingMerged(base: InsightDashboard, parts: PartsMap): InsightDashboard | null {
  const money = parts.get('insight-money-influence');
  const enf = parts.get('insight-fec-fara-enforcement');
  if (!money) return null;
  // Keep dollar charts strictly on a USD scale (never mix dollars with matter counts).
  return mergeDashboardParts({
    slug: 'lobbying-and-outside-spending',
    base,
    primary: money,
    secondary: enf,
    kicker: 'Elections & lobbying · Senate LDA + FEC',
    plainSummary:
      'Compare Senate lobbying spending, FEC outside election spending, and campaign-finance enforcement records in one place. Use the tabs below to search policy-issue lobbying filings, independent spenders, FEC legal matters, and LD-203 conviction disclosures.',
    chartTitle: money.comparisonChart.title,
    chartSubtitle: money.comparisonChart.subtitle,
    chartPoints: [],
    chartOverride: money.comparisonChart.points.length > 0 ? money.comparisonChart : undefined,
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
  const irsReportsStat = irs?.stats[0];
  const irsOrgsStat = irs?.stats.find((s) => /organizations/i.test(s.label));
  const irsAmendmentsStat = irs?.stats.find((s) => /amendments/i.test(s.label));
  const jfcPrincipalStat = jfc?.stats.find((s) => /principal committee/i.test(s.label)) ?? jfc?.stats[0];
  const jfcAuthStat = jfc?.stats.find((s) => /authorized committee/i.test(s.label)) ?? jfc?.stats[1];
  return mergeDashboardParts({
    slug: 'campaign-committees-and-groups',
    base,
    primary,
    secondary: jfc ? irs : undefined,
    kicker: 'Elections & lobbying · FEC + IRS Form 8872',
    plainSummary:
      'Compare federal campaign committees and joint fundraising coalitions alongside IRS Section 527 political organizations. Every committee record, 527 group, Schedule A contribution, and Schedule B expenditure stays searchable underneath.',
    chartTitle: 'Scale across FEC committee links and IRS 527 Form 8872 filings',
    chartSubtitle: 'Separate counts from FEC committee link records and IRS Section 527 periodic reports.',
    chartPoints: buildSummaryBarPoints([
      ...(jfcPrincipalStat ? [{ label: jfcPrincipalStat.label, stat: jfcPrincipalStat }] : []),
      ...(jfcAuthStat ? [{ label: jfcAuthStat.label, stat: jfcAuthStat }] : []),
      ...(irsReportsStat ? [{ label: `IRS 527 ${irsReportsStat.label}`, stat: irsReportsStat }] : []),
      ...(irsOrgsStat ? [{ label: 'IRS 527 organizations', stat: irsOrgsStat }] : []),
      ...(irsAmendmentsStat ? [{ label: 'IRS 527 amendments', stat: irsAmendmentsStat }] : []),
    ]),
    stats: [
      ...withSourceTable(jfc?.stats.slice(0, 2) ?? [], jfc?.ddkTables[0]?.tableName),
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
    chartTitle: 'Corporate hierarchy and board governance links',
    chartSubtitle: 'Combined record counts from parent/PAC links and SEC ownership/board disclosures.',
    chartPoints: buildSummaryBarPoints([
      { label: shadow?.stats[0]?.label ?? 'Parent links', stat: shadow?.stats[0] },
      { label: shadow?.stats[1]?.label ?? 'Connected PACs', stat: shadow?.stats[1] },
      { label: interlock?.stats[0]?.label ?? 'Ownership links', stat: interlock?.stats[0] },
      { label: interlock?.stats[1]?.label ?? 'Board links', stat: interlock?.stats[1] },
    ]),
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
    takeaways: [
      `The live extract covers ${filingVal} SEC filings with direct links to EDGAR.`,
      `${factsVal} structured financial facts are searchable on the SEC financial facts tab.`,
    ],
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
  return {
    ...applyCanonicalMeta(base, 'bankruptcy-filings'),
    kicker: 'Companies & ownership · CourtListener Bankruptcy Archive',
    dataSource: 'live',
    updatedDate: distress.updatedDate,
    releaseId: distress.releaseId,
    cardHeadline: `${docketsVal} bankruptcy dockets in the ${snapDate} archive snapshot`,
    plainSummary: `This archive holds ${docketsVal} named federal bankruptcy court dockets from the CourtListener ${snapDate} snapshot. It is kept separate from live SEC corporate filings because the datasets do not cross-link issuers to bankruptcy cases.`,
    whyItMatters: '',
    takeaways: [
      `Snapshot date: ${snapDate}. Cases outside that snapshot are not included here.`,
      'Use the docket explorer below to search by debtor name or filter by federal bankruptcy court.',
    ],
    stats: withSourceTable(bkStats, 'courtlistener_bankruptcy_dockets'),
    comparisonChart: {
      id: 'bankruptcy-snapshot-chart',
      title: 'Bankruptcy docket archive snapshot',
      subtitle: `Total named bankruptcy dockets stored in the ${snapDate} CourtListener snapshot.`,
      primarySeriesName: 'Dockets',
      unit: 'count',
      sourceTable: 'courtlistener_bankruptcy_dockets',
      points: buildSummaryBarPoints([{ label: `Archive dockets (${snapDate})`, stat: bkStats[0] }]),
    },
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
    chartTitle: 'Disclosure volume across the three branches',
    chartSubtitle: 'Reported records from Congress, executive branch filings, and judicial travel and gift disclosures.',
    chartPoints: buildSummaryBarPoints([
      ...(trading?.stats.slice(0, 3).map((st) => ({ label: st.label, stat: st })) ?? []),
      ...(judicial?.stats.slice(0, 2).map((st) => ({ label: st.label, stat: st })) ?? []),
    ]),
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
  const formerStats = revDoor?.stats.filter((s) => !/transaction|judge/i.test(s.label)) ?? [];
  const revTables = (revDoor?.tables ?? []).filter((t) => t.id !== 'live-senate-stock-trades');
  return mergeDashboardParts({
    slug: 'former-officials-and-data-flags',
    base,
    primary,
    secondary: conflicts ? revDoor : undefined,
    kicker: 'Ethics & disclosures · Revolving door + source record checks',
    plainSummary:
      'Track former federal officials disclosed in lobbying filings alongside source-data discrepancy flags where two public registries disagree on a role or date. Discrepancy flags mark differing source records, not findings of misconduct.',
    chartTitle: 'Former officials and source discrepancy flags',
    chartSubtitle: 'Counts across disclosed former officials, witness matches, and flagged record disagreements.',
    chartPoints: buildSummaryBarPoints([
      ...(conflicts?.stats.slice(0, 2).map((st) => ({ label: st.label, stat: st })) ?? []),
      ...formerStats.slice(0, 2).map((st) => ({ label: st.label, stat: st })),
    ]),
    stats: [
      ...withSourceTable(conflicts?.stats.slice(0, 2) ?? [], conflicts?.ddkTables[0]?.tableName),
      ...withSourceTable(formerStats.slice(0, 2), revDoor?.ddkTables[0]?.tableName),
    ],
    tables: dedupeInsightTables([conflicts?.tables ?? [], revTables]),
  });
}

function buildHearingsWitnessesMerged(base: InsightDashboard, parts: PartsMap): InsightDashboard | null {
  const hearings = parts.get('insight-hearing-intelligence');
  const revDoor = parts.get('insight-revolving-door');
  const primary = hearings ?? revDoor;
  if (!primary) return null;
  const witnessTables = (revDoor?.tables ?? []).filter((t) => t.id === 'live-revolving-matches');
  const baseStats = hearings?.stats.length
    ? withSourceTable(hearings.stats, hearings.ddkTables[0]?.tableName)
    : withSourceTable(
        revDoor?.stats.filter((s) => /witness|match|decision/i.test(s.label)) ?? [],
        revDoor?.ddkTables[0]?.tableName
      );
  const uniqueStats = dedupeStats(baseStats);
  return mergeDashboardParts({
    slug: 'hearings-and-witnesses',
    base,
    primary,
    secondary: hearings ? revDoor : undefined,
    kicker: 'Congress & laws · Committee hearings + witnesses',
    plainSummary:
      'Search House, Senate, and Joint committee hearing recordings alongside congressional witness appearances matched to registered lobbyist disclosures. One person can testify multiple times, so recordings and witness appearances are counted separately.',
    chartTitle: 'Hearing recordings and witness appearance records',
    chartSubtitle: 'Separate counts from indexed committee hearing videos, witness appearances, match decisions, and testimony links.',
    chartPoints: buildSummaryBarPoints(uniqueStats.map((st) => ({ label: st.label, stat: st }))),
    stats: uniqueStats,
    tables: dedupeInsightTables([hearings?.tables ?? [], witnessTables]),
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

export function buildCanonicalDashboardFromParts(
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
