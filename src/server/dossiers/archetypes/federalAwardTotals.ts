import type { CoverageState } from '../../../types/coverage.ts';
import type { DdkTableRef } from '../../../types/navigation.ts';
import type { DataTableSection, KeyStat } from '../../../types/visualizations.ts';
import { asOptionalNumber, asString as s } from '../../../utils/civicPrimitives.ts';
import { formatCoverageStatDisplay } from '../../../utils/coverageDisplay.ts';
import { formatUsdCompact } from '../../../utils/formatters.ts';
import { readRowsByRowGroupKey } from '../../core/parquetSlice.ts';
import { logDegradedRead } from '../../logger.ts';
import { getLiveManifest } from '../../manifestService.ts';
import { reportedAmounts } from '../../reportedText.ts';
import type { RawDossierRow } from '../dossierHelpers.ts';

const TABLE_ID = 'corp-award-totals';
const PERIOD = 'Trailing 12 months';
const ALL_AWARD_TYPES = 'Contracts, grants, loans and other assistance together.';

export interface AwardTotalsRead {
  rows: RawDossierRow[];
  coverage: CoverageState;
  /** Date of the catalog; the table itself states no as-of date. */
  catalogDate?: string;
}

interface AwardTotals {
  tables: DataTableSection[];
  stats: KeyStat[];
  ddkTables: DdkTableRef[];
}

/**
 * How USAspending counts one organization. A parent row already contains its children, so
 * P and C are never added. R holds awards with no parent on record, which neither P nor C has.
 */
const LEVELS: Record<string, { label: string; meaning: string } | undefined> = {
  P: {
    label: 'As a parent company',
    meaning: 'Awards to every organization that named it as parent, itself included.',
  },
  C: {
    label: 'As the recipient, with a parent on record',
    meaning: 'Awards made to this organization itself. The parent company’s total also counts them.',
  },
  R: {
    label: 'As the recipient, no parent on record',
    meaning: 'Awards made to this organization itself, not counted under any parent.',
  },
};
const LEVEL_ORDER = ['P', 'C', 'R'];

const levelOf = (row: RawDossierRow): string => s(row.recipient_level).toUpperCase();

const sumOf = (amounts: Map<string, number>, levels: string[]): number | null => {
  const known = levels.flatMap((level) => amounts.get(level) ?? []);
  return known.length > 0 ? known.reduce((sum, amount) => sum + amount, 0) : null;
};

