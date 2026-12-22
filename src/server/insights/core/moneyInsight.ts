import type {
  ComparisonPoint,
  DataTableRow,
  RankedBarItem,
  StackedSplitItem,
} from '../../../types/visualizations.ts';
import type { InsightDashboard } from '../../../types/entities.ts';
import { truncateText } from '../../../utils/civicPrimitives.ts';
import { formatUsdCompact } from '../../../utils/formatters.ts';
import {
  LDA_ISSUE_LABELS,
  titleCaseOrg,
  type CoreInsightLoaderContext,
  type FecOutsideProfileRow,
  type FecOutsideSpenderRow,
  type LiveBuildContext,
  type LobbyIssueRow,
  type LobbyQuarterlyRow,
} from './coreTypes.ts';
import {
  aggregateFecOutsideSpending,
  aggregateLobbyingMetrics,
  type FecCycleMetrics,
  type LobbyingMetrics,
} from './moneyTransforms.ts';

function buildMoneyTables(params: {
  lobby: LobbyingMetrics;
  fec: FecCycleMetrics;
  hasInHouse: boolean;
  hasFirmIncome: boolean;
  hasFecCycle: boolean;
  lobbyCoverageNote: string;
  fecCoverageQualifier: string;
}): {
  tables: InsightDashboard['tables'];
  inHouseCount: number;
  firmCount: number;
  spenderCount: number;
} {
  const { lobby, fec, hasInHouse, hasFirmIncome, hasFecCycle, lobbyCoverageNote, fecCoverageQualifier } = params;
  const { latestYear, topInHouse, topFirms } = lobby;
  const { primaryCycle, otherCycles, topSpenders } = fec;

  const inHouseRows: DataTableRow[] = topInHouse.map(([name, agg], idx) => ({
    id: `live-lob-exp-${idx}`,
    cells: {
      org: truncateText(titleCaseOrg(name), 52, '…'),
      filings: agg.filings.toLocaleString('en-US'),
      expenses: formatUsdCompact(agg.expenses),
    },
    sortValues: { filings: agg.filings, expenses: agg.expenses },
    stafferNote: `lobbying_quarterly_profiles · ${latestYear} selected expenses · raw "${name}"`,
  }));

  const firmRows: DataTableRow[] = topFirms.map(([name, agg], idx) => ({
    id: `live-lob-inc-${idx}`,
    cells: {
      firm: truncateText(titleCaseOrg(name), 52, '…'),
      filings: agg.filings.toLocaleString('en-US'),
      income: formatUsdCompact(agg.income),
    },
    sortValues: { filings: agg.filings, income: agg.income },
    stafferNote: `lobbying_quarterly_profiles · ${latestYear} selected firm income · raw "${name}"`,
  }));

  const spenderRows: DataTableRow[] = topSpenders.map((agg, idx) => {
    const labeledTotal = agg.oppose + agg.support;
    const posture =
      labeledTotal === 0
        ? 'Posture unspecified'
        : agg.oppose >= agg.support
          ? `${Math.round((agg.oppose / labeledTotal) * 100)}% oppose`
          : `${Math.round((agg.support / labeledTotal) * 100)}% support`;
    return {
      id: `live-ie-${agg.cycle}-${idx}`,
      cells: {
        pac: truncateText(titleCaseOrg(agg.name), 42, '…'),
        cycle: agg.cycle,
        posture,
        topTarget: truncateText(agg.topCandidate || 'Multiple federal races', 34, '…'),
        total: formatUsdCompact(agg.total),
      },
      sortValues: { total: agg.total },
      stafferNote: `fec_outside_spending_spenders · ${agg.cycle} cycle · Support ${formatUsdCompact(agg.support)} / Oppose ${formatUsdCompact(agg.oppose)}`,
    };
  });

  const tables: InsightDashboard['tables'] = [];
  if (inHouseRows.length > 0 && hasInHouse) {
    tables.push({
      id: 'live-top-inhouse-lobbying',
      title: `Top in-house lobbying filers (${latestYear} expenses)`,
      subtitle: `Ranked strictly by reported in-house expenses (${latestYear}, selection_status = selected). ${lobbyCoverageNote}`,
      sourceTable: 'lobbying_quarterly_profiles',
      columns: [
        { key: 'org', label: 'Organization' },
        { key: 'filings', label: 'Selected profiles', align: 'right', mono: true },
        { key: 'expenses', label: `${latestYear} expenses`, align: 'right', mono: true },
      ],
      rows: inHouseRows,
      visual: {
        kind: 'ranked-bar',
        legend: [{ label: 'Reported in-house expenses (can include outside firm fees)', color: 'var(--color-chart-1)' }],
        items: topInHouse.map(([name, agg], idx): RankedBarItem => ({
          id: `live-lob-exp-${idx}`,
          label: truncateText(titleCaseOrg(name), 48, '…'),
          sublabel: `${agg.filings} selected profiles`,
          value: agg.expenses,
          valueLabel: formatUsdCompact(agg.expenses),
          meta: 'Expenses only',
          color: 'var(--color-chart-1)',
          detail: `${formatUsdCompact(agg.expenses)} in reported ${latestYear} in-house lobbying expenses across ${agg.filings} selected quarterly profiles (kept separate from outside firm income).`,
          stafferNote: `lobbying_quarterly_profiles · ${latestYear} · raw "${name}"`,
        })),
      },
    });
  }

  if (firmRows.length > 0 && hasFirmIncome) {
    tables.push({
      id: 'live-top-lobbying-firms',
      title: `Top outside lobbying firms (${latestYear} reported income)`,
      subtitle: `Ranked strictly by reported firm client income (${latestYear}, selection_status = selected). Kept separate from in-house expenses because client expenses can include these fees.`,
      sourceTable: 'lobbying_quarterly_profiles',
      columns: [
        { key: 'firm', label: 'Lobbying firm (registrant)' },
        { key: 'filings', label: 'Selected profiles', align: 'right', mono: true },
        { key: 'income', label: `${latestYear} firm income`, align: 'right', mono: true },
      ],
      rows: firmRows,
      visual: {
        kind: 'ranked-bar',
        legend: [{ label: 'Reported outside firm income (kept separate from in-house expenses)', color: 'var(--color-chart-3)' }],
        items: topFirms.map(([name, agg], idx): RankedBarItem => ({
          id: `live-lob-inc-${idx}`,
          label: truncateText(titleCaseOrg(name), 48, '…'),
          sublabel: `${agg.filings} selected profiles`,
          value: agg.income,
          valueLabel: formatUsdCompact(agg.income),
          meta: 'Firm income only',
          color: 'var(--color-chart-3)',
          detail: `${formatUsdCompact(agg.income)} in reported ${latestYear} outside lobbying firm income across ${agg.filings} selected quarterly profiles (not added to in-house expenses).`,
          stafferNote: `lobbying_quarterly_profiles · ${latestYear} · raw "${name}"`,
        })),
      },
    });
  }

  if (spenderRows.length > 0 && hasFecCycle) {
    const otherCyclesText =
      otherCycles.length > 0
        ? ` Other indexed cycles (${otherCycles.join(', ')}) are excluded so cycles are not merged.`
        : '';
    tables.push({
      id: 'live-fec-outside-spenders',
      title: `Top FEC independent expenditure spenders (${primaryCycle} cycle)`,
      subtitle: `Per-cycle ranking of outside election spenders (Super PACs, party committees, and other non-candidate filers) from ${fecCoverageQualifier}.${otherCyclesText}`,
      sourceTable: 'fec_outside_spending_spenders',
      columns: [
        { key: 'pac', label: 'Outside spender (FEC)' },
        { key: 'cycle', label: 'Cycle', mono: true },
        { key: 'posture', label: 'Spending split' },
        { key: 'topTarget', label: 'Largest candidate entry' },
        { key: 'total', label: `${primaryCycle} spend`, align: 'right', mono: true },
      ],
      rows: spenderRows,
      visual: {
        kind: 'stacked-split',
        primarySeriesName: 'Opposing a candidate',
        secondarySeriesName: 'Supporting a candidate',
        primaryColor: 'var(--color-chart-4)',
        secondaryColor: 'var(--color-chart-3)',
        items: topSpenders.map((agg, idx): StackedSplitItem => {
          const splitBase = agg.oppose + agg.support || agg.total;
          const opposePct = splitBase > 0 ? Math.round((agg.oppose / splitBase) * 100) : 0;
          const supportPct = Math.max(0, 100 - opposePct);
          const targetName = truncateText(agg.topCandidate || 'Multiple federal races', 32, '…');
          return {
            id: `live-ie-${agg.cycle}-${idx}`,
            label: truncateText(titleCaseOrg(agg.name), 42, '…'),
            sublabel: `${agg.cycle} cycle · Largest entry: ${targetName}`,
            primaryValue: agg.oppose,
            secondaryValue: agg.support,
            totalValue: agg.total,
            totalLabel: formatUsdCompact(agg.total),
            primaryPct: opposePct,
            secondaryPct: supportPct,
            primaryText: `${formatUsdCompact(agg.oppose)} oppose (${opposePct}%)`,
            secondaryText: `${formatUsdCompact(agg.support)} support (${supportPct}%)`,
            detail: `Positive-amount ${agg.cycle}-cycle FEC independent expenditures (partial coverage). Largest candidate entry for one position: ${targetName}.`,
            stafferNote: `fec_outside_spending_spenders · cycle ${agg.cycle}`,
          };
        }),
      },
    });
  }

  return {
    tables,
    inHouseCount: inHouseRows.length,
    firmCount: firmRows.length,
    spenderCount: spenderRows.length,
  };
}

