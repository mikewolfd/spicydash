import type { ComparisonPoint, DataTableSection } from '../../../types/visualizations.ts';
import type { InsightDashboard } from '../../../types/entities.ts';
import {
  stripDisclosureAssetPrefix,
  truncateText,
} from '../../../utils/civicPrimitives.ts';
import { appearanceKey, lobbyistKey, witnessMeasures } from '../../dashboardSources.ts';
import { getWitnessAppearanceDecisions } from '../../graph/graphStore.ts';
import { countStat, rankedBars } from '../insightStats.ts';
import { witnessMatchTable } from '../witnessMatches.ts';
import {
  formatShortDate,
  toIsoDate,
  toNum,
  type CoreInsightLoaderContext,
  type HouseDisclosureReportRow,
  type LiveBuildContext,
  type PersonIdentityDecisionRow,
  type SenateDisclosureReportRow,
  type SenateDisclosureTxRow,
} from './coreTypes.ts';

export const SENATE_TRADES_TABLE_ID = 'live-senate-stock-trades';
export const WITNESS_ORGS_TABLE_ID = 'live-witness-organizations';
const MATCH_TABLE_ID = 'live-revolving-matches';

function assetLabel(trade: SenateDisclosureTxRow): string {
  const ticker = trade.ticker && trade.ticker !== '--' ? ` (${trade.ticker})` : '';
  return `${trade.asset_name}${ticker}`;
}

/** Senate trades are reported in dollar ranges, so the ranking uses the top of each range. */
function buildSenateTradesSection(
  senateTx: SenateDisclosureTxRow[],
  senateReports: SenateDisclosureReportRow[]
): DataTableSection | null {
  const reports = new Map(senateReports.map((r) => [String(r.report_id ?? ''), r]));
  const trades = senateTx
    .filter((t) => toNum(t.amount_upper_usd) > 0 && t.asset_name && t.amount_raw)
    .sort(
      (a, b) =>
        toNum(b.amount_upper_usd) - toNum(a.amount_upper_usd) ||
        toIsoDate(b.transaction_date).localeCompare(toIsoDate(a.transaction_date))
    )
    .slice(0, 8)
    .map((trade) => {
      const report = reports.get(String(trade.report_id ?? ''));
      const senator = [report?.first_name, report?.last_name].filter(Boolean).join(' ').trim();
      return { trade, senator: senator || 'Not reported', url: report?.source_url ?? '' };
    });
  if (trades.length === 0) return null;

  return {
    id: SENATE_TRADES_TABLE_ID,
    title: 'Largest stock trades reported by senators',
    subtitle:
      'Senators report each trade as a dollar range. Ranked by the top of the range, then by date. Trades reported only as "over" an amount have no top and are left out.',
    sourceTable: 'senate_disclosure_transactions',
    columns: [
      { key: 'senator', label: 'Senator' },
      { key: 'asset', label: 'Asset and ticker' },
      { key: 'action', label: 'Type' },
      { key: 'owner', label: 'Owner' },
      { key: 'amount', label: 'Reported range', align: 'right', mono: true },
      { key: 'date', label: 'Trade date', align: 'right', mono: true },
    ],
    rows: trades.map(({ trade, senator, url }, idx) => ({
      id: `live-stx-${idx}`,
      cells: {
        senator,
        asset: assetLabel(trade),
        action: String(trade.transaction_type ?? 'Not reported'),
        owner: String(trade.owner ?? 'Not reported'),
        amount: String(trade.amount_raw),
        date: toIsoDate(trade.transaction_date) || 'Not reported',
      },
      cellHrefs: url.startsWith('https://')
        ? { senator: { url, label: `Open the Senate filing by ${senator}`, external: true } }
        : undefined,
      sortValues: {
        amount: toNum(trade.amount_upper_usd),
        date: toIsoDate(trade.transaction_date),
      },
    })),
    visual: rankedBars(
      'Top of the reported range',
      trades.map(({ trade, senator }, idx) => ({
        id: `live-stx-${idx}`,
        label: truncateText(stripDisclosureAssetPrefix(assetLabel(trade)), 38, '…'),
        sublabel: `${senator} · ${trade.transaction_type ?? 'Type not reported'}`,
        value: toNum(trade.amount_upper_usd),
        valueLabel: String(trade.amount_raw),
        meta: formatShortDate(toIsoDate(trade.transaction_date)),
        detail: `Owner: ${trade.owner ?? 'not reported'}.`,
      }))
    ),
  };
}

interface WitnessOrganization {
  name: string;
  matches: number;
  appearances: Set<string>;
  lobbyists: Set<string>;
}

