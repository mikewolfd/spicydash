import type { ArchetypeSpec } from '../../../data/archetypeRegistry.ts';
import type {
  DdkTableRef,
  RollupMode,
} from '../../../types/navigation.ts';
import type {
  DataTableSection,
  KeyStat,
} from '../../../types/visualizations.ts';
import type { LiveArchetypeDossier } from '../../../types/entities.ts';
import {
  asNumber as n,
  asOptionalNumber as optNum,
  asString as s,
  formatIsoDate,
} from '../../../utils/civicPrimitives.ts';
import { normalizeDisplayName } from '../../../utils/displayNormalization.ts';
import type { CoverageState } from '../../../types/coverage.ts';
import { formatUsdCompact } from '../../../utils/formatters.ts';
import { kindKey, type FiledTable } from '../../core/lookupFiles.ts';
import { requireReadableSource, withAsOfDate, type RawDossierRow } from '../dossierHelpers.ts';
import { readFiledRows } from '../keyedReads.ts';
import { countCoverage, isUnreadCoverage, sumReported } from '../reportedValues.ts';
import { readFecProfiles } from './fecProfiles.ts';
import { buildSameNameChoicesDossier } from '../sameNameChoices.ts';
import { fmtReportedUsd, reportedAmounts, unnamedRecord } from '../../reportedText.ts';

const FEC_COMMITTEE_ID_RE = /^C\d{8}$/;

/**
 * Finds a committee's rows. With an ID only the ID counts, because many committees share
 * a name. Without one, a name is used only when all rows with it belong to one ID.
 */
function matchCommitteeRows(
  rows: RawDossierRow[],
  idColumn: string,
  nameColumn: string,
  committeeId: string,
  committeeName: string
): RawDossierRow[] {
  if (committeeId) return rows.filter((r) => s(r[idColumn]).toUpperCase() === committeeId);
  const wanted = committeeName.trim().toLowerCase();
  if (wanted.length < 5) return [];
  const sameName = rows.filter(
    (r) =>
      s(r[nameColumn]).toLowerCase() === wanted &&
      FEC_COMMITTEE_ID_RE.test(s(r[idColumn]).toUpperCase())
  );
  const ids = new Set(sameName.map((r) => s(r[idColumn]).toUpperCase()));
  return ids.size === 1 ? sameName : [];
}

interface CommitteeEnrichment {
  tables: DataTableSection[];
  stats: KeyStat[];
  ddkTables: DdkTableRef[];
}

function buildFinanceSection(rows: RawDossierRow[], coverage?: CoverageState): CommitteeEnrichment {
  const cycles = rows.slice().sort((a, b) => n(b.source_cycle) - n(a.source_cycle));
  const totalReceipts = sumReported(cycles, ['receipts']);
  const cycleNames = cycles.map((p) => s(p.source_cycle)).filter(Boolean);
  const through = formatIsoDate(cycles[0]?.period_end);
  return {
    tables: [
      withAsOfDate(
        {
          id: 'pac-fec-finances',
          title: 'Money raised and spent, by election cycle',
          subtitle: 'Totals the committee reported to the Federal Election Commission for each two-year cycle.',
          sourceTable: 'fec_financial_profiles',
          coverage: countCoverage(coverage, cycles.length),
          columns: [
            { key: 'cycle', label: 'Cycle', mono: true },
            { key: 'through', label: 'Reported through', mono: true },
            { key: 'receipts', label: 'Raised', align: 'right', mono: true },
            { key: 'disbursements', label: 'Spent', align: 'right', mono: true },
            { key: 'coh', label: 'Cash on hand', align: 'right', mono: true },
            { key: 'debts', label: 'Debts owed', align: 'right', mono: true },
          ],
          rows: cycles.map((p, idx) => ({
            id: `pf-${idx}`,
            cells: {
              cycle: s(p.source_cycle) || 'Not reported',
              through: formatIsoDate(p.period_end) || 'Not reported',
              receipts: fmtReportedUsd(p.receipts),
              disbursements: fmtReportedUsd(p.disbursements),
              coh: fmtReportedUsd(p.cash_on_hand),
              debts: fmtReportedUsd(p.debts_owed),
            },
            sortValues: reportedAmounts({
              receipts: p.receipts, disbursements: p.disbursements, coh: p.cash_on_hand, debts: p.debts_owed,
            }),
          })),
        },
        through || undefined
      ),
    ],
    stats: [
      {
        label: 'FEC receipts',
        value: totalReceipts === null ? 'Not reported' : formatUsdCompact(totalReceipts),
        numericValue: totalReceipts ?? undefined,
        unitKind: 'usd',
        scopeNote: `${cycleNames.join(', ')} election ${cycleNames.length === 1 ? 'cycle' : 'cycles'}${through ? `, reported through ${through}` : ''}`,
        asOfDate: through || undefined,
        targetSectionId: 'pac-fec-finances',
        plainNote: 'Money the committee reported raising.',
        stafferNote: 'fec_financial_profiles by entity_id.',
      },
    ],
    ddkTables: [{ tableName: 'fec_financial_profiles', plainRole: 'FEC committee financial summary profiles' }],
  };
}