export function buildMoneyInsight(
  base: InsightDashboard,
  lobbyQuarterly: LobbyQuarterlyRow[],
  lobbyIssues: LobbyIssueRow[],
  outsideSpenders: FecOutsideSpenderRow[],
  irs527Count: number,
  orgCommitteeCount: number,
  ctx: LiveBuildContext,
  outsideProfiles: FecOutsideProfileRow[] = []
): InsightDashboard {
  const lobby = aggregateLobbyingMetrics(lobbyQuarterly, lobbyIssues);
  const fec = aggregateFecOutsideSpending(outsideSpenders, outsideProfiles);

  if (
    lobby.topIssues.length === 0 &&
    lobby.topInHouse.length === 0 &&
    lobby.topFirms.length === 0 &&
    fec.topSpenders.length === 0 &&
    fec.primaryCycleUsd <= 0
  ) {
    return base;
  }

  const { latestYear, selectedProfilesCount, unresolvedProfilesCount, totalFirmIncomeUsd, totalInHouseExpensesUsd, topIssues, topInHouse, topFirms } = lobby;
  const { primaryCycle, otherCycles, hasProfileScope, primaryCycleUsd, primaryCycleProfileCount, primaryCycleCandidateCount, skippedNonPositiveRows, topSpenders } = fec;

  const chartPoints: ComparisonPoint[] = topIssues.map(([code, agg]) => {
    const label = LDA_ISSUE_LABELS[code] ?? `Issue Code ${code}`;
    return {
      label,
      callout: `${formatUsdCompact(agg.inHouse)} expenses · ${formatUsdCompact(agg.firmIncome)} firm income`,
      meta: `${agg.filings.toLocaleString('en-US')} filings with amounts · Code ${code}`,
      primaryValue: Number((agg.inHouse / 1e6).toFixed(1)),
      primaryLabel: `${formatUsdCompact(agg.inHouse)} in-house expenses`,
      secondaryValue: Number((agg.firmIncome / 1e6).toFixed(1)),
      secondaryLabel: `${formatUsdCompact(agg.firmIncome)} firm income`,
      note: `Separate issue-tagged metrics across ${agg.filings.toLocaleString('en-US')} Senate LDA reports (in-house expenses can include outside firm fees, and multi-issue filings appear in each tagged issue).`,
    };
  });

  const hasInHouse = latestYear > 0 && totalInHouseExpensesUsd > 0;
  const hasFirmIncome = latestYear > 0 && totalFirmIncomeUsd > 0;
  const hasLobby = hasInHouse || hasFirmIncome;
  const hasFecCycle = Boolean(primaryCycle) && primaryCycleUsd > 0;
  const cycleLabel = primaryCycle && /^\d{4}$/.test(primaryCycle) ? `${primaryCycle} cycle` : primaryCycle || 'available FEC records';
  const fecScopeShort = hasProfileScope
    ? `${primaryCycleCandidateCount} ${primaryCycleCandidateCount === 1 ? 'candidate' : 'candidates'} (${primaryCycleProfileCount} ${primaryCycleProfileCount === 1 ? 'profile' : 'profiles'})`
    : primaryCycleCandidateCount > 0
      ? `${primaryCycleCandidateCount} ${primaryCycleCandidateCount === 1 ? 'candidate' : 'candidates'} in available records`
      : 'available positive-amount records';
  const fecCoverageQualifier = skippedNonPositiveRows > 0
    ? `available positive-amount FEC independent expenditure records covering ${fecScopeShort} (partial catalog coverage; excludes negative/zero adjustments)`
    : `available positive-amount FEC independent expenditure records covering ${fecScopeShort} (partial catalog coverage, not national spending)`;
  const lobbyCoverageNote = unresolvedProfilesCount > 0
    ? `${selectedProfilesCount.toLocaleString('en-US')} selected profiles (${unresolvedProfilesCount.toLocaleString('en-US')} unresolved; incomplete coverage). Expenses and firm income overlap and cannot be summed.`
    : `${selectedProfilesCount.toLocaleString('en-US')} selected profiles (incomplete coverage). Expenses and firm income overlap and cannot be summed.`;

  const { tables, inHouseCount, firmCount, spenderCount } = buildMoneyTables({
    lobby,
    fec,
    hasInHouse,
    hasFirmIncome,
    hasFecCycle,
    lobbyCoverageNote,
    fecCoverageQualifier,
  });

  const topInHouseName = topInHouse[0] ? titleCaseOrg(topInHouse[0][0]) : '';
  const topInHouseAmt = topInHouse[0] ? formatUsdCompact(topInHouse[0][1].expenses) : '';
  const topFirmName = topFirms[0] ? titleCaseOrg(topFirms[0][0]) : '';
  const topFirmAmt = topFirms[0] ? formatUsdCompact(topFirms[0][1].income) : '';
  const topSpenderName = topSpenders[0] ? titleCaseOrg(topSpenders[0].name) : '';
  const topSpenderAmt = topSpenders[0] ? formatUsdCompact(topSpenders[0].total) : '';

  const cardHeadline =
    hasInHouse && hasFirmIncome
      ? `${latestYear} lobbying: ${formatUsdCompact(totalInHouseExpensesUsd)} expenses, ${formatUsdCompact(totalFirmIncomeUsd)} firm income`
      : hasInHouse
        ? `${formatUsdCompact(totalInHouseExpensesUsd)} in ${latestYear} in-house lobbying expenses`
        : hasFirmIncome
          ? `${formatUsdCompact(totalFirmIncomeUsd)} in ${latestYear} lobbying firm income`
          : hasFecCycle
            ? `${formatUsdCompact(primaryCycleUsd)} in ${primaryCycle} FEC outside spend (${fecScopeShort})`
            : base.title;

  const summaryParts: string[] = [];
  if (hasInHouse && hasFirmIncome) {
    summaryParts.push(`Selected ${latestYear} filings report ${formatUsdCompact(totalInHouseExpensesUsd)} in expenses and ${formatUsdCompact(totalFirmIncomeUsd)} in firm income. Read them separately because expenses can include fees.`);
  } else if (hasLobby) {
    summaryParts.push(`Selected ${latestYear} Senate LDA profiles (incomplete coverage).`);
  }
  if (hasFecCycle) {
    summaryParts.push(`The ${primaryCycle} FEC sample covers ${formatUsdCompact(primaryCycleUsd)} in outside spending across ${fecScopeShort}.`);
  }

  const takeaways: string[] = [];
  if (hasInHouse && hasFirmIncome) {
    takeaways.push(`In ${latestYear} selected Senate LDA quarterly profiles, organizations reported ${formatUsdCompact(totalInHouseExpensesUsd)} in in-house lobbying expenses${topInHouseName ? ` (led by ${topInHouseName} at ${topInHouseAmt})` : ''} and outside lobbying firms reported ${formatUsdCompact(totalFirmIncomeUsd)} in client income${topFirmName ? ` (led by ${topFirmName} at ${topFirmAmt})` : ''}. Because in-house expenses can include fees paid to outside firms, the two figures overlap and are never added together.`);
  } else if (hasInHouse) {
    takeaways.push(`Selected ${latestYear} Senate LDA quarterly profiles report ${formatUsdCompact(totalInHouseExpensesUsd)} in in-house lobbying expenses${topInHouseName ? `, led by ${topInHouseName} (${topInHouseAmt})` : ''}.`);
  } else if (hasFirmIncome) {
    takeaways.push(`Selected ${latestYear} Senate LDA quarterly profiles report ${formatUsdCompact(totalFirmIncomeUsd)} in outside lobbying firm income${topFirmName ? `, led by ${topFirmName} (${topFirmAmt})` : ''}.`);
  }
  if (hasLobby) {
    takeaways.push(`Coverage note: ${latestYear} totals reflect ${selectedProfilesCount.toLocaleString('en-US')} selected quarterly profiles${unresolvedProfilesCount > 0 ? ` with ${unresolvedProfilesCount.toLocaleString('en-US')} unresolved profiles excluded` : ''} and incomplete reporting coverage.`);
  }
  if (hasFecCycle) {
    const otherCyclesNote = otherCycles.length > 0 ? ` Earlier cycles present in the catalog (${otherCycles.join(', ')}) are kept separate and not combined.` : '';
    takeaways.push(`In the ${cycleLabel}, available positive-amount FEC outside spending totals ${formatUsdCompact(primaryCycleUsd)} across ${fecScopeShort}${topSpenderName && topSpenderAmt ? `, with ${topSpenderName} (${topSpenderAmt}) leading recorded outside spenders` : ''}. This reflects partial catalog coverage, not national outside spending.${otherCyclesNote}`);
  }
  if (irs527Count > 0 || orgCommitteeCount > 0) {
    const parts: string[] = [];
    if (irs527Count > 0) parts.push(`${irs527Count.toLocaleString('en-US')} IRS 527 political organization records`);
    if (orgCommitteeCount > 0) parts.push(`${orgCommitteeCount.toLocaleString('en-US')} organization and committee name candidates`);
    takeaways.push(`Cross-referenced registry tables include ${parts.join(' and ')}.`);
  }

  const stats: InsightDashboard['stats'] = [];
  if (hasInHouse) {
    stats.push({
      label: `${latestYear} in-house expenses`,
      value: formatUsdCompact(totalInHouseExpensesUsd),
      numericValue: totalInHouseExpensesUsd,
      unitKind: 'usd',
      periodLabel: String(latestYear),
      scopeNote: 'Separate metric · overlaps firm income',
      plainNote: `Reported in-house lobbying expenses across ${selectedProfilesCount.toLocaleString('en-US')} selected ${latestYear} profiles${unresolvedProfilesCount > 0 ? ` (${unresolvedProfilesCount.toLocaleString('en-US')} unresolved excluded)` : ''}. Can include outside firm fees; incomplete coverage.`,
      stafferNote: `lobbying_quarterly_profiles · ${latestYear} · selection_status='selected' · sum(expenses)`,
      targetSectionId: inHouseCount > 0 ? 'live-top-inhouse-lobbying' : undefined,
    });
  }
  if (hasFirmIncome) {
    stats.push({
      label: `${latestYear} firm income`,
      value: formatUsdCompact(totalFirmIncomeUsd),
      numericValue: totalFirmIncomeUsd,
      unitKind: 'usd',
      periodLabel: String(latestYear),
      scopeNote: 'Separate metric · overlaps expenses',
      plainNote: `Reported lobbying firm income across ${selectedProfilesCount.toLocaleString('en-US')} selected ${latestYear} profiles. Never summed with in-house expenses; incomplete coverage.`,
      stafferNote: `lobbying_quarterly_profiles · ${latestYear} · selection_status='selected' · sum(income)`,
      targetSectionId: firmCount > 0 ? 'live-top-lobbying-firms' : undefined,
    });
  }
  if (hasFecCycle) {
    stats.push({
      label: `${primaryCycle} FEC outside spend`,
      value: formatUsdCompact(primaryCycleUsd),
      numericValue: primaryCycleUsd,
      unitKind: 'usd',
      periodLabel: `${primaryCycle} cycle`,
      scopeNote: `${fecScopeShort} · partial coverage`,
      plainNote: `Positive-only ${cycleLabel} FEC independent expenditures across ${fecScopeShort}. Partial catalog coverage, not national spending.`,
      stafferNote: `fec_outside_spending_profiles · source_cycle=${primaryCycle}`,
      targetSectionId: spenderCount > 0 ? 'live-fec-outside-spenders' : undefined,
    });
  }
  if (orgCommitteeCount > 0 && stats.length < 4) {
    stats.push({
      label: 'Possible committee matches',
      value: orgCommitteeCount.toLocaleString('en-US'),
      numericValue: orgCommitteeCount,
      unitKind: 'count',
      scopeNote: 'Name similarity alone cannot establish affiliation.',
      plainNote: 'Organization and FEC committee pairs with matching names; text match alone does not establish affiliation.',
      stafferNote: 'org_committee_links · catalog rows',
    });
  } else if (irs527Count > 0 && stats.length < 4) {
    stats.push({
      label: 'IRS 527 registry rows',
      value: irs527Count.toLocaleString('en-US'),
      numericValue: irs527Count,
      unitKind: 'count',
      scopeNote: 'Catalog registry rows',
      plainNote: 'Tax-exempt political organization IDs.',
      stafferNote: 'irs527_eains · catalog rows',
    });
  }

  return {
    ...base,
    title: 'Lobbying filings and FEC outside spending',
    dataSource: 'live',
    releaseId: ctx.releaseId,
    updatedDate: ctx.updatedDate,
    cardHeadline,
    cardSummary: summaryParts.length > 0 ? summaryParts.join(' ') : base.cardSummary,
    plainSummary: `Senate Lobbying Disclosure Act (LDA) quarterly profiles report two distinct, overlapping metrics that cannot be combined: in-house lobbying expenses (which can include fees paid to outside firms) and outside lobbying firm income. Separately, Federal Election Commission (FEC) outside spending profiles report one candidate, election cycle, and support/oppose posture per profile with partial catalog coverage.`,
    whyItMatters: '',
    takeaways,
    stats,
    comparisonChart:
      chartPoints.length > 0
        ? {
            id: 'lobby-issues-live',
            variant: 'horizontal',
            title: `Top ${latestYear} federal lobbying issues: in-house expenses vs. firm income`,
            subtitle: `Each ${latestYear} lobbying filing contributes its full amount to every issue it names. These are overlapping totals. In-house expenses can also include outside firm fees.`,
            primarySeriesName: 'In-house expenses ($M)',
            secondarySeriesName: 'Outside firm income ($M)',
            unit: 'usd',
            sourceTable: 'lobbying_issue_financial_observations',
            points: chartPoints,
          }
        : {
            id: 'lobby-issues-live',
            variant: 'horizontal',
            title: 'Federal lobbying issues: in-house expenses vs. firm income',
            subtitle: 'No Senate LDA issue observations were available in this catalog snapshot.',
            primarySeriesName: 'In-house expenses ($M)',
            secondarySeriesName: 'Outside firm income ($M)',
            unit: 'usd',
            sourceTable: 'lobbying_issue_financial_observations',
            points: [],
          },
    tables,
  };
}

