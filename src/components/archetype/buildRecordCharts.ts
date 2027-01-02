import type { LiveArchetypeDossier } from '../../types/entities';
import type { DataTableRow, DataTableSection } from '../../types/visualizations';
import { formatReadableDate } from '../../utils/homepageFormatting';
import { truncateText } from '../../utils/civicPrimitives';
import { spellOutDates } from '../../utils/readerText';
import { readNumberCell } from '../blocks/table/sortTableRows';

export interface ChartSegment {
  label: string;
  value: number;
  valueLabel: string;
  color: string;
}

export interface SplitRow {
  id: string;
  label: string;
  sublabel?: string;
  segments: ChartSegment[];
}

export interface ChartBar {
  id: string;
  label: string;
  value: number;
  valueLabel: string;
}

interface RecordChartText {
  id: string;
  title: string;
  /** What the chart shows, in one sentence worked out from the same rows. */
  finding: string;
  sourceTable?: string;
}

/**
 * - `split`: each row is one whole, cut into its parts
 * - `bars`: amounts to compare, largest first
 * - `columns`: amounts over time, oldest first
 */
export type RecordChart =
  | (RecordChartText & { kind: 'split'; rows: SplitRow[] })
  | (RecordChartText & { kind: 'bars'; bars: ChartBar[] })
  | (RecordChartText & { kind: 'columns'; bars: ChartBar[] });

/** Two charts fill one row on a desktop. More would push the records themselves too far down. */
const MAX_CHARTS = 2;
const MAX_SPLIT_ROWS = 4;
const MAX_BARS = 6;

const YES_COLOR = 'var(--color-chart-3)';
const NO_COLOR = 'var(--color-chart-2)';
const FOR_COLOR = 'var(--color-chart-2)';
const AGAINST_COLOR = 'var(--color-chart-4)';
const NEUTRAL_COLOR = 'var(--color-chart-axis)';

const readableDay = (day: string) => (/^\d{4}-\d{2}-\d{2}$/.test(day) ? formatReadableDate(day) : day);

const formatCount = (value: number) => value.toLocaleString('en-US');

function describeCount(value: number, singular: string, plural = `${singular}s`): string {
  return `${formatCount(value)} ${value === 1 ? singular : plural}`;
}

function sum(values: number[]): number {
  return values.reduce((total, value) => total + value, 0);
}

function findFilledTable(dossier: LiveArchetypeDossier, id: string): DataTableSection | undefined {
  return dossier.tables.find((t) => t.id === id && t.rows.length > 0);
}

/** True when the page holds every row, so a count of the rows is a count of the records. */
function holdsEveryRow(tbl: DataTableSection): boolean {
  if (tbl.fetchFailed || tbl.coverage?.state === 'partial_sample') return false;
  return tbl.totalMatches === undefined || tbl.totalMatches <= tbl.rows.length;
}

function readCell(row: DataTableRow, key: string): number {
  return readNumberCell((row.cells[key] ?? '').trim()) ?? 0;
}