interface CycleSpending {
  cycle: string;
  support: number;
  oppose: number;
  total: number;
  topCandidate: string;
  topAmount: number;
}

function groupSpendingByCycle(rows: RawDossierRow[]): CycleSpending[] {
  const byCycle = new Map<string, CycleSpending>();
  for (const x of rows) {
    const amount = optNum(x.total);
    if (amount === null) continue;
    const cycle = s(x.source_cycle) || 'Not reported';
    const side = s(x.support_oppose).toUpperCase();
    const cur = byCycle.get(cycle) ?? {
      cycle, support: 0, oppose: 0, total: 0, topCandidate: '', topAmount: 0,
    };
    if (side === 'S') cur.support += amount;
    else if (side === 'O') cur.oppose += amount;
    cur.total += amount;
    if (amount > cur.topAmount && s(x.candidate_name)) {
      cur.topAmount = amount;
      cur.topCandidate = `Largest listed: ${formatUsdCompact(amount)} ${side === 'O' ? 'against' : 'for'} ${normalizeDisplayName(s(x.candidate_name))}`;
    }
    byCycle.set(cycle, cur);
  }
  return Array.from(byCycle.values()).sort((a, b) => n(b.cycle) - n(a.cycle));
}

/** The source follows a chosen set of candidates, so it never holds a group's full spending. */
const countCandidates = (rows: RawDossierRow[]): number =>
  new Set(rows.map((r) => s(r.candidate_id || r.candidate_name)).filter(Boolean)).size;

export const OUTSIDE_SPENDING: FiledTable<number> = {
  table: 'fec_outside_spending_spenders',
  keyColumn: 'spender_id',
  columns: [
    'spender_id', 'spender_name', 'candidate_id', 'candidate_name', 'support_oppose', 'total', 'source_cycle',
  ],
  keysOf: (row) => [s(row.spender_id)],
  summarize: countCandidates,
};

export const FEC_COMMITTEES: FiledTable = {
  table: 'fec_committees',
  keyColumn: 'committee',
  columns: [
    'committee_id', 'name', 'committee_type_full', 'designation_full', 'state', 'treasurer_name', 'last_file_date',
  ],
  keysOf: (row) => [s(row.committee_id), kindKey('name', s(row.name))],
};