export function buildFederalAwardTotals(rawUei: string, read: AwardTotalsRead): AwardTotals {
  const uei = rawUei.trim().toUpperCase();
  if (!uei) return { tables: [], stats: [], ddkTables: [] };
  const ddkTables: DdkTableRef[] = [
    {
      tableName: 'usaspending_recipients',
      plainRole: 'USAspending award totals by recipient, trailing 12 months',
      filterHint: `uei = '${uei.replace(/[^A-Z0-9]/g, '')}'`,
    },
  ];
  const baseStat = {
    periodLabel: PERIOD,
    ...(read.catalogDate ? { asOfDate: read.catalogDate } : {}),
    stafferNote: 'usaspending_recipients by uei. Levels P + R or C + R, never P + C.',
  };
  if (read.coverage.state === 'failed' || read.coverage.state === 'not_loaded') {
    const { displayValue } = formatCoverageStatDisplay(read.coverage);
    return {
      tables: [],
      stats: [
        {
          ...baseStat,
          label: 'Federal awards',
          value: displayValue,
          coverage: read.coverage,
          plainNote: 'The award totals could not be read right now.',
        },
      ],
      ddkTables,
    };
  }

  const rows = read.rows
    .filter((row) => s(row.uei).toUpperCase() === uei && LEVELS[levelOf(row)])
    .sort((a, b) => LEVEL_ORDER.indexOf(levelOf(a)) - LEVEL_ORDER.indexOf(levelOf(b)));
  const amounts = new Map<string, number>();
  for (const row of rows) {
    const amount = asOptionalNumber(row.total_award_amount);
    if (amount !== null) amounts.set(levelOf(row), amount);
  }
  if (amounts.size === 0) {
    return {
      tables: [],
      stats: [
        {
          ...baseStat,
          label: 'Federal awards',
          value: 'Not reported',
          scopeNote: `${PERIOD}. USAspending lists no total for this registration number.`,
          plainNote: ALL_AWARD_TYPES,
        },
      ],
      ddkTables,
    };
  }

  const scope = `${PERIOD}${read.catalogDate ? `, catalog of ${read.catalogDate}` : ''}`;
  const stat = (label: string, amount: number, note: string): KeyStat => ({
    ...baseStat,
    label,
    value: formatUsdCompact(amount),
    numericValue: amount,
    unitKind: 'usd',
    scopeNote: scope,
    targetSectionId: TABLE_ID,
    plainNote: `${note} ${ALL_AWARD_TYPES}`,
  });
  const direct = sumOf(amounts, ['C', 'R']);
  const family = amounts.has('P') ? sumOf(amounts, ['P', 'R']) : null;
  const stats: KeyStat[] = [];
  // Many awards of a subsidiary sit under its own parent. Its family figure is then the
  // smaller one, and calling that "with subsidiaries" would mislead; the table explains it.
  if (family !== null && family > (direct ?? 0)) {
    stats.push(
      stat('Federal awards, subsidiaries included', family, 'Awards to this organization and those that name it as parent.')
    );
  }
  if (direct !== null) {
    stats.push(
      stat('Federal awards, this organization', direct, 'Awards made to this organization itself.')
    );
  }

  return {
    tables: [
      {
        id: TABLE_ID,
        title: 'Federal awards over the trailing 12 months',
        subtitle: `${ALL_AWARD_TYPES} Matched by the organization’s federal registration number (UEI).`,
        sourceTable: 'usaspending_recipients',
        totalMatches: rows.length,
        scopeNote: `${amounts.has('P') && amounts.has('C') ? 'These rows overlap, so do not add them up. ' : ''}USAspending gives no exact end date${read.catalogDate ? `; our catalog is dated ${read.catalogDate}` : ''}.`,
        coverage: { state: 'complete', count: rows.length },
        columns: [
          { key: 'level', label: 'Counted as' },
          { key: 'meaning', label: 'What the total includes' },
          { key: 'amount', label: 'Awards', align: 'right', mono: true },
        ],
        rows: rows.map((row) => {
          const level = levelOf(row);
          const amount = asOptionalNumber(row.total_award_amount);
          const id = s(row.recipient_id);
          return {
            id: `award-total-${level}`,
            cells: {
              level: LEVELS[level]?.label ?? '',
              meaning: LEVELS[level]?.meaning ?? '',
              amount: amount === null ? 'Not reported' : formatUsdCompact(amount),
            },
            sortValues: reportedAmounts({ amount }),
            cellHrefs: /^[0-9a-f-]+-[PCR]$/.test(id)
              ? {
                  level: {
                    url: `https://www.usaspending.gov/recipient/${id}/latest`,
                    label: 'Open recipient profile on USAspending.gov',
                    external: true,
                  },
                }
              : undefined,
          };
        }),
      },
    ],
    stats,
    ddkTables,
  };
}

/** Looks up one registration number; the table is too large to keep in memory for a page. */
export async function readFederalAwardTotals(uei: string): Promise<AwardTotalsRead> {
  try {
    const manifest = await getLiveManifest();
    if (!manifest.byTableName.usaspending_recipients?.url) {
      return { rows: [], coverage: { state: 'not_loaded', reason: 'Award totals are not in the catalog.' } };
    }
    const { rows, coverage } = await readRowsByRowGroupKey<RawDossierRow>(
      manifest,
      'usaspending_recipients',
      'uei',
      [uei.trim().toUpperCase()],
      ['uei', 'recipient_id', 'recipient_level', 'total_award_amount']
    );
    return { rows, coverage, catalogDate: manifest.updatedDate };
  } catch (err) {
    logDegradedRead('federalAwardTotals', 'usaspending_recipients', err);
    return {
      rows: [],
      coverage: { state: 'failed', reason: 'Federal award totals could not be loaded.' },
    };
  }
}
