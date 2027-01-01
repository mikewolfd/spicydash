import type { DdkTableRef } from '../../types/navigation.ts';
import type { ComparisonPoint, DataTableSection, KeyStat } from '../../types/visualizations.ts';
import type { InsightDashboard } from '../../types/entities.ts';
import { getDashboardCatalogEntry } from '../../data/dashboardCatalog.ts';
import { formatUtcShortDate } from '../../utils/civicPrimitives.ts';
import { extractSourceTableFromNote } from '../../utils/homepageFormatting.ts';
import { SENATE_TRADES_TABLE_ID, WITNESS_ORGS_TABLE_ID } from './core/revolvingDoorInsight.ts';
import { pickStats } from './insightStats.ts';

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

function dedupeTextList(texts: string[]): string[] {
  return Array.from(new Set(texts.filter(Boolean)));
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

/**
 * The named figures of one source. A source that names none of its figures shows its
 * first ones instead, so a figure is never picked by the wording of its label.
 */
function figuresFrom(part: InsightDashboard | undefined, keys: string[]): KeyStat[] {
  if (!part) return [];
  const named = part.stats.some((stat) => 'key' in stat);
  const chosen = named ? pickStats(part, keys) : part.stats.slice(0, keys.length);
  return withSourceTable(chosen, part.ddkTables[0]?.tableName);
}

function tablesFrom(part: InsightDashboard | undefined, ids: string[]): DataTableSection[] {
  return (part?.tables ?? []).filter((table) => ids.includes(table.id));
}

const asSentence = (text: string): string => (/[.!?]$/.test(text) ? text : `${text}.`);

/**
 * Joins the sources of one page. The first source that loaded leads: its finding is the
 * headline and its chart is the page chart, because that chart answers a question while
 * bars of unrelated record counts do not. A chart of another source can follow it. Text comes only from sources that loaded, so
 * the page never describes data it does not show.
 */
function mergeDashboardParts(opts: {
  slug: string;
  base: InsightDashboard;
  parts: (InsightDashboard | undefined)[];
  kicker: string;
  /** Sources whose findings belong on this page. Defaults to all of them. */
  takeawaysFrom?: (InsightDashboard | undefined)[];
  /** Sources whose chart shows a finding that none of the page's tables show as bars. */
  alsoChart?: (InsightDashboard | undefined)[];
  stats: KeyStat[];
  tables: DataTableSection[][];
}): InsightDashboard | null {
  const parts = opts.parts.filter((part): part is InsightDashboard => Boolean(part));
  const [lead, ...others] = parts;
  if (!lead) return null;
  const merged = applyCanonicalMeta(opts.base, opts.slug);
  const headline = lead.cardHeadline || merged.title;
  const speakers = (opts.takeawaysFrom ?? parts).filter(
    (part): part is InsightDashboard => Boolean(part)
  );
  const charted = (opts.alsoChart ?? []).filter(
    (part): part is InsightDashboard => Boolean(part && part !== lead && part.comparisonChart.points.length > 0)
  );
  return {
    ...merged,
    kicker: opts.kicker,
    dataSource: 'live',
    updatedDate: pickLatestDisplayDate(parts.map((p) => p.updatedDate).filter(Boolean)),
    releaseId: parts.find((p) => p.releaseId)?.releaseId ?? '',
    cardHeadline: headline,
    plainSummary: dedupeTextList([
      lead.cardSummary || asSentence(headline),
      ...others.filter((part) => speakers.includes(part)).map((part) => part.cardSummary),
    ]).join(' '),
    takeaways: dedupeTextList(speakers.flatMap((part) => part.takeaways)),
    stafferBrief: '',
    stats: dedupeStats(opts.stats).slice(0, 6),
    comparisonChart: lead.comparisonChart,
    supportingCharts: charted.map((part) => part.comparisonChart),
    tables: dedupeInsightTables(opts.tables),
    relatedRecordIds: dedupeTextList(parts.flatMap((p) => p.relatedRecordIds)),
    ddkTables: dedupeInsightSources(parts.map((p) => p.ddkTables)),
  };
}

function buildLobbyingMerged(base: InsightDashboard, parts: PartsMap): InsightDashboard | null {
  const money = parts.get('insight-money-influence');
  const enforcement = parts.get('insight-fec-fara-enforcement');
  if (!money) return null;
  return mergeDashboardParts({
    slug: 'lobbying-and-outside-spending',
    base,
    parts: [money, enforcement],
    kicker: 'Elections & lobbying · Senate LDA + FEC',
    alsoChart: [enforcement],
    stats: [
      ...figuresFrom(money, [
        'lobbying-in-house',
        'lobbying-firm-income',
        'outside-spending',
        'outside-opposed',
      ]),
      ...figuresFrom(enforcement, ['fec-matters']),
    ],
    tables: [money.tables, enforcement?.tables ?? []],
  });
}

function buildCampaignCommitteesMerged(base: InsightDashboard, parts: PartsMap): InsightDashboard | null {
  const candidates = parts.get('insight-campaign-fundraisers');
  const jfc = parts.get('insight-jfc-coalitions');
  const irs = parts.get('insight-nonprofit-grant-flow');
  return mergeDashboardParts({
    slug: 'campaign-committees-and-groups',
    base,
    parts: [candidates, jfc, irs],
    kicker: 'Elections & lobbying · FEC + IRS Form 8872',
    stats: [
      ...figuresFrom(candidates, ['candidates-raised', 'candidates-count']),
      ...figuresFrom(jfc, ['joint-committees', 'leadership-pacs']),
      ...figuresFrom(irs, ['irs-organizations', 'irs-reports', 'irs-amendments']),
    ],
    tables: [candidates?.tables ?? [], jfc?.tables ?? [], irs?.tables ?? []],
  });
}

function buildCompanyOwnershipMerged(base: InsightDashboard, parts: PartsMap): InsightDashboard | null {
  const shadow = parts.get('insight-corporate-shadow-footprint');
  const interlock = parts.get('insight-ownership-interlocks');
  return mergeDashboardParts({
    slug: 'company-ownership-and-boards',
    base,
    // Reported stakes lead. The subsidiary ranking mostly shows which companies registered every branch.
    parts: [interlock, shadow],
    kicker: 'Companies & ownership · Corporate trees + SEC governance',
    alsoChart: [shadow],
    stats: [
      ...figuresFrom(shadow, ['subsidiaries', 'sponsored-pacs']),
      ...figuresFrom(interlock, ['owners', 'shared-director-companies']),
    ],
    tables: [shadow?.tables ?? [], interlock?.tables ?? []],
  });
}

function buildSecReportsSplit(base: InsightDashboard, parts: PartsMap): InsightDashboard | null {
  const distress = parts.get('insight-corporate-distress');
  if (!distress) return null;
  const stats = figuresFrom(distress, ['sec-filings', 'sec-facts', 'insider-purchases', 'insider-sales']);
  const [filings] = stats;
  // The scope names the companies and dates, so every line of text carries the limit.
  const scope = filings?.plainNote ?? '';
  return {
    ...applyCanonicalMeta(base, 'sec-corporate-reports'),
    kicker: 'Companies & ownership · SEC EDGAR',
    dataSource: 'live',
    updatedDate: distress.updatedDate,
    releaseId: distress.releaseId,
    cardHeadline: distress.cardHeadline,
    plainSummary: scope,
    takeaways: [],
    stats,
    comparisonChart: distress.comparisonChart,
    tables: tablesFrom(distress, ['sec-filing-coverage']),
    ddkTables: distress.ddkTables.filter((d) => d.tableName.startsWith('sec_')),
  };
}

/** Closed and open cases, the one comparison that the archive supports without reading it all. */
function bankruptcyChartPoints(dockets?: KeyStat, open?: KeyStat): ComparisonPoint[] {
  const total = getStatNumericValue(dockets);
  if (total === null) return [];
  const withoutEnd = getStatNumericValue(open);
  const bars =
    withoutEnd === null
      ? [{ label: 'All cases', value: total }]
      : [
          { label: 'Cases with a closing date', value: total - withoutEnd },
          { label: 'Cases without a closing date', value: withoutEnd },
        ];
  return bars.map(({ label, value }) => ({
    label,
    primaryValue: value,
    primaryLabel: `${value.toLocaleString('en-US')} cases`,
  }));
}

function buildBankruptcySplit(base: InsightDashboard, parts: PartsMap): InsightDashboard | null {
  const distress = parts.get('insight-corporate-distress');
  if (!distress) return null;
  const stats = figuresFrom(distress, [
    'bankruptcy-dockets',
    'bankruptcy-open',
    'bankruptcy-snapshot',
  ]);
  const [dockets] = figuresFrom(distress, ['bankruptcy-dockets']);
  const [open] = pickStats(distress, ['bankruptcy-open']);
  const copied = dockets?.asOfDate ? formatUtcShortDate(dockets.asOfDate, dockets.asOfDate) : '';
  const asOf = copied ? ` as of ${copied}` : '';
  const headline = `Federal court records listed ${dockets?.value ?? 'no'} bankruptcy cases${copied ? ` as of ${copied}` : ''}`;
  return {
    ...applyCanonicalMeta(base, 'bankruptcy-filings'),
    kicker: 'Companies & ownership · CourtListener Bankruptcy Archive',
    dataSource: 'live',
    updatedDate: distress.updatedDate,
    releaseId: distress.releaseId,
    cardHeadline: headline,
    plainSummary: `${headline}. Nothing newer is here.`,
    takeaways: [],
    stats,
    comparisonChart: {
      id: 'bankruptcy-snapshot-chart',
      title: 'Closed and open bankruptcy cases',
      subtitle: `Cases${asOf}. A case without a closing date can still be open, or the date can be missing.`,
      primarySeriesName: 'Cases',
      unit: 'count',
      sourceTable: 'courtlistener_bankruptcy_dockets',
      points: bankruptcyChartPoints(dockets, open),
    },
    tables: [],
    ddkTables: distress.ddkTables.filter((d) => /bankruptcy/i.test(d.tableName)),
  };
}

function buildOfficialDisclosuresMerged(base: InsightDashboard, parts: PartsMap): InsightDashboard | null {
  const trading = parts.get('insight-three-branch-trading');
  const judicial = parts.get('insight-judicial-recusal');
  const largestTrades = tablesFrom(parts.get('insight-revolving-door'), [SENATE_TRADES_TABLE_ID]);
  return mergeDashboardParts({
    slug: 'official-financial-disclosures',
    base,
    parts: [trading, judicial],
    kicker: 'Ethics & disclosures · Congress + Executive + Judiciary',
    alsoChart: [judicial],
    stats: [
      ...figuresFrom(trading, ['senate-trades', 'house-trades', 'executive-trades']),
      ...figuresFrom(judicial, ['judge-reimbursements', 'judge-gifts', 'judge-disclosures']),
    ],
    tables: [largestTrades, trading?.tables ?? [], judicial?.tables ?? []],
  });
}

function buildFormerOfficialsMerged(base: InsightDashboard, parts: PartsMap): InsightDashboard | null {
  const conflicts = parts.get('insight-pre-flagged-conflicts');
  return mergeDashboardParts({
    slug: 'former-officials-and-data-flags',
    base,
    parts: [conflicts],
    kicker: 'Ethics & disclosures · Revolving door + source record checks',
    stats: figuresFrom(conflicts, [
      'former-officials',
      'top-former-employer',
      'disagreements',
      'current-disagreements',
    ]),
    tables: [conflicts?.tables ?? []],
  });
}

function buildHearingsWitnessesMerged(base: InsightDashboard, parts: PartsMap): InsightDashboard | null {
  const hearings = parts.get('insight-hearing-intelligence');
  const found = parts.get('insight-revolving-door');
  // That source also reads senators' trades, which this page doesn't show
  const matches = found && { ...found, ddkTables: found.ddkTables.filter(({ tableName }) => !tableName.startsWith('senate_disclosure')) };
  return mergeDashboardParts({
    slug: 'hearings-and-witnesses',
    base,
    parts: [hearings, matches],
    kicker: 'Congress & laws · Committee hearings + witnesses',
    // Both sources describe the same matches, so only one of them speaks.
    takeawaysFrom: [hearings ?? matches],
    stats: hearings
      ? figuresFrom(hearings, ['witnesses', 'witness-appearances', 'videos'])
      : figuresFrom(matches, ['accepted-matches', 'witness-appearances']),
    tables: [
      hearings?.tables ?? tablesFrom(matches, ['live-revolving-matches']),
      tablesFrom(matches, [WITNESS_ORGS_TABLE_ID]),
    ],
  });
}

const MERGED_BUILDERS: Partial<Record<
  string,
  (base: InsightDashboard, parts: PartsMap) => InsightDashboard | null
>> = {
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
    return ['insight-pre-flagged-conflicts'];
  }
  if (slug === 'official-financial-disclosures') {
    return [...entry.legacyIds, 'insight-revolving-door'];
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
  const entry = getDashboardCatalogEntry(slug);
  if (!entry) return null;
  const customBuilder = MERGED_BUILDERS[slug];
  const source = parts.get(entry.primaryLegacyId);
  if (source?.pending && !entry.optional) return null;
  const page = customBuilder ? customBuilder(base, parts) : source && {
    ...source,
    ...applyCanonicalMeta(source, slug),
    dataSource: source.pending ? ('directory' as const) : ('live' as const),
    ...(source.pending ? { pending: true } : {}),
  };
  if (!page) return null;
  const inputs = customBuilder ? getRequiredLegacyIdsForSlug(slug) : [entry.primaryLegacyId];
  const sampleCoverage = inputs.flatMap((id) => parts.get(id)?.sampleCoverage ?? []);
  if (!sampleCoverage.length) return page;
  return {
    ...page,
    sampleCoverage,
    cardHeadline: `Sampled data · ${page.cardHeadline}`,
    cardSummary: `${page.cardSummary} Some figures use a sample.`,
  };
}
