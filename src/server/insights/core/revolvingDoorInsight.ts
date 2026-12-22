import type {
  ComparisonPoint,
  DataTableRow,
  DataTableSection,
  RangeBarItem,
} from '../../../types/visualizations.ts';
import type { InsightDashboard } from '../../../types/entities.ts';
import {
  stripDisclosureAssetPrefix,
  truncateText,
} from '../../../utils/civicPrimitives.ts';
import { formatUsdCompact } from '../../../utils/formatters.ts';
import {
  appearanceKey,
  lobbyistKey,
  witnessMeasures,
} from '../../dashboardSources.ts';
import { getWitnessAppearanceDecisions } from '../../graph/graphStore.ts';
import {
  formatShortDate,
  toIsoDate,
  toNum,
  type CoreInsightLoaderContext,
  type HouseDisclosureReportRow,
  type LiveBuildContext,
  type PersonIdentityDecisionRow,
  type SenateDisclosureTxRow,
} from './coreTypes.ts';

function buildSenateTradesSection(
  senateTx: SenateDisclosureTxRow[]
): DataTableSection | null {
  const topSenateTx = [...senateTx]
    .filter((t) => toNum(t.amount_upper_usd) > 0 && t.asset_name)
    .sort((a, b) => {
      const amtDiff = toNum(b.amount_upper_usd) - toNum(a.amount_upper_usd);
      if (amtDiff !== 0) return amtDiff;
      return toIsoDate(b.transaction_date).localeCompare(
        toIsoDate(a.transaction_date)
      );
    })
    .slice(0, 6);

  if (topSenateTx.length === 0) return null;

  const txRows: DataTableRow[] = topSenateTx.map((t, idx) => {
    const ticker = t.ticker && t.ticker !== '--' ? ` (${t.ticker})` : '';
    return {
      id: `live-stx-${idx}`,
      cells: {
        asset: `${t.asset_name}${ticker}`,
        action: String(t.transaction_type ?? 'Not listed'),
        owner: String(t.owner ?? 'Not listed'),
        amount: String(
          t.amount_raw ?? formatUsdCompact(toNum(t.amount_lower_usd))
        ),
        date: toIsoDate(t.transaction_date) || '—',
      },
      sortValues: {
        amount: toNum(t.amount_upper_usd),
        date: toIsoDate(t.transaction_date),
      },
      stafferNote: `senate_disclosure_transactions · filing year ${t.filing_year ?? 'Recent'}`,
    };
  });

  return {
    id: 'live-senate-stock-trades',
    title: 'Senate disclosures with the highest reported upper bounds',
    subtitle:
      'Transactions ranked by the upper bound of each reported range, then by date. Open-ended ranges have no upper bound and are excluded.',
    sourceTable: 'senate_disclosure_transactions',
    columns: [
      { key: 'asset', label: 'Asset and ticker' },
      { key: 'action', label: 'Type' },
      { key: 'owner', label: 'Owner' },
      { key: 'amount', label: 'Disclosed range', align: 'right', mono: true },
      { key: 'date', label: 'Trade date', align: 'right', mono: true },
    ],
    rows: txRows,
    visual: {
      kind: 'range-bar',
      minBound: 10_000,
      maxBound: Math.max(
        10_000_000,
        ...topSenateTx.map((t) => toNum(t.amount_upper_usd) * 1.4)
      ),
      ticks: [
        { value: 15_000, label: '$15K' },
        { value: 100_000, label: '$100K' },
        { value: 1_000_000, label: '$1M' },
        { value: 5_000_000, label: '$5M' },
      ],
      legend: [
        { key: 'purchase', label: 'Purchase', color: 'var(--color-chart-1)' },
        { key: 'sale', label: 'Sale', color: 'var(--color-chart-4)' },
        { key: 'other', label: 'Exchange or other', color: 'var(--color-chart-2)' },
      ],
      items: topSenateTx.map((t, idx): RangeBarItem => {
        const ticker = t.ticker && t.ticker !== '--' ? ` (${t.ticker})` : '';
        const actRaw = String(t.transaction_type ?? 'Not listed');
        const actLower = actRaw.toLowerCase();
        const directionKey: RangeBarItem['directionKey'] = actLower.includes(
          'purchase'
        )
          ? 'purchase'
          : actLower.includes('sale')
            ? 'sale'
            : 'other';
        const color =
          directionKey === 'purchase'
            ? 'var(--color-chart-1)'
            : directionKey === 'sale'
              ? 'var(--color-chart-4)'
              : 'var(--color-chart-2)';
        const low = Math.max(10_000, toNum(t.amount_lower_usd) || 15_000);
        const high = Math.max(
          low * 1.3,
          toNum(t.amount_upper_usd) || low * 2
        );
        return {
          id: `live-stx-${idx}`,
          label: `${truncateText(stripDisclosureAssetPrefix(String(t.asset_name ?? '')), 38, '…')}${ticker}`,
          sublabel: String(t.owner ?? 'Not listed'),
          lowValue: low,
          highValue: high,
          rangeLabel: String(
            t.amount_raw ?? `${formatUsdCompact(low)} - ${formatUsdCompact(high)}`
          ),
          directionKey,
          directionLabel: actRaw,
          color,
          dateLabel: formatShortDate(toIsoDate(t.transaction_date)),
          detail: `Owner: ${String(t.owner ?? 'Not listed')} · Trade date ${formatShortDate(toIsoDate(t.transaction_date))}.`,
          stafferNote: `senate_disclosure_transactions · filing year ${t.filing_year ?? 'Recent'}`,
        };
      }),
    },
  };
}

