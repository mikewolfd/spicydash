import type { DashboardExplorerTab } from '../../../types/entities.ts';
import { asNumber as n, asString as s } from '../../../utils/civicPrimitives.ts';
import { normalizeDisplayName } from '../../../utils/displayNormalization.ts';
import { readFullTableColumns } from '../../core/parquetSlice.ts';
import { warnEmpty } from '../../logger.ts';
import {
  fmtExplorerUsd,
  readExplorerSliceRows,
  topFilterOptions,
  type ExplorerDataset,
  type ExplorerLoaderContext,
  type ExplorerRow,
} from '../explorerCore.ts';
import { resolveLdaIssueTopicSlug } from '../explorerEntityLinking.ts';

const MONEY_TABS: DashboardExplorerTab[] = [
  { id: 'issues', label: 'Lobbying by policy issue', sourceTable: 'lobbying_issue_financial_observations' },
  { id: 'spenders', label: 'FEC outside spenders', sourceTable: 'fec_outside_spending_spenders' },
];

const EXPLORER_LDA_ISSUE_NAMES: Record<string, string> = {
  HCR: 'Health issues', MMM: 'Medicare and Medicaid', PHA: 'Pharmacy',
  TAX: 'Taxation', BUD: 'Budget and appropriations', ENG: 'Energy and nuclear',
  ENV: 'Environment and Superfund', DEF: 'Defense', FIN: 'Financial institutions',
  TEC: 'Telecommunications', TRD: 'Trade', TRA: 'Transportation',
  CPI: 'Computer industry', EDU: 'Education', AGR: 'Agriculture',
  BAN: 'Banking', FUE: 'Fuel, gas, and oil', UTI: 'Utilities',
  HOU: 'Housing', IMM: 'Immigration', LAW: 'Law enforcement',
  LBR: 'Labor and workplace', RET: 'Retirement', VET: 'Veterans',
};

export function transformFecOutsideSpenderExplorerRows(
  raw: Record<string, unknown>[]
): ExplorerRow[] {
  const grouped = new Map<
    string,
    {
      id: string;
      name: string;
      cycle: string;
      total: number;
      support: number;
      oppose: number;
      topTarget: string;
      topTargetAmt: number;
    }
  >();
  for (const r of raw) {
    const cid = s(r.spender_id);
    const name = normalizeDisplayName(s(r.spender_name, cid || 'Outside Spender'));
    const cycle = s(r.source_cycle) || 'Current';
    const amt = n(r.total);
    const so = s(r.support_oppose).toUpperCase();
    const cand = normalizeDisplayName(s(r.candidate_name));
    const key = `${cid || name.toLowerCase()}::${cycle}`;
    const cur = grouped.get(key) ?? {
      id: cid,
      name,
      cycle,
      total: 0,
      support: 0,
      oppose: 0,
      topTarget: '',
      topTargetAmt: 0,
    };
    cur.total += amt;
    if (so === 'S') cur.support += amt;
    else if (so === 'O') cur.oppose += amt;
    if (cand && amt > cur.topTargetAmt) {
      cur.topTargetAmt = amt;
      cur.topTarget = cand;
    }
    grouped.set(key, cur);
  }
  return Array.from(grouped.values())
    .sort((a, b) => b.total - a.total)
    .map((g, i) => {
      const isFecCommittee = /^C\d{8}$/i.test(g.id);
      return {
        id: `fec-sp-${g.id || i}-${g.cycle}`,
        _filterVal: g.cycle,
        cells: {
          committee: g.name,
          id: g.id || '—',
          cycle: g.cycle,
          total: fmtExplorerUsd(g.total),
          support: fmtExplorerUsd(g.support),
          oppose: fmtExplorerUsd(g.oppose),
        },
        cellSubtext: g.topTarget ? { committee: `Top target: ${g.topTarget}` } : undefined,
        cellDestinations: isFecCommittee
          ? { committee: { kind: 'archetype', archetype: 'pac-committee', key: g.id.toUpperCase() } }
          : { committee: { kind: 'search', query: g.name } },
        sortValues: { total: g.total, support: g.support, oppose: g.oppose },
      };
    });
}

