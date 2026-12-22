import type { DashboardExplorerTab } from '../../../types/entities.ts';
import {
  asNumber as n,
  asOptionalNumber,
  asString as s,
} from '../../../utils/civicPrimitives.ts';
import { normalizeDisplayName } from '../../../utils/displayNormalization.ts';
import { getMultiCatalogData } from '../../graph/graphStore.ts';
import {
  type ExplorerDataset,
  type ExplorerLoaderContext,
  type ExplorerRow,
} from '../explorerCore.ts';
import { resolveLdaIssueTopicSlug } from '../explorerEntityLinking.ts';
import {
  formatUsdOrNotReported,
  newestFirstFilterOptions,
  NOT_REPORTED,
  readWholeTable,
  sortKeyOrEmpty,
} from './explorerDatasetHelpers.ts';
import { committeeCycleKey, summarizeIndependentExpenditures } from './independentExpenditures.ts';
import { vocabularyLabelsByCode } from './vocabularyLabels.ts';

const MONEY_TABS: DashboardExplorerTab[] = [
  { id: 'issues', label: 'Lobbying by policy issue', sourceTable: 'lobbying_issue_financial_observations' },
  { id: 'spenders', label: 'FEC outside spenders', sourceTable: 'fec_independent_expenditures' },
];

const LDA_ISSUE_SCHEME = 'urn:ref:atlas-resource-scheme:lda-general-issue-codes';

interface SpenderTotals {
  id: string;
  name: string;
  cycle: string;
  total: number;
  support: number;
  oppose: number;
  byCandidate: Map<string, { support: number; oppose: number }>;
}

/** "Harris, Kamala" -> "Kamala Harris" */
function candidateNameInOrder(raw: string): string {
  const [surname, given] = raw.split(',').map((part) => part.trim());
  return normalizeDisplayName(given ? `${given} ${surname}` : raw);
}

function describeTopTarget(spender: SpenderTotals): string {
  let best = '';
  let bestAmount = 0;
  for (const [name, { support, oppose }] of spender.byCandidate) {
    const amount = Math.max(support, oppose);
    if (name && amount > bestAmount) {
      bestAmount = amount;
      best = `Largest target: ${oppose > support ? 'opposing' : 'supporting'} ${name}`;
    }
  }
  return best;
}

/** One row per spender and cycle, from amounts already grouped by candidate and side. */
export function transformFecOutsideSpenderExplorerRows(
  raw: Record<string, unknown>[]
): ExplorerRow[] {
  const grouped = new Map<string, SpenderTotals>();
  for (const r of raw) {
    const cid = s(r.spender_id);
    const name = normalizeDisplayName(s(r.spender_name)) || cid || NOT_REPORTED;
    const cycle = s(r.source_cycle) || NOT_REPORTED;
    const amt = n(r.total);
    const side = s(r.support_oppose).toUpperCase();
    const key = `${cid || name.toLowerCase()}::${cycle}`;
    const cur: SpenderTotals = grouped.get(key) ?? {
      id: cid,
      name,
      cycle,
      total: 0,
      support: 0,
      oppose: 0,
      byCandidate: new Map(),
    };
    cur.total += amt;
    const candidateName = candidateNameInOrder(s(r.candidate_name));
    const candidate = cur.byCandidate.get(candidateName) ?? { support: 0, oppose: 0 };
    if (side === 'S') {
      cur.support += amt;
      candidate.support += amt;
    } else if (side === 'O') {
      cur.oppose += amt;
      candidate.oppose += amt;
    }
    cur.byCandidate.set(candidateName, candidate);
    grouped.set(key, cur);
  }
  return Array.from(grouped.values())
    .sort((a, b) => b.total - a.total)
    .map((g, i): ExplorerRow => {
      const topTarget = describeTopTarget(g);
      return {
        id: `fec-sp-${g.id || i}-${g.cycle}`,
        _filterVal: g.cycle,
        cells: {
          committee: g.name,
          id: g.id || NOT_REPORTED,
          cycle: g.cycle,
          total: formatUsdOrNotReported(g.total),
          support: formatUsdOrNotReported(g.support),
          oppose: formatUsdOrNotReported(g.oppose),
        },
        ...(topTarget ? { cellSubtext: { committee: topTarget } } : {}),
        ...(/^C\d{8}$/i.test(g.id)
          ? { cellDestinations: { committee: { kind: 'archetype', archetype: 'pac-committee', key: g.id.toUpperCase() } } }
          : {}),
        sortValues: { total: g.total, support: g.support, oppose: g.oppose },
      };
    });
}