export function buildRevolvingDoorInsight(
  base: InsightDashboard,
  identityDecisions: PersonIdentityDecisionRow[],
  senateTx: SenateDisclosureTxRow[],
  houseReports: HouseDisclosureReportRow[],
  courtDisclosuresRowCount: number,
  ctx: LiveBuildContext
): InsightDashboard {
  const { accepted, distinctWitnessCount, distinctLobbyistCount } =
    witnessMeasures(identityDecisions);
  if (accepted.length === 0 && senateTx.length === 0) return base;

  let maxAsOfIso = '';
  const byOrg = new Map<
    string,
    { decisions: number; witnesses: Set<string>; lobbyists: Set<string> }
  >();
  for (const r of accepted) {
    const wk = appearanceKey(r);
    const lid = lobbyistKey(r);
    const rawAsOf = toIsoDate(r.as_of ?? r.decided_at);
    if (rawAsOf && rawAsOf > maxAsOfIso) maxAsOfIso = rawAsOf;

    const org = String(r.witness_org ?? r.stated_org ?? '').trim();
    if (!org) continue;
    const cleanOrg = org
      .replace(/,\s*Washington,?\s*D\.?C\.?$/i, '')
      .replace(/:\s*$/, '')
      .trim();
    if (!cleanOrg) continue;
    const cur = byOrg.get(cleanOrg) ?? {
      decisions: 0,
      witnesses: new Set<string>(),
      lobbyists: new Set<string>(),
    };
    cur.decisions += 1;
    if (wk) cur.witnesses.add(wk);
    if (lid) cur.lobbyists.add(lid);
    byOrg.set(cleanOrg, cur);
  }

  const acceptedDecisionsCount = accepted.length;
  const asOfDateLabel = maxAsOfIso ? formatShortDate(maxAsOfIso) : ctx.updatedDate;
  const topOrgs = [...byOrg.entries()]
    .sort((a, b) => b[1].decisions - a[1].decisions)
    .slice(0, 6);

  const parsedReports = houseReports.filter(
    (r) => r.extraction_status === 'native_layout'
  );
  const houseTxTotal = parsedReports.reduce(
    (s, r) => s + Math.round(toNum(r.transaction_count)),
    0
  );

  const chartPoints: ComparisonPoint[] = topOrgs.map(([org, info]) => ({
    label: truncateText(org, 44, '…'),
    meta: `${info.witnesses.size} distinct hearing appearances · ${info.lobbyists.size} lobbyist${info.lobbyists.size === 1 ? '' : 's'}`,
    primaryValue: info.decisions,
    primaryLabel: `${info.decisions} accepted decisions`,
    note: `Verified matches between congressional hearing witnesses and registered lobbyists for ${truncateText(org, 50, '…')}.`,
  }));

  const recentMatches = [...accepted]
    .filter((r) => Boolean(r.witness_name || r.stated_name || r.witness_key_current))
    .sort((a, b) =>
      toIsoDate(b.as_of ?? b.decided_at).localeCompare(
        toIsoDate(a.as_of ?? a.decided_at)
      )
    )
    .slice(0, 8);

  const matchRows: DataTableRow[] = recentMatches.map((r, idx) => {
    const displayName =
      String(r.witness_name ?? r.stated_name ?? '').trim() ||
      String(r.witness_key_current ?? r.witness_key ?? 'Witness record').trim();
    const displayOrg =
      String(r.witness_org ?? r.stated_org ?? '').trim() ||
      'Not listed in witness roster';
    const chamberStr = r.chamber
      ? `${String(r.chamber).charAt(0).toUpperCase()}${String(r.chamber).slice(1).toLowerCase()} hearing`
      : String(r.role ?? 'Hearing witness → LDA lobbyist').replace(/_/g, ' ');
    const lid = lobbyistKey(r) ?? '';
    const pkg = String(r.witness_package_id ?? '').trim();
    return {
      id: `live-wad-${idx}`,
      cells: {
        person: displayName,
        org: displayOrg,
        role: chamberStr,
        verified: lid || 'Not listed',
      },
      cellHrefs: pkg
        ? {
            person: {
              url: `https://www.govinfo.gov/app/details/${encodeURIComponent(pkg)}`,
              label: `Open hearing ${pkg} on GovInfo`,
              external: true,
            },
          }
        : undefined,
      sortValues: { verified: lid },
      stafferNote: `spicyentities.witness_appearance_decisions · witness_key_current ${r.witness_key_current ?? r.witness_key ?? 'N/A'} · lda_lobbyist_id ${lid || 'N/A'}`,
    };
  });

  const senateTradesSection = buildSenateTradesSection(senateTx);
  const asOfSuffix = asOfDateLabel ? ` (as of ${asOfDateLabel})` : '';

  return {
    ...base,
    title: 'Witness appearances and financial disclosures',
    dataSource: 'live',
    releaseId: ctx.releaseId,
    updatedDate: asOfDateLabel,
    cardHeadline: `Lobbyist hearing appearances and official financial disclosures`,
    cardSummary: `${acceptedDecisionsCount.toLocaleString('en-US')} accepted matches link ${distinctWitnessCount.toLocaleString('en-US')} hearing appearances to ${distinctLobbyistCount.toLocaleString('en-US')} registered ${distinctLobbyistCount === 1 ? 'lobbyist' : 'lobbyists'}${asOfSuffix}. The financial disclosures cover separate records.`,
    plainSummary: `Federal ethics disclosures span three distinct public records: confirmed matches linking congressional hearing witness appearances to registered Senate LDA lobbyists, STOCK Act periodic transaction reports filed by members of Congress in dollar ranges, and annual federal judicial financial disclosure filings.`,
    whyItMatters: '',
    takeaways: [
      `Record matching tracks ${acceptedDecisionsCount.toLocaleString('en-US')} accepted witness-to-lobbyist decisions${asOfSuffix}, spanning ${distinctWitnessCount.toLocaleString('en-US')} distinct witness appearances (one person can appear multiple times) and ${distinctLobbyistCount.toLocaleString('en-US')} distinct registered Senate LDA lobbyists.`,
      `Congressional STOCK Act records currently include ${senateTx.length.toLocaleString('en-US')} Senate transactions and ${houseTxTotal.toLocaleString('en-US')} House transactions extracted from ${parsedReports.length.toLocaleString('en-US')} of ${houseReports.length.toLocaleString('en-US')} reports.`,
      `Federal judicial oversight covers ${courtDisclosuresRowCount.toLocaleString('en-US')} published federal judge financial disclosure filings.`,
    ],
    stats: [
      {
        label: 'Accepted match decisions',
        value: acceptedDecisionsCount.toLocaleString('en-US'),
        numericValue: acceptedDecisionsCount,
        unitKind: 'count',
        scopeNote: asOfDateLabel
          ? `As of ${asOfDateLabel}`
          : 'Confirmed match decisions',
        plainNote: `${distinctWitnessCount.toLocaleString('en-US')} witness appearances and ${distinctLobbyistCount.toLocaleString('en-US')} distinct LDA lobbyists (reported separately)`,
        stafferNote:
          "spicyentities.witness_appearance_decisions · decision='accepted'",
        targetSectionId:
          matchRows.length > 0 ? 'live-revolving-matches' : undefined,
      },
      {
        label: 'Witness appearances',
        value: distinctWitnessCount.toLocaleString('en-US'),
        numericValue: distinctWitnessCount,
        unitKind: 'count',
        scopeNote:
          'Distinct hearing appearances (one person can appear multiple times)',
        plainNote: `Matched to ${distinctLobbyistCount.toLocaleString('en-US')} unique Senate LDA lobbyists`,
        stafferNote:
          'COUNT(DISTINCT witness_key_current) · COUNT(DISTINCT lda_lobbyist_id)',
        targetSectionId:
          matchRows.length > 0 ? 'live-revolving-matches' : undefined,
      },
      {
        label: 'Disclosed transactions',
        value: (senateTx.length + houseTxTotal).toLocaleString('en-US'),
        numericValue: senateTx.length + houseTxTotal,
        unitKind: 'count',
        plainNote: `${senateTx.length.toLocaleString('en-US')} Senate transactions · ${houseTxTotal.toLocaleString('en-US')} House transactions`,
        scopeNote: `House data extracted from ${parsedReports.length.toLocaleString('en-US')} of ${houseReports.length.toLocaleString('en-US')} reports.`,
        stafferNote:
          'senate_disclosure_transactions + house_disclosure_reports',
        targetSectionId: senateTradesSection
          ? 'live-senate-stock-trades'
          : undefined,
      },
      {
        label: 'Judge disclosures',
        value: courtDisclosuresRowCount.toLocaleString('en-US'),
        numericValue: courtDisclosuresRowCount,
        unitKind: 'count',
        plainNote: 'Federal judicial financial disclosure filings',
        stafferNote: 'court_financial_disclosures · rows',
      },
    ],
    comparisonChart: {
      id: 'revolving-door-orgs-live',
      title: 'Top stated organizations in accepted witness-lobbyist decisions',
      subtitle: `Ranked by accepted decisions. One appearance may have multiple matches${asOfSuffix}.`,
      primarySeriesName: 'Accepted witness-lobbyist decisions',
      unit: 'count',
      sourceTable: 'spicyentities.witness-appearance-decisions',
      points: chartPoints,
    },
    tables: [
      {
        id: 'live-revolving-matches',
        title: 'Accepted hearing witness-to-lobbyist decisions',
        subtitle: `Accepted matches between hearing appearances and registered lobbyist records${asOfSuffix}.`,
        scopeNote: `${acceptedDecisionsCount.toLocaleString('en-US')} accepted decisions · ${distinctWitnessCount.toLocaleString('en-US')} witness appearances · ${distinctLobbyistCount.toLocaleString('en-US')} distinct LDA lobbyists`,
        sourceTable: 'spicyentities.witness-appearance-decisions',
        columns: [
          { key: 'person', label: 'Hearing witness' },
          { key: 'org', label: 'Stated organization' },
          { key: 'role', label: 'Chamber or context' },
          {
            key: 'verified',
            label: 'LDA lobbyist ID',
            align: 'right',
            mono: true,
          },
        ],
        rows: matchRows,
      },
      ...(senateTradesSection ? [senateTradesSection] : []),
    ],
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
  const [witnessData, senateTx, houseReports] = await Promise.all([
    getWitnessAppearanceDecisions(),
    loaderCtx.read<SenateDisclosureTxRow>('senate_disclosure_transactions', [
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
    }
  );
}