function buildOutsideSpendingSection(
  rows: RawDossierRow[],
  candidatesCovered: number,
  coverage?: CoverageState
): CommitteeEnrichment {
  const cycles = groupSpendingByCycle(rows);
  const total = cycles.reduce((acc, c) => acc + c.total, 0);
  const scopeNote = `Counts only spending on the ${candidatesCovered.toLocaleString('en-US')} federal candidates this source follows. The group may have spent far more on others.`;
  return {
    tables: [
      {
        id: 'pac-outside-spending',
        title: 'Spending for and against candidates',
        subtitle: 'Independent spending reported to the FEC: ads and other efforts made without coordinating with a campaign. Any payments listed elsewhere on this page come from another FEC file, which can cover more candidates, so the amounts can differ.',
        sourceTable: 'fec_outside_spending_spenders',
        scopeNote,
        coverage: coverage?.state === 'partial_sample' ? coverage : undefined,
        columns: [
          { key: 'cycle', label: 'Cycle', mono: true },
          { key: 'support', label: 'Supporting', align: 'right', mono: true },
          { key: 'oppose', label: 'Opposing', align: 'right', mono: true },
          { key: 'total', label: 'Total', align: 'right', mono: true },
        ],
        rows: cycles.map((x, idx) => ({
          id: `osp-${idx}`,
          cells: {
            cycle: x.cycle,
            support: formatUsdCompact(x.support),
            oppose: formatUsdCompact(x.oppose),
            total: formatUsdCompact(x.total),
          },
          sortValues: { support: x.support, oppose: x.oppose, total: x.total },
          cellSubtext: x.topCandidate ? { cycle: x.topCandidate } : undefined,
        })),
      },
    ],
    stats: [
      {
        label: 'Outside spending we can see',
        value: formatUsdCompact(total),
        numericValue: total,
        unitKind: 'usd',
        scopeNote,
        targetSectionId: 'pac-outside-spending',
        plainNote: 'Independent spending for or against the candidates covered.',
        stafferNote: 'fec_outside_spending_spenders by spender_id (full table read).',
      },
    ],
    ddkTables: [{ tableName: 'fec_outside_spending_spenders', plainRole: 'FEC outside spending summaries' }],
  };
}

/** Says that a source was not checked; adds nothing when it was read and had no rows. */
function buildUnreadSection(label: string, coverage?: CoverageState): CommitteeEnrichment {
  if (!coverage || !isUnreadCoverage(coverage)) return { tables: [], stats: [], ddkTables: [] };
  return {
    tables: [],
    stats: [
      {
        label,
        value: 'Couldn’t load',
        coverage,
        plainNote: 'This was not checked for this visit. Try again later.',
        stafferNote: 'Source table read did not complete.',
      },
    ],
    ddkTables: [],
  };
}

export function transformPacCommitteeEnrichment(
  opts: { name: string; fecCommitteeId?: string },
  spenderRows: RawDossierRow[],
  profileRows: RawDossierRow[],
  profilesCoverage?: CoverageState,
  spendersCoverage?: CoverageState,
  candidatesCovered = countCandidates(spenderRows)
): CommitteeEnrichment {
  const committeeId = (opts.fecCommitteeId ?? '').trim().toUpperCase();
  const finance = matchCommitteeRows(profileRows, 'entity_id', 'entity_name', committeeId, opts.name);
  const spending = matchCommitteeRows(spenderRows, 'spender_id', 'spender_name', committeeId, opts.name);
  const sections = [
    finance.length > 0
      ? buildFinanceSection(finance, profilesCoverage)
      : buildUnreadSection('FEC receipts', profilesCoverage),
    spending.length > 0
      ? buildOutsideSpendingSection(spending, candidatesCovered, spendersCoverage)
      : buildUnreadSection('Outside spending', spendersCoverage),
  ];
  return {
    tables: sections.flatMap((x) => x.tables),
    stats: sections.flatMap((x) => x.stats),
    ddkTables: sections.flatMap((x) => x.ddkTables),
  };
}

export async function enrichPacCommitteeDossier(opts: {
  name: string;
  fecCommitteeId: string;
}): Promise<CommitteeEnrichment & { requireSources: () => void }> {
  const [spenders, profiles] = await Promise.all([
    readFiledRows(OUTSIDE_SPENDING, [opts.fecCommitteeId]),
    readFecProfiles([opts.fecCommitteeId]),
  ]);
  return {
    ...transformPacCommitteeEnrichment(opts, spenders.rows, profiles.rows, profiles.coverage, spenders.coverage, spenders.summary),
    /** Throws when one of the two tables could not be read, so that "nothing found" is not certain. */
    requireSources: () => {
      requireReadableSource(spenders, 'FEC outside spending');
      requireReadableSource(profiles, 'FEC committee finances');
    },
  };
}