export function transformLobbyingIssueExplorerRows(
  raw: Record<string, unknown>[]
): ExplorerRow[] {
  const grouped = new Map<
    string,
    { code: string; name: string; yr: string; inc: number; exp: number; count: number }
  >();
  for (const r of raw) {
    const code = s(r.issue_code).toUpperCase() || 'OTHER';
    const yr = s(r.period_end || r.period_start).slice(0, 4) || '—';
    const key = `${code}::${yr}`;
    const cur = grouped.get(key) ?? {
      code,
      name: EXPLORER_LDA_ISSUE_NAMES[code] || code,
      yr,
      inc: 0,
      exp: 0,
      count: 0,
    };
    cur.inc += n(r.income);
    cur.exp += n(r.expenses);
    cur.count += 1;
    grouped.set(key, cur);
  }
  return Array.from(grouped.values())
    .sort((a, b) => Math.max(b.inc, b.exp) - Math.max(a.inc, a.exp))
    .map((g, i) => {
      const topicSlug = resolveLdaIssueTopicSlug(g.code);
      return {
        id: `lda-iss-${g.code}-${g.yr}-${i}`,
        _filterVal: g.yr,
        cells: {
          code: g.code,
          issue: g.name,
          year: g.yr,
          income: fmtExplorerUsd(g.inc),
          expenses: fmtExplorerUsd(g.exp),
          filings: g.count.toLocaleString('en-US'),
        },
        cellDestinations: {
          issue: topicSlug
            ? { kind: 'topic', topicId: topicSlug, label: g.name }
            : { kind: 'archetype', archetype: 'atlas-concept', key: g.name },
        },
        sortValues: { income: g.inc, expenses: g.exp, filings: g.count, year: n(g.yr) },
      };
    });
}

export async function loadMoneyInfluenceExplorer(
  ctx: ExplorerLoaderContext
): Promise<ExplorerDataset> {
  const activeTab = MONEY_TABS.some((t) => t.id === ctx.requestedTab)
    ? ctx.requestedTab!
    : 'issues';

  if (activeTab === 'spenders') {
    const raw = await readExplorerSliceRows(
      ctx.manifest,
      'fec_outside_spending_spenders',
      ['spender_id', 'spender_name', 'candidate_name', 'support_oppose', 'total', 'source_cycle', 'reported_transaction_count'],
      2401,
      2500
    ).catch(warnEmpty('dashboardExplorer', 'slice'));
    const rows = transformFecOutsideSpenderExplorerRows(raw);
    return {
      title: 'Explore lobbying spending and FEC outside spenders',
      subtitle: 'Committees reporting independent expenditures to the FEC, aggregated by committee and cycle.',
      searchPlaceholder: 'Search PAC or committee name, candidate, or FEC ID…',
      sourceTable: 'fec_outside_spending_spenders',
      tabs: MONEY_TABS,
      activeTab,
      filterLabel: 'Election cycle',
      filterOptions: topFilterOptions(rows.map((r) => r._filterVal || '')),
      sourceTotalRows: ctx.tableCount('fec_outside_spending_spenders'),
      scannedRows: raw.length,
      columns: [
        { key: 'committee', label: 'Committee' },
        { key: 'id', label: 'FEC ID', mono: true, officialIdType: 'fec' },
        { key: 'cycle', label: 'Cycle', mono: true },
        { key: 'total', label: 'Total spent', align: 'right', mono: true },
        { key: 'support', label: 'Support', align: 'right', mono: true },
        { key: 'oppose', label: 'Oppose', align: 'right', mono: true },
      ],
      rows,
    };
  }

  const full = await readFullTableColumns<Record<string, unknown>>(
    ctx.manifest,
    'lobbying_issue_financial_observations',
    ['issue_code', 'income', 'expenses', 'period_start', 'period_end']
  ).catch((err) => {
    warnEmpty('dashboardExplorer', 'slice')(err);
    return { rows: [] as Record<string, unknown>[], totalRows: 0 };
  });
  const raw = full.rows;
  const rows = transformLobbyingIssueExplorerRows(raw);
  return {
    title: 'Explore lobbying spending and FEC outside spenders',
    subtitle: 'Senate LDA lobbying income (outside firms) and in-house expenses grouped by policy issue.',
    searchPlaceholder: 'Search policy issue or LDA code (e.g. Health, Energy, TAX, HCR)…',
    sourceTable: 'lobbying_issue_financial_observations',
    tabs: MONEY_TABS,
    activeTab,
    filterLabel: 'Filing year',
    filterOptions: topFilterOptions(rows.map((r) => r._filterVal || '')),
    sourceTotalRows: ctx.tableCount('lobbying_issue_financial_observations'),
    scannedRows: raw.length,
    columns: [
      { key: 'code', label: 'Code', mono: true },
      { key: 'issue', label: 'Policy issue' },
      { key: 'year', label: 'Year', mono: true },
      { key: 'income', label: 'Firm income', align: 'right', mono: true },
      { key: 'expenses', label: 'In-house expenses', align: 'right', mono: true },
      { key: 'filings', label: 'Filings', align: 'right', mono: true },
    ],
    rows,
  };
}