function countMatchesByOrganization(accepted: PersonIdentityDecisionRow[]): WitnessOrganization[] {
  const byOrg = new Map<string, WitnessOrganization>();
  for (const row of accepted) {
    const name = String(row.witness_org ?? row.stated_org ?? '')
      .trim()
      .replace(/,\s*Washington,?\s*D\.?C\.?$/i, '')
      .replace(/:\s*$/, '')
      .trim();
    if (!name) continue;
    const org = byOrg.get(name) ?? { name, matches: 0, appearances: new Set(), lobbyists: new Set() };
    org.matches += 1;
    const appearance = appearanceKey(row);
    const lobbyist = lobbyistKey(row);
    if (appearance) org.appearances.add(appearance);
    if (lobbyist) org.lobbyists.add(lobbyist);
    byOrg.set(name, org);
  }
  return [...byOrg.values()].sort(
    (a, b) => b.appearances.size - a.appearances.size || a.name.localeCompare(b.name)
  );
}

const lobbyistCount = (org: WitnessOrganization): string =>
  `${org.lobbyists.size} registered ${org.lobbyists.size === 1 ? 'lobbyist' : 'lobbyists'}`;

function witnessOrganizationTable(orgs: WitnessOrganization[]): DataTableSection | null {
  if (orgs.length === 0) return null;
  return {
    id: WITNESS_ORGS_TABLE_ID,
    title: 'Organizations whose registered lobbyists testified most often',
    subtitle:
      'Counts hearing appearances by witnesses confirmed as registered lobbyists. Grouped by the organization name in the witness list, so spelling variations can appear separately.',
    sourceTable: 'spicyentities.witness-appearance-decisions',
    columns: [
      { key: 'org', label: 'Organization' },
      { key: 'appearances', label: 'Hearing appearances', align: 'right', mono: true },
      { key: 'lobbyists', label: 'Registered lobbyists', align: 'right', mono: true },
    ],
    rows: orgs.map((org, idx) => ({
      id: `witness-org-${idx}`,
      cells: {
        org: org.name,
        appearances: org.appearances.size.toLocaleString('en-US'),
        lobbyists: org.lobbyists.size.toLocaleString('en-US'),
      },
      sortValues: { appearances: org.appearances.size, lobbyists: org.lobbyists.size },
    })),
    visual: rankedBars(
      'Hearing appearances',
      orgs.map((org, idx) => ({
        id: `witness-org-${idx}`,
        label: truncateText(org.name, 48, '…'),
        sublabel: lobbyistCount(org),
        value: org.appearances.size,
        valueLabel: `${org.appearances.size.toLocaleString('en-US')} appearances`,
      }))
    ),
  };
}