export async function loadMoneyInsight(
  loaderCtx: CoreInsightLoaderContext
): Promise<InsightDashboard> {
  const [lobbyQuarterly, lobbyIssues, outsideSpenders, outsideProfiles] =
    await Promise.all([
      loaderCtx.read<LobbyQuarterlyRow>('lobbying_quarterly_profiles', [
        'client_name',
        'registrant_name',
        'filing_year',
        'selection_status',
        'income',
        'expenses',
      ]),
      loaderCtx.read<LobbyIssueRow>('lobbying_issue_financial_observations', [
        'issue_code',
        'income',
        'expenses',
        'period_start',
      ]),
      loaderCtx.read<FecOutsideSpenderRow>('fec_outside_spending_spenders', [
        'spender_name',
        'candidate_name',
        'support_oppose',
        'total',
        'source_cycle',
      ]),
      loaderCtx.read<FecOutsideProfileRow>('fec_outside_spending_profiles', [
        'candidate_id',
        'candidate_name',
        'support_oppose',
        'total',
        'source_cycle',
      ]),
    ]);
  return buildMoneyInsight(
    loaderCtx.base,
    lobbyQuarterly,
    lobbyIssues,
    outsideSpenders,
    loaderCtx.sources.count('irs527_eains', loaderCtx.manifest.tableRowCounts),
    loaderCtx.sources.count('org_committee_links', loaderCtx.manifest.tableRowCounts),
    loaderCtx.ctx,
    outsideProfiles
  );
}
