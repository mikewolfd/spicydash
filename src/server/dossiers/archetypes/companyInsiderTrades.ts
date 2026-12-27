/** What a company's directors, officers and largest owners bought and sold of its shares. */
import type { DdkTableRef } from '../../../types/navigation.ts';
import type { DataTableSection, KeyStat } from '../../../types/visualizations.ts';
import type { CoverageState } from '../../../types/coverage.ts';
import { formatCleanDateToken } from '../../../utils/civicLabelFormatters.ts';
import { countOf } from '../../../utils/joinNames.ts';
import { collectInsiderTrades, describeInsiderTrade, INSIDER_TRADES } from '../../insiderTrades.ts';
import { NOT_REPORTED, reportedAmounts } from '../../reportedText.ts';
import { readKeyedRows } from '../keyedReads.ts';

const MAX_ROWS_SHOWN = 30;
const SECTION_ID = 'corp-insider-trades';

interface InsiderTradeSection {
  tables: DataTableSection[];
  stats: KeyStat[];
  ddkTables: DdkTableRef[];
}

export function buildInsiderTrades(
  rows: readonly Record<string, unknown>[],
  coverage?: CoverageState
): InsiderTradeSection | undefined {
  const trades = collectInsiderTrades(rows);
  if (trades.length === 0) return undefined;
  const purchases = trades.filter((trade) => trade.bought).length;
  const sales = trades.length - purchases;
  const shown =
    trades.length > MAX_ROWS_SHOWN
      ? `Showing the newest ${MAX_ROWS_SHOWN} of ${trades.length.toLocaleString('en-US')} trades. `
      : '';
  return {
    tables: [
      {
        id: SECTION_ID,
        title: 'Stock trades by company insiders',
        subtitle:
          'Shares of this company that its directors, officers and owners of more than 10% reported buying or selling. Insiders sell for many reasons, such as taxes or a home, so a sale alone says little.',
        sourceTable: INSIDER_TRADES.table,
        totalMatches: trades.length,
        scopeNote: `${shown}Covers reports since 2023. The SEC releases them once a quarter, so the newest trades can be about three months old. Grants, gifts, options and shares withheld for taxes are left out. Names are as the SEC lists them, with a person’s last name first.`,
        ...(coverage ? { coverage } : {}),
        columns: [
          { key: 'date', label: 'Trade date', mono: true },
          { key: 'who', label: 'Insider' },
          { key: 'role', label: 'Role' },
          { key: 'action', label: 'Bought or sold' },
          { key: 'shares', label: 'Shares', align: 'right', mono: true },
          { key: 'value', label: 'Value', align: 'right', mono: true },
          { key: 'filed', label: 'Reported', mono: true },
        ],
        rows: trades.slice(0, MAX_ROWS_SHOWN).map((trade) => ({
          id: trade.id,
          cells: {
            ...describeInsiderTrade(trade),
            date: formatCleanDateToken(trade.traded) || NOT_REPORTED,
            filed: formatCleanDateToken(trade.filed) || NOT_REPORTED,
          },
          sortValues: reportedAmounts({ shares: trade.shares, value: trade.value }),
          cellHrefs: { filed: { url: trade.url, label: 'Open the report at the SEC', external: true } },
        })),
      },
    ],
    stats: [
      {
        key: 'insider-trades',
        label: 'Insider trades',
        value: `${countOf(purchases, 'purchase', 'purchases')}, ${countOf(sales, 'sale', 'sales')}`,
        scopeNote: 'Reported since 2023',
        targetSectionId: SECTION_ID,
        plainNote: 'Trades in this company’s shares by its own directors, officers and owners of more than 10%.',
        stafferNote: 'sec_insider_trades by issuer CIK, codes P and S, one for each report and day, without restated rows.',
      },
    ],
    ddkTables: [{ tableName: INSIDER_TRADES.table, plainRole: 'Stock trades that company insiders reported to the SEC' }],
  };
}

export async function readCompanyInsiderTrades(cik: string): Promise<InsiderTradeSection | undefined> {
  const { rows, coverage } = await readKeyedRows(INSIDER_TRADES, [cik.replace(/^0+/, '').padStart(10, '0')]);
  return buildInsiderTrades(rows, coverage);
}