export function buildRevolvingDoorInsight(
  base: InsightDashboard,
  identityDecisions: PersonIdentityDecisionRow[],
  senateTx: SenateDisclosureTxRow[],
  houseReports: HouseDisclosureReportRow[],
  courtDisclosuresRowCount: number,
  ctx: LiveBuildContext,
  senateReports: SenateDisclosureReportRow[] = []
): InsightDashboard {
  const { accepted, distinctWitnessCount, distinctLobbyistCount } =
    witnessMeasures(identityDecisions);
  if (accepted.length === 0 && senateTx.length === 0) return base;

  const asOfIso = accepted.reduce((latest, row) => {
    const date = toIsoDate(row.as_of ?? row.decided_at);
    return date > latest ? date : latest;
  }, '');
  const asOf = asOfIso ? formatShortDate(asOfIso) : ctx.updatedDate;
  const asOfSuffix = asOf ? ` (as of ${asOf})` : '';
  const topOrgs = countMatchesByOrganization(accepted).slice(0, 8);
  const matches = accepted.length.toLocaleString('en-US');
  const appearances = distinctWitnessCount.toLocaleString('en-US');
  const lobbyists = distinctLobbyistCount.toLocaleString('en-US');
  const lobbyistNoun = distinctLobbyistCount === 1 ? 'lobbyist' : 'lobbyists';

  const readReports = houseReports.filter((r) => r.extraction_status === 'native_layout');
  const houseTrades = readReports.reduce((sum, r) => sum + Math.round(toNum(r.transaction_count)), 0);
  const houseReportNote = `House trades come from the ${readReports.length.toLocaleString('en-US')} of ${houseReports.length.toLocaleString('en-US')} reports that could be read reliably. Many of the others are scans.`;

  const senateTrades = buildSenateTradesSection(senateTx, senateReports);
  const matchTable = witnessMatchTable(
    MATCH_TABLE_ID,
    accepted,
    8,
    'spicyentities.witness-appearance-decisions'
  );
  const tables = [matchTable, senateTrades, witnessOrganizationTable(topOrgs)].filter(
    (table): table is DataTableSection => table !== null
  );

  return {
    ...base,
    title: 'Witness appearances and financial disclosures',
    dataSource: 'live',
    releaseId: ctx.releaseId,
    updatedDate: asOf,
    cardHeadline: `Registered lobbyists testified before Congress at least ${appearances} times`,
    cardSummary: `${matches} accepted matches link ${appearances} hearing appearances to ${lobbyists} registered ${lobbyistNoun}${asOfSuffix}.`,
    plainSummary: `${matches} accepted matches link ${appearances} hearing appearances to ${lobbyists} registered ${lobbyistNoun}${asOfSuffix}.`,
    whyItMatters: '',
    takeaways: [
      `${lobbyists} registered ${lobbyistNoun} account for ${appearances} hearing appearances${asOfSuffix}. One person can testify many times.`,
      ...(topOrgs[0]
        ? [
            `${topOrgs[0].name} had the most appearances by its registered lobbyists: ${topOrgs[0].appearances.size.toLocaleString('en-US')}.`,
          ]
        : []),
    ],
    stats: [
      countStat({
        key: 'accepted-matches',
        label: 'Accepted match decisions',
        value: accepted.length,
        scopeNote: asOf ? `As of ${asOf}` : undefined,
        plainNote: `Covers ${appearances} witness appearances and ${lobbyists} distinct LDA lobbyists`,
        stafferNote: "spicyentities.witness_appearance_decisions · decision='accepted'",
        targetSectionId: matchTable ? MATCH_TABLE_ID : undefined,
      }),
      countStat({
        key: 'witness-appearances',
        label: 'Witness appearances',
        value: distinctWitnessCount,
        scopeNote: 'One person can testify many times',
        plainNote: 'Hearing appearances by people who are registered lobbyists',
        stafferNote: 'spicyentities.witness_appearance_decisions · distinct appearances',
        targetSectionId: matchTable ? MATCH_TABLE_ID : undefined,
      }),
      countStat({
        key: 'congress-trades',
        label: 'Disclosed transactions',
        value: senateTx.length + houseTrades,
        plainNote: `${houseTrades.toLocaleString('en-US')} by House members and ${senateTx.length.toLocaleString('en-US')} by senators`,
        scopeNote: houseReportNote,
        stafferNote: 'senate_disclosure_transactions + house_disclosure_reports',
        targetSectionId: senateTrades ? SENATE_TRADES_TABLE_ID : undefined,
      }),
      countStat({
        key: 'judge-disclosures',
        label: 'Judge disclosures',
        value: courtDisclosuresRowCount,
        plainNote: 'Annual financial disclosure reports filed by federal judges',
        stafferNote: 'court_financial_disclosures · rows',
      }),
    ],
    comparisonChart: {
      id: 'revolving-door-orgs-live',
      title: 'Organizations whose registered lobbyists testified most often',
      subtitle: `Hearing appearances by witnesses confirmed as registered lobbyists${asOfSuffix}.`,
      primarySeriesName: 'Hearing appearances',
      unit: 'count',
      sourceTable: 'spicyentities.witness-appearance-decisions',
      points: topOrgs.map(
        (org): ComparisonPoint => ({
          label: truncateText(org.name, 44, '…'),
          meta: lobbyistCount(org),
          primaryValue: org.appearances.size,
          primaryLabel: `${org.appearances.size.toLocaleString('en-US')} appearances`,
        })
      ),
    },
    tables,
  };
}

export async function loadRevolvingDoorInsight(
  loaderCtx: CoreInsightLoaderContext
): Promise<InsightDashboard> {
  loaderCtx.sources.add(
    'spicyentities.witness-appearance-decisions',
    'Witness and lobbyist match decisions'
  );
  loaderCtx.sources.add(
    'congressional-tech.witnesses',
    'Appearance records and hearing identifiers'
  );
  const [witnessData, senateTx, houseReports, senateReports] = await Promise.all([
    getWitnessAppearanceDecisions(),
    loaderCtx.read<SenateDisclosureTxRow>('senate_disclosure_transactions', [
      'report_id',
      'filing_year',
      'transaction_date',
      'owner',
      'ticker',
      'asset_name',
      'transaction_type',
      'amount_raw',
      'amount_lower_usd',
      'amount_upper_usd',
    ]),
    loaderCtx.read<HouseDisclosureReportRow>('house_disclosure_reports', [
      'index_year',
      'transaction_count',
      'extraction_status',
    ]),
    loaderCtx.read<SenateDisclosureReportRow>('senate_disclosure_reports', [
      'report_id',
      'first_name',
      'last_name',
      'source_url',
    ]),
  ]);
  return buildRevolvingDoorInsight(
    loaderCtx.base,
    witnessData.rows,
    senateTx,
    houseReports,
    loaderCtx.sources.count(
      'court_financial_disclosures',
      loaderCtx.manifest.tableRowCounts
    ),
    {
      ...loaderCtx.ctx,
      updatedDate: witnessData.asOfDate || loaderCtx.ctx.updatedDate,
    },
    senateReports
  );
}