function addReported(sum: number | null, value: unknown): number | null {
  const amount = asOptionalNumber(value);
  return amount === null ? sum : (sum ?? 0) + amount;
}

/** "economics-and-public-finance" -> "Economics and public finance" */
function topicLabel(slug: string): string {
  const words = slug.replace(/-/g, ' ');
  return words.charAt(0).toUpperCase() + words.slice(1);
}

interface IssueYear {
  code: string;
  yr: string;
  inc: number | null;
  exp: number | null;
  count: number;
}

/** One row per issue and year. A filing counts in full under every issue it lists. */
export function transformLobbyingIssueExplorerRows(
  raw: Record<string, unknown>[],
  issueNames: ReadonlyMap<string, string> = new Map()
): ExplorerRow[] {
  const grouped = new Map<string, IssueYear>();
  for (const r of raw) {
    const code = s(r.issue_code).toUpperCase() || NOT_REPORTED;
    const yr = s(r.period_end || r.period_start).slice(0, 4) || NOT_REPORTED;
    const key = `${code}::${yr}`;
    const cur = grouped.get(key) ?? { code, yr, inc: null, exp: null, count: 0 };
    cur.inc = addReported(cur.inc, r.income);
    cur.exp = addReported(cur.exp, r.expenses);
    cur.count += 1;
    grouped.set(key, cur);
  }
  const largest = (g: IssueYear) => Math.max(g.inc ?? 0, g.exp ?? 0);
  return Array.from(grouped.values())
    .sort((a, b) => b.yr.localeCompare(a.yr) || largest(b) - largest(a))
    .map((g, i): ExplorerRow => {
      const topicSlug = resolveLdaIssueTopicSlug(g.code);
      const issue = issueNames.get(g.code) ?? g.code;
      return {
        id: `lda-iss-${g.code}-${g.yr}-${i}`,
        _filterVal: g.yr,
        cells: {
          issue,
          year: g.yr,
          income: formatUsdOrNotReported(g.inc),
          expenses: formatUsdOrNotReported(g.exp),
          filings: g.count.toLocaleString('en-US'),
          code: g.code,
        },
        cellDestinations: {
          issue: topicSlug
            ? { kind: 'topic', topicId: topicSlug, label: topicLabel(topicSlug) }
            : { kind: 'archetype', archetype: 'atlas-concept', key: issue },
        },
        sortValues: {
          income: sortKeyOrEmpty(g.inc),
          expenses: sortKeyOrEmpty(g.exp),
          filings: g.count,
          year: n(g.yr),
        },
      };
    });
}