/** Lists the committees that share a name, so none is opened as if it were the only one. */
function buildCommitteeChoices(
  spec: ArchetypeSpec,
  rollupMode: RollupMode,
  name: string,
  committees: RawDossierRow[]
): LiveArchetypeDossier {
  return buildSameNameChoicesDossier({
    spec,
    rollupMode,
    requestedName: name,
    noun: { singular: 'committee', plural: 'committees' },
    exactName: true,
    choices: committees.map((c) => ({
      key: s(c.committee_id),
      name: normalizeDisplayName(s(c.name)),
      detail: [
        `FEC ${s(c.committee_id)}`,
        s(c.committee_type_full),
        s(c.state),
        s(c.last_file_date) ? `last filed ${formatIsoDate(c.last_file_date)}` : '',
      ]
        .filter(Boolean)
        .join(' · '),
    })),
    sourceTable: 'fec_committees',
    sourceRole: 'FEC registered political committees',
  });
}

export async function buildPacCommitteeDossier(
  spec: ArchetypeSpec,
  key: string,
  rollupMode: RollupMode
): Promise<LiveArchetypeDossier | null> {
  const trimmed = key.trim();
  const upper = trimmed.toUpperCase();
  const isFecId = FEC_COMMITTEE_ID_RE.test(upper);

  const committees = await readFiledRows(FEC_COMMITTEES, [isFecId ? upper : `name:${trimmed}`]);
  requireReadableSource(committees, 'FEC committee list');
  const matches = committees.rows;
  if (matches.length > 1) return buildCommitteeChoices(spec, rollupMode, trimmed, matches);
  const matched = matches[0];
  if (!matched && !isFecId) return null;

  const fecId = s(matched?.committee_id) || upper;
  const displayName = normalizeDisplayName(s(matched?.name)) || unnamedRecord('committee', fecId);
  const enriched = await enrichPacCommitteeDossier({ name: displayName, fecCommitteeId: fecId });
  if (!matched && enriched.tables.length === 0) {
    enriched.requireSources();
    return null;
  }

  const committeeTypeFull = s(matched?.committee_type_full);
  const committeeState = s(matched?.state);
  const committeeDesig = s(matched?.designation_full);
  const committeeTreasurer = s(matched?.treasurer_name);
  const registration = [
    committeeTypeFull ? `type: ${committeeTypeFull}` : '',
    committeeState ? `state: ${committeeState}` : '',
  ]
    .filter(Boolean)
    .join('; ');
  const fecUrl = fecId ? `https://www.fec.gov/data/committee/${encodeURIComponent(fecId)}/` : undefined;
  return {
    key: fecId,
    archetype: 'pac-committee',
    archetypeLabel: committeeTypeFull || spec.label,
    engineGroup: spec.engineGroup,
    title: displayName,
    subtitle: [
      committeeTypeFull || 'Political committee',
      fecId ? `FEC ${fecId}` : '',
      committeeState,
    ]
      .filter(Boolean)
      .join(' · '),
    catalogSources: ['spicygov'],
    servingTable: 'fec_committees',
    rollupMode,
    supportsParentRollup: false,
    inConnectionGraph: false,
    precomputedTrails: [],
    conflictCount: 0,
    plainSummary: `${displayName} is registered with the Federal Election Commission as a political committee${registration ? ` (${registration})` : ''}.`,
    whyItMatters:
      'Shows what this committee told the Federal Election Commission it raised and spent.',
    externalLinks: fecUrl ? [{ label: 'Open FEC committee profile', url: fecUrl }] : [],
    identifiersHeading: 'FEC committee record',
    identifiers: [
      ...(fecId ? [{ label: 'FEC committee ID', value: fecId, system: 'fec_committee', href: fecUrl }] : []),
      ...(committeeDesig ? [{ label: 'Designation', value: committeeDesig, system: 'plain' }] : []),
      ...(committeeTreasurer ? [{ label: 'Treasurer', value: normalizeDisplayName(committeeTreasurer), system: 'plain' }] : []),
      ...(committeeState ? [{ label: 'State', value: committeeState, system: 'plain' }] : []),
    ],
    stats: enriched.stats,
    relationships: [],
    tables: enriched.tables,
    ddkTables: [
      {
        tableName: 'fec_committees',
        plainRole: 'FEC registered political committees',
        filterHint: fecId ? `committee_id = '${fecId}'` : undefined,
      },
      ...enriched.ddkTables,
    ],
  };
}