function countBy(rows: DataTableRow[], read: (row: DataTableRow) => string): [string, number][] {
  const counts = new Map<string, number>();
  for (const row of rows) {
    const name = read(row);
    if (name) counts.set(name, (counts.get(name) ?? 0) + 1);
  }
  return [...counts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
}

/** The largest counts as bars. The rest are added up in one last bar, so the bars cover every record. */
function toRankedBars(counts: [string, number][], noun: string): ChartBar[] {
  const shown = counts.length > MAX_BARS ? counts.slice(0, MAX_BARS - 1) : counts;
  const rest = counts.slice(shown.length);
  const bars = shown.map(([label, value]) => ({
    id: label,
    label,
    value,
    valueLabel: formatCount(value),
  }));
  if (rest.length === 0) return bars;
  const restTotal = sum(rest.map(([, value]) => value));
  return [
    ...bars,
    {
      id: 'all-others',
      label: `${formatCount(rest.length)} other ${noun}`,
      value: restTotal,
      valueLabel: formatCount(restTotal),
    },
  ];
}

/** One column for each year from first to last. A year without records keeps an empty place. */
function toYearColumns(years: string[]): ChartBar[] {
  const counts = new Map<number, number>();
  for (const text of years) {
    const year = Number(text.slice(0, 4));
    if (year > 1700) counts.set(year, (counts.get(year) ?? 0) + 1);
  }
  if (counts.size < 2) return [];
  const first = Math.min(...counts.keys());
  const last = Math.max(...counts.keys());
  return Array.from({ length: last - first + 1 }, (_, idx) => {
    const value = counts.get(first + idx) ?? 0;
    return {
      id: String(first + idx),
      label: String(first + idx),
      value,
      valueLabel: formatCount(value),
    };
  });
}

function describePeak(bars: ChartBar[], singular: string, plural?: string): string {
  const peak = Math.max(...bars.map((b) => b.value));
  const peaks = bars.filter((b) => b.value === peak);
  const total = describeCount(sum(bars.map((b) => b.value)), singular, plural);
  if (peaks.length > 1) return `${total} from ${bars[0].label} to ${bars[bars.length - 1].label}.`;
  return `${total} from ${bars[0].label} to ${bars[bars.length - 1].label}. The most in one year was ${formatCount(peak)}, in ${peaks[0].label}.`;
}

// ---------------------------------------------------------------- Bills

const DECIDING_VOTE_RE =
  /\bon (?:final )?passage\b|\band pass\b|\bconcur\b|\bconference report\b|\bveto\b|\bobjections of the president\b|^on the (?:bill|resolution|joint resolution)\b/i;

/** Votes about a main vote, such as sending a conference report back. */
const SIDE_VOTE_RE = /\b(?:recommit|table|refer|postpone|cloture|motion to proceed|instruct|reconsider)\b/i;

function buildBillVotesChart(dossier: LiveArchetypeDossier): RecordChart | null {
  const tbl = findFilledTable(dossier, 'bill-votes');
  if (!tbl) return null;
  const counted = tbl.rows.filter((r) => readCell(r, 'yes') + readCell(r, 'no') > 0);
  const deciding = counted.filter(({ cells: { title = '' } }) => DECIDING_VOTE_RE.test(title) && !SIDE_VOTE_RE.test(title));
  // A bill's text can be replaced after an early vote, so only the last main vote of each chamber speaks for it.
  const lastOfEach = deciding.filter((r, i) => deciding.findIndex((x) => x.cells.chamber === r.cells.chamber) === i);
  const picked = deciding.length > 0 ? lastOfEach : counted.slice(0, MAX_SPLIT_ROWS);
  const rows = picked
    .map((r): SplitRow => {
      const missed = readCell(r, 'missed');
      return {
        id: r.id,
        label: `${r.cells.chamber}: ${r.cells.title}`,
        sublabel: [
          spellOutDates(r.cells.date),
          // A tie, or a majority that lost, needs its reason (without leaking party tallies).
          r.cells.result,
          (r.cellSubtext?.result ?? '')
            .split(' · ')
            .filter((p) => / broke the tie|needed (?:two|three)-/i.test(p))
            .join(' · '),
          r.cellSubtext?.title ? truncateText(r.cellSubtext.title, 90, '…') : '',
        ].filter(Boolean).join(' · '),
        segments: [
          { label: 'Yes', value: readCell(r, 'yes'), valueLabel: r.cells.yes, color: YES_COLOR },
          { label: 'No', value: readCell(r, 'no'), valueLabel: r.cells.no, color: NO_COLOR },
          ...(missed > 0
            ? [{ label: 'Missed', value: missed, valueLabel: r.cells.missed, color: NEUTRAL_COLOR }]
            : []),
        ],
      };
    })
    .filter((r) => sum(r.segments.map((x) => x.value)) > 0);
  if (rows.length === 0) return null;
  const yes = rows[0].segments[0].value;
  const no = rows[0].segments[1].value;
  const which = rows.length === 1 ? 'The vote' : 'The latest of these';
  const recorded = tbl.totalMatches ?? tbl.rows.length;
  const all = recorded > rows.length ? ` The bill had ${describeCount(recorded, 'roll-call vote')} in all.` : '';
  return {
    kind: 'split',
    sourceTable: tbl.sourceTable,
    id: 'bill-votes-split',
    title: deciding.length > 0 ? `The last main roll-call vote in ${rows.length > 1 ? 'each chamber' : /^(?:House|Senate)$/.test(picked[0].cells.chamber) ? `the ${picked[0].cells.chamber}` : 'Congress'}` : 'How the latest votes went',
    finding:
      yes === no
        ? `${which} was tied at ${formatCount(yes)}.${all}`
        : `${which} had a margin of ${describeCount(Math.abs(yes - no), 'vote')}.${all}`,
    rows,
  };
}

const PARTY_COLORS: Record<string, string> = {
  Democrat: 'var(--color-chart-3)',
  Republican: 'var(--color-chart-4)',
};

function toPartySegments(rows: DataTableRow[]): ChartSegment[] {
  const major = Object.entries(PARTY_COLORS).map(([party, color]) => ({
    label: `${party}s`,
    value: rows.filter((r) => r.cells.party === party).length,
    color,
  }));
  const others = rows.length - sum(major.map((x) => x.value));
  return [...major, { label: 'Others', value: others, color: NEUTRAL_COLOR }]
    .filter((x) => x.value > 0)
    .map((x) => ({ ...x, valueLabel: formatCount(x.value) }));
}

function buildCosponsorChart(dossier: LiveArchetypeDossier): RecordChart | null {
  const tbl = findFilledTable(dossier, 'bill-cosponsors');
  if (!tbl || !holdsEveryRow(tbl)) return null;
  const total = tbl.rows.length;
  const segments = toPartySegments(tbl.rows);
  const majorCount = segments.filter((x) => x.label !== 'Others').length;
  const fromStart = tbl.rows.filter((r) => r.cellSubtext?.joined === 'From the start');
  const later = tbl.rows.filter((r) => r.cellSubtext?.joined !== 'From the start');
  const groups =
    fromStart.length > 0 && later.length > 0
      ? [
          { id: 'from-start', label: `${formatCount(fromStart.length)} from the start`, rows: fromStart },
          { id: 'later', label: `${formatCount(later.length)} joined later`, rows: later },
        ]
      : [];
  return {
    kind: 'split',
    sourceTable: tbl.sourceTable,
    id: 'bill-cosponsor-parties',
    title: 'Who signed on, by party',
    finding:
      majorCount === 2
        ? `The ${describeCount(total, 'cosponsor')} include members of both major parties. The text can change after members sign on.`
        : segments.length === 1
          ? total === 1
            ? `The only cosponsor is ${segments[0].label === 'Others' ? 'outside the two major parties' : `a ${segments[0].label.slice(0, -1)}`}.`
            : `All ${describeCount(total, 'cosponsor')} are ${segments[0].label === 'Others' ? 'outside the two major parties' : segments[0].label}.`
          : `Only one of the two major parties is among the ${describeCount(total, 'cosponsor')}.`,
    rows: [
      { id: 'cosponsors', label: describeCount(total, 'cosponsor'), segments },
      ...groups.map((g) => ({ id: g.id, label: g.label, segments: toPartySegments(g.rows) })),
    ],
  };
}

// ---------------------------------------------------------------- People and courts

function buildSponsoredBillsChart(dossier: LiveArchetypeDossier): RecordChart | null {
  const tbl = findFilledTable(dossier, 'member-sponsored-bills');
  if (!tbl) return null;
  const rows = tbl.rows.filter((r) => /[a-z]/i.test(r.cells.policy ?? '') && !/^not /i.test(r.cells.policy));
  const counts = countBy(rows, (r) => r.cells.policy);
  if (counts.length < 2) return null;
  const complete = holdsEveryRow(tbl);
  const [topArea, topCount] = counts[0];
  const basis = complete
    ? `the ${describeCount(rows.length, 'sponsored bill')} with a policy area`
    : `the ${formatCount(rows.length)} most recent sponsored bills with a policy area, out of ${formatCount(tbl.totalMatches ?? 0)}`;
  return {
    kind: 'bars',
    sourceTable: tbl.sourceTable,
    id: 'member-bill-areas',
    title: complete ? 'What their bills are about' : 'What their recent bills are about',
    finding: `${topArea} leads with ${formatCount(topCount)}. Counts ${basis}.`,
    bars: toRankedBars(counts, 'policy areas'),
  };
}

function buildCourtVoteChart(dossier: LiveArchetypeDossier): RecordChart | null {
  const split = dossier.stats.find((x) => x.label === 'Vote split')?.value.match(/^(\d+)\D(\d+)$/);
  if (!split) return null;
  const majority = Number(split[1]);
  const dissent = Number(split[2]);
  if (majority + dissent === 0) return null;
  return {
    kind: 'split',
    id: 'court-vote-split',
    title: 'How the justices voted',
    finding:
      dissent === 0
        ? 'The justices were unanimous.'
        : majority === dissent
          ? 'The justices divided evenly.'
          : `The majority had ${describeCount(majority - dissent, 'more vote')} than the dissent.`,
    rows: [
      {
        id: 'justices',
        label: describeCount(majority + dissent, 'vote'),
        segments: [
          { label: majority === dissent ? 'One side' : 'Majority', value: majority, valueLabel: String(majority), color: YES_COLOR },
          { label: majority === dissent ? 'Other side' : 'Dissent', value: dissent, valueLabel: String(dissent), color: NO_COLOR },
        ].filter((x) => x.value > 0),
      },
    ],
  };
}

function buildConfirmationChart(dossier: LiveArchetypeDossier): RecordChart | null {
  const tbl = findFilledTable(dossier, 'judge-appointments');
  if (!tbl) return null;
  const rows = tbl.rows.flatMap((r): SplitRow[] => {
    const vote = (r.cells.vote ?? '').match(/^(\d+)\/(\d+)/);
    if (!vote) return [];
    return [
      {
        id: r.id,
        label: r.cells.title,
        sublabel: `Nominated ${spellOutDates(r.cells.nominated)} by ${r.cells.president}`,
        segments: [
          { label: 'Yes', value: Number(vote[1]), valueLabel: vote[1], color: YES_COLOR },
          { label: 'No', value: Number(vote[2]), valueLabel: vote[2], color: NO_COLOR },
        ],
      },
    ];
  }).slice(0, MAX_SPLIT_ROWS);
  if (rows.length === 0) return null;
  const margin = rows[0].segments[0].value - rows[0].segments[1].value;
  if (margin <= 0) return null;
  return {
    kind: 'split',
    sourceTable: tbl.sourceTable,
    id: 'judge-confirmation-votes',
    title: 'Senate confirmation votes',
    finding: `Confirmed ${rows.length > 1 ? 'to the most recent seat ' : ''}by a margin of ${describeCount(margin, 'vote')}.`,
    rows,
  };
}

function buildRecordsByYearChart(
  dossier: LiveArchetypeDossier,
  config: { tableId: string; dateKey: string; title: string; singular: string; plural?: string }
): RecordChart | null {
  const tbl = findFilledTable(dossier, config.tableId);
  if (!tbl || !holdsEveryRow(tbl)) return null;
  const bars = toYearColumns(tbl.rows.map((r) => r.cells[config.dateKey] ?? ''));
  if (bars.length === 0) return null;
  return {
    kind: 'columns',
    sourceTable: tbl.sourceTable,
    id: `${config.tableId}-by-year`,
    title: config.title,
    finding: describePeak(bars, config.singular, config.plural),
    bars,
  };
}

/** Amounts by year. A year with a note under it isn't complete, so it is left out. */
function buildAmountsByYearChart(
  dossier: LiveArchetypeDossier,
  config: { tableId: string; yearKey: string; amountKey: string; title: string }
): RecordChart | null {
  const tbl = findFilledTable(dossier, config.tableId);
  if (!tbl || !holdsEveryRow(tbl)) return null;
  const bars = tbl.rows
    .filter((r) => !r.cellSubtext?.[config.yearKey])
    .map((r) => ({ id: r.id, label: r.cells[config.yearKey], value: Math.max(0, readCell(r, config.amountKey)), valueLabel: r.cells[config.amountKey] }))
    .sort((a, b) => a.label.localeCompare(b.label));
  if (bars.length < 3) return null;
  const most = bars.reduce((a, b) => (b.value > a.value ? b : a));
  if (most.value === 0) return null;
  return {
    kind: 'columns',
    sourceTable: tbl.sourceTable,
    id: `${config.tableId}-by-year`,
    title: config.title,
    finding: `The most in one year was ${most.valueLabel}, in ${most.label}. The latest full year, ${bars[bars.length - 1].label}, had ${bars[bars.length - 1].valueLabel}.`,
    bars,
  };
}

// ---------------------------------------------------------------- Agencies and rules

function buildCountChart(
  dossier: LiveArchetypeDossier,
  config: { tableId: string; key: string; title: string; noun: string; finding: (top: string, count: number, total: number) => string }
): RecordChart | null {
  const tbl = findFilledTable(dossier, config.tableId);
  if (!tbl || !holdsEveryRow(tbl)) return null;
  const counts = countBy(tbl.rows, (r) => r.cells[config.key] ?? '');
  if (counts.length < 2) return null;
  return {
    kind: 'bars',
    sourceTable: tbl.sourceTable,
    id: `${config.tableId}-by-${config.key}`,
    title: config.title,
    finding: config.finding(counts[0][0], counts[0][1], tbl.rows.length),
    bars: toRankedBars(counts, config.noun),
  };
}

function parseReviewDaysCell(raw: string | undefined): { days: number; isOpen: boolean } | null {
  const match = (raw ?? '').trim().match(/^(\d[\d,]*)(?:\s*\((open)\))?/i);
  if (!match) return null;
  const days = Number(match[1].replace(/,/g, ''));
  if (!Number.isFinite(days)) return null;
  return { days, isOpen: Boolean(match[2]) };
}

function buildReviewLengthChart(dossier: LiveArchetypeDossier): RecordChart | null {
  const tbl = findFilledTable(dossier, 'rule-oira-reviews');
  if (!tbl) return null;
  const bars = tbl.rows
    .flatMap((r) => {
      const parsed = parseReviewDaysCell(r.cells.days);
      if (!parsed) return [];
      const baseLabel = describeCount(parsed.days, 'day');
      return [
        {
          id: r.id,
          label: `${r.cells.stage}, received ${spellOutDates(r.cells.received)}`,
          value: parsed.days,
          valueLabel: parsed.isOpen ? `${baseLabel} (open)` : baseLabel,
        },
      ];
    })
    .slice(0, MAX_BARS);
  if (bars.length < 2) return null;
  const longest = bars.reduce((a, b) => (b.value > a.value ? b : a));
  return {
    kind: 'bars',
    sourceTable: tbl.sourceTable,
    id: 'rule-review-length',
    title: 'How long each White House review took',
    finding: `The longest took ${longest.valueLabel}. Newest review first.`,
    bars,
  };
}

// ---------------------------------------------------------------- Money and elections

function buildOutsideSpendingChart(dossier: LiveArchetypeDossier): RecordChart | null {
  const tbl = findFilledTable(dossier, 'pac-outside-spending');
  if (!tbl) return null;
  const followed = /the ([\d,]+) federal candidates/.exec(tbl.scopeNote ?? '')?.[1];
  const among = followed ? `the ${followed} candidates` : 'the candidates';
  const rows = tbl.rows.slice(0, MAX_SPLIT_ROWS).map((r): SplitRow => ({
    id: r.id,
    label: `${r.cells.cycle} election cycle`,
    sublabel: `${r.cells.total} on ${among} our source follows`,
    segments: [
      { label: 'Against', value: readCell(r, 'oppose'), valueLabel: r.cells.oppose, color: AGAINST_COLOR },
      { label: 'In support', value: readCell(r, 'support'), valueLabel: r.cells.support, color: FOR_COLOR },
    ].filter((x) => x.value > 0),
  })).filter((r) => r.segments.length > 0);
  if (rows.length === 0) return null;
  const totals = tbl.rows.reduce(
    (acc, r) => ({ support: acc.support + readCell(r, 'support'), oppose: acc.oppose + readCell(r, 'oppose') }),
    { support: 0, oppose: 0 }
  );
  return {
    kind: 'split',
    sourceTable: tbl.sourceTable,
    id: 'pac-support-oppose',
    title: 'Outside spending for and against candidates',
    finding:
      totals.oppose > totals.support
        ? 'Over all cycles shown, more went against candidates than in support of them.'
        : totals.oppose < totals.support
          ? 'Over all cycles shown, more went in support of candidates than against them.'
          : 'Spending for and against candidates was equal.',
    rows,
  };
}

function buildElectionChart(dossier: LiveArchetypeDossier): RecordChart | null {
  const tbl = findFilledTable(dossier, 'district-elections');
  if (!tbl) return null;
  // One seat only: a place can also hold Senate and President results, which are other contests
  const office = tbl.rows[0].cells.office;
  const cycles = [...new Set(tbl.rows.filter((r) => r.cells.office === office).map((r) => r.cells.cycle))];
  const rows = cycles.slice(0, MAX_SPLIT_ROWS).flatMap((cycle): SplitRow[] => {
    const race = tbl.rows.filter((r) => r.cells.office === office && r.cells.cycle === cycle);
    // Above 100%, the rows hold two contests, such as a special election in the same year
    if (sum(race.map((r) => readCell(r, 'pct'))) > 101) return [];
    const winner = race.find((r) => r.cells.result === 'Won');
    const winnerShare = winner ? readCell(winner, 'pct') : 0;
    if (!winner || winnerShare <= 0) return [];
    const runnerUp = race
      .filter((r) => r !== winner)
      .sort((a, b) => readCell(b, 'pct') - readCell(a, 'pct'))[0];
    const runnerShare = runnerUp ? readCell(runnerUp, 'pct') : 0;
    const rest = Math.max(0, 100 - winnerShare - runnerShare);
    return [
      {
        id: `${office}-${cycle}`,
        label: `${cycle}: ${winner.cells.candidate} won`,
        sublabel: winner.cells.party,
        segments: [
          { label: winner.cells.candidate, value: winnerShare, valueLabel: winner.cells.pct, color: YES_COLOR },
          ...(runnerUp && runnerShare > 0
            ? [{ label: runnerUp.cells.candidate, value: runnerShare, valueLabel: runnerUp.cells.pct, color: NO_COLOR }]
            : []),
          ...(rest >= 0.5
            ? [{ label: 'Others', value: rest, valueLabel: `${rest.toFixed(1)}%`, color: NEUTRAL_COLOR }]
            : []),
        ],
      },
    ];
  });
  if (rows.length === 0) return null;
  const margins = rows.map((r) => r.segments[0].value - (r.segments[1]?.value ?? 0));
  const closest = margins.indexOf(Math.min(...margins));
  return {
    kind: 'split',
    sourceTable: tbl.sourceTable,
    id: 'district-election-shares',
    title: 'How close the general elections were',
    finding:
      rows.length > 1
        ? `The closest was ${rows[closest].label.slice(0, 4)}, decided by ${margins[closest].toFixed(1)} percentage points. Earlier races may cover a different area.`
        : `Decided by ${margins[0].toFixed(1)} percentage points.`,
    rows,
  };
}

function buildLeaseChart(dossier: LiveArchetypeDossier): RecordChart | null {
  const tbl = findFilledTable(dossier, 'district-leases');
  if (!tbl || !holdsEveryRow(tbl)) return null;
  const bars = tbl.rows
    .map((r) => ({
      id: r.id,
      label: r.cells.building,
      value: readCell(r, 'size'),
      valueLabel: `${r.cells.size} sq ft`,
    }))
    .filter((b) => b.value > 0)
    .sort((a, b) => b.value - a.value)
    .slice(0, MAX_BARS);
  if (bars.length < 2) return null;
  return {
    kind: 'bars',
    sourceTable: tbl.sourceTable,
    id: 'district-lease-sizes',
    title: 'Largest buildings with federal leases',
    finding: 'Size of the whole building. The government may rent only part of it.',
    bars,
  };
}

function build527Chart(dossier: LiveArchetypeDossier): RecordChart | null {
  const tbl = findFilledTable(dossier, 'irs527-reports');
  if (!tbl || !holdsEveryRow(tbl) || tbl.rows.length < 2) return null;
  const spent = tbl.rows
    .map((r) => ({
      id: r.id,
      label: `${readableDay(r.cells.begin)} to ${readableDay(r.cells.end)}`,
      value: readCell(r, 'schedB'),
      valueLabel: r.cells.schedB,
    }))
    .slice(0, MAX_BARS);
  if (spent.every((b) => b.value === 0)) return null;
  const most = spent.reduce((a, b) => (b.value > a.value ? b : a));
  return {
    kind: 'bars',
    sourceTable: tbl.sourceTable,
    id: 'irs527-spending',
    title: 'Reported spending by period',
    finding: `${tbl.rows.length > spent.length ? `The ${spent.length} newest periods` : 'Every period'}, newest first. The most was ${most.valueLabel}.`,
    bars: spent,
  };
}

/** Charts for the top of a record page, most telling first, from data that the page already holds. */
export function buildRecordCharts(dossier: LiveArchetypeDossier): RecordChart[] {
  const candidates = [
    buildBillVotesChart(dossier),
    buildCosponsorChart(dossier),
    buildCourtVoteChart(dossier),
    buildConfirmationChart(dossier),
    buildRecordsByYearChart(dossier, {
      tableId: 'judge-reimbursements',
      dateKey: 'year',
      title: 'Reimbursed trips by year',
      singular: 'trip',
    }),
    buildElectionChart(dossier),
    buildLeaseChart(dossier),
    buildOutsideSpendingChart(dossier),
    build527Chart(dossier),
    buildRecordsByYearChart(dossier, {
      tableId: 'fara-registrations',
      dateKey: 'registered',
      title: 'New registrations by year',
      singular: 'registration',
    }),
    buildAmountsByYearChart(dossier, {
      tableId: 'country-aid',
      yearKey: 'year',
      amountKey: 'adjusted',
      title: 'U.S. aid paid out by year, adjusted for inflation',
    }),
    buildReviewLengthChart(dossier),
    buildCountChart(dossier, {
      tableId: 'agency-executive-orders',
      key: 'president',
      title: 'Executive orders naming this agency, by president',
      noun: 'presidents',
      finding: (top, count, total) =>
        `${top} signed ${formatCount(count)} of the ${formatCount(total)} orders on file.`,
    }),
    buildRecordsByYearChart(dossier, {
      tableId: 'agency-gao-recommendations',
      dateKey: 'date',
      title: 'GAO recommendations by year',
      singular: 'recommendation',
    }),
    buildSponsoredBillsChart(dossier),
  ];
  return candidates.filter((c): c is RecordChart => c !== null).slice(0, MAX_CHARTS);
}