async function loadOutsideSpendersTab(ctx: ExplorerLoaderContext): Promise<ExplorerDataset> {
  const [expenditures, summaries] = await Promise.all([
    readWholeTable(ctx, 'fec_independent_expenditures', [
      'spender_native_id',
      'spender_name',
      'candidate_name',
      'support_oppose_code',
      'amount',
      'report_number',
      'previous_report_number',
      'source_cycle',
    ]),
    readWholeTable(ctx, 'fec_reported_financial_summaries', [
      'summary_type',
      'source_cycle',
      'committee_native_id',
    ]),
  ]);
  const committeesWithReports = new Set(
    summaries
      .filter((r) => s(r.summary_type).startsWith('committee-summary'))
      .map((r) => committeeCycleKey(r.source_cycle, r.committee_native_id))
  );
  const { totals, cycles, unsupportedFilers } = summarizeIndependentExpenditures(
    expenditures,
    committeesWithReports
  );
  const rows = transformFecOutsideSpenderExplorerRows(totals);
  const cycleText = cycles.join(', ');
  return {
    title: 'Explore lobbying spending and FEC outside spenders',
    subtitle: `Money that groups told the FEC they spent on their own to support or oppose federal candidates (independent expenditures). Covers the ${cycleText} election cycle${cycles.length === 1 ? '' : 's'}; replaced reports are not counted twice.`,
    searchPlaceholder: 'Search PAC or committee name, candidate, or FEC ID…',
    sourceTable: 'fec_independent_expenditures',
    tabs: MONEY_TABS,
    activeTab: 'spenders',
    filterLabel: 'Election cycle',
    filterOptions: newestFirstFilterOptions(rows.map((r) => r._filterVal || '')),
    sourceTotalRows: ctx.tableCount('fec_independent_expenditures'),
    scannedRows: expenditures.length,
    ...(unsupportedFilers > 0
      ? {
          scopeNote: `${unsupportedFilers.toLocaleString('en-US')} filers are left out because they have no committee finance report to back their claims.`,
        }
      : {}),
    columns: [
      { key: 'committee', label: 'Spender' },
      { key: 'id', label: 'FEC ID', mono: true, officialIdType: 'fec' },
      { key: 'cycle', label: 'Cycle', mono: true },
      { key: 'total', label: 'Total spent', align: 'right', mono: true },
      { key: 'support', label: 'Supporting', align: 'right', mono: true },
      { key: 'oppose', label: 'Opposing', align: 'right', mono: true },
    ],
    rows,
  };
}

async function loadLobbyingIssuesTab(ctx: ExplorerLoaderContext): Promise<ExplorerDataset> {
  const [raw, multi] = await Promise.all([
    readWholeTable(ctx, 'lobbying_issue_financial_observations', [
      'issue_code',
      'income',
      'expenses',
      'period_start',
      'period_end',
    ]),
    getMultiCatalogData(),
  ]);
  const rows = transformLobbyingIssueExplorerRows(
    raw,
    vocabularyLabelsByCode(multi.atlasConcepts, LDA_ISSUE_SCHEME)
  );
  return {
    title: 'Explore lobbying spending and FEC outside spenders',
    subtitle:
      'What lobbying firms earned, and what organizations spent on their own lobbying, on filings that list each issue. A client’s own expenses can include the fees it paid to firms.',
    searchPlaceholder: 'Search policy issue or code (e.g. Health, Energy, TAX, HCR)…',
    sourceTable: 'lobbying_issue_financial_observations',
    tabs: MONEY_TABS,
    activeTab: 'issues',
    filterLabel: 'Filing year',
    filterOptions: newestFirstFilterOptions(rows.map((r) => r._filterVal || '')),
    sourceTotalRows: ctx.tableCount('lobbying_issue_financial_observations'),
    scannedRows: raw.length,
    scopeNote:
      'Each filing counts in full under every issue it lists. Do not add issues together: this is not money spent on one issue alone.',
    columns: [
      { key: 'issue', label: 'Policy issue' },
      { key: 'year', label: 'Year', mono: true },
      { key: 'income', label: 'Firm income on filings', align: 'right', mono: true },
      { key: 'expenses', label: 'In-house expenses on filings', align: 'right', mono: true },
      { key: 'filings', label: 'Filings that list it', align: 'right', mono: true },
      { key: 'code', label: 'Code', mono: true },
    ],
    rows,
  };
}

export async function loadMoneyInfluenceExplorer(
  ctx: ExplorerLoaderContext
): Promise<ExplorerDataset> {
  return ctx.requestedTab === 'spenders' ? loadOutsideSpendersTab(ctx) : loadLobbyingIssuesTab(ctx);
}
