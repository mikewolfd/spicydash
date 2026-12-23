import type { DataTableColumn, DataTableSection } from '../../../types/visualizations.ts';
import {
  asNumber as n,
  asOptionalNumber as optNum,
  asString as s,
  truncateText as clip,
} from '../../../utils/civicPrimitives.ts';
import { normalizeDisplayName } from '../../../utils/displayNormalization.ts';
import type { RawDossierRow } from '../dossierHelpers.ts';

const RESULTS_SHOWN = 100;

type ElectionStage = 'general' | 'general_runoff' | 'primary' | 'primary_runoff';

export interface PlaceElectionResult {
  cycle: string;
  stage: ElectionStage;
  office: 'president' | 'senate' | 'house' | 'other';
  /** House district number, 0 for a single statewide seat, null for other offices. */
  district: number | null;
  isSpecial: boolean;
  candidate: string;
  parties: string[];
  votes: number | null;
  /** Text the source prints in place of a number, such as "Unopposed". */
  votesText: string;
  /** Share of the vote from 0 to 1. */
  share: number | null;
  /** Null when the source marks no winner for this contest, so nobody is said to have lost. */
  outcome: 'won' | 'nominated' | 'advanced' | 'lost' | 'see-note' | null;
  note: string;
}

const STAGE_LABELS: Record<ElectionStage, string> = {
  general: 'General',
  general_runoff: 'General runoff',
  primary: 'Primary',
  primary_runoff: 'Primary runoff',
};

const PARTY_LABELS: Record<string, string> = {
  D: 'Democratic', DEM: 'Democratic',
  R: 'Republican', REP: 'Republican',
  LIB: 'Libertarian',
  GRE: 'Green',
  IND: 'Independent',
  WF: 'Working Families',
  CRV: 'Conservative',
  W: 'Write-in',
};

/** Lines on the results sheet that are not a person. */
const NOT_A_CANDIDATE_RE =
  /^(?:total|scatter(?:ed|ing)|all others?|other|uncommitted|no preference|write-?ins?\b|none of (?:these|the above)|blank|over ?votes|under ?votes|void)/i;

function parseStage(raw: string): ElectionStage {
  const stage = raw.trim().toLowerCase();
  return stage === 'general_runoff' || stage === 'primary' || stage === 'primary_runoff'
    ? stage
    : 'general';
}

function parseOffice(raw: string): PlaceElectionResult['office'] {
  const office = raw.trim().toLowerCase();
  if (office === 'house' || office === 'h') return 'house';
  if (office === 'senate' || office === 's') return 'senate';
  if (office === 'president' || office === 'p') return 'president';
  return 'other';
}

function isPopularVoteRow(row: RawDossierRow): boolean {
  const kind = s(row.row_kind).toLowerCase();
  if (kind && kind !== 'candidate') return false;
  const basis = s(row.vote_basis).toLowerCase();
  const round = s(row.round).toLowerCase();
  // Ranked-choice rounds and electoral votes measure something other than ballots cast.
  if (basis === 'ranked_choice_round' || basis === 'electoral_vote' || round === 'electoral_vote') return false;
  const name = s(row.candidate_name);
  return Boolean(name) && !NOT_A_CANDIDATE_RE.test(name);
}

/** The sheet has a cell for every candidate at every stage; an empty one means "did not run". */
function readVotes(row: RawDossierRow): { votes: number | null; text: string } | null {
  if (s(row.votes_status).toLowerCase() === 'missing') return null;
  const votes = optNum(row.votes);
  if (votes !== null) return { votes, text: '' };
  const raw = s(row.votes_raw);
  if (/unopposed/i.test(raw)) return { votes: null, text: 'Unopposed' };
  return /^\d/.test(raw) ? { votes: null, text: raw } : null;
}

function isCombinedRow(row: RawDossierRow): boolean {
  return s(row.vote_basis).toLowerCase() === 'combined_party_witness';
}

function contestKey(row: RawDossierRow): string {
  return [row.source_cycle, row.office, row.state, row.district, row.seat_term].map((v) => s(v)).join('|');
}

function candidateKey(row: RawDossierRow): string {
  const id = s(row.candidate_id);
  return id && id.toLowerCase() !== 'n/a' ? id : s(row.candidate_name).toLowerCase();
}

function isGeneralStage(stage: ElectionStage): boolean {
  return stage === 'general' || stage === 'general_runoff';
}

function winnerMark(row: RawDossierRow, stage: ElectionStage): string {
  return s(isGeneralStage(stage) ? row.general_winner_raw : row.primary_winner_raw).toUpperCase();
}

/** One race with one winner list: a general election, or one party's primary. */
function raceKey(row: RawDossierRow, stage: ElectionStage): string {
  return isGeneralStage(stage)
    ? `${contestKey(row)}|general`
    : `${contestKey(row)}|primary|${cleanParty(row.party)}`;
}

function cleanParty(raw: unknown): string {
  return s(raw).replace(/[*#†\s]+$/, '').toUpperCase();
}

function resolveOutcome(
  row: RawDossierRow,
  stage: ElectionStage,
  inRunoff: boolean,
  racesWithWinner: Set<string>
): Pick<PlaceElectionResult, 'outcome' | 'note'> {
  if (inRunoff && (stage === 'general' || stage === 'primary')) return { outcome: 'advanced', note: '' };
  const mark = winnerMark(row, stage);
  if (mark.startsWith('W')) return { outcome: isGeneralStage(stage) ? 'won' : 'nominated', note: '' };
  // The sheet marks unusual cases with a symbol and explains them in a footnote.
  if (mark) return { outcome: 'see-note', note: s(row.footnotes).replace(/^[*#\s]+/, '') };
  return { outcome: racesWithWinner.has(raceKey(row, stage)) ? 'lost' : null, note: '' };
}

/** "Gottheimer, Josh" -> "Josh Gottheimer"; "Casey, Robert P., Jr." -> "Robert P. Casey Jr.". */
function readableCandidateName(raw: string): string {
  const [last, first, ...rest] = raw.replace(/[\s*#†]+$/, '').split(/\s*,\s*/).filter(Boolean);
  return normalizeDisplayName([first, last, ...rest].filter(Boolean).join(' '));
}

/**
 * Turns result-sheet rows into one line per candidate per stage. Where a candidate ran on
 * several party lines and the source gives a combined count, that count is used once.
 */
export function readElectionResults(rows: RawDossierRow[]): PlaceElectionResult[] {
  const counted = rows.flatMap((row) => {
    const votes = isPopularVoteRow(row) ? readVotes(row) : null;
    return votes ? [{ row, ...votes }] : [];
  });
  const runoffEntrants = new Set(
    counted
      .filter(({ row }) => parseStage(s(row.stage)).endsWith('_runoff'))
      .map(({ row }) => `${contestKey(row)}|${parseStage(s(row.stage))}|${candidateKey(row)}`)
  );
  const groups = new Map<string, typeof counted>();
  for (const entry of counted) {
    const key = `${contestKey(entry.row)}|${parseStage(s(entry.row.stage))}|${candidateKey(entry.row)}`;
    groups.set(key, [...(groups.get(key) ?? []), entry]);
  }

  const racesWithWinner = new Set(
    counted
      .map(({ row }) => ({ row, stage: parseStage(s(row.stage)) }))
      .filter(({ row, stage }) => winnerMark(row, stage).startsWith('W'))
      .map(({ row, stage }) => raceKey(row, stage))
  );

  const results: PlaceElectionResult[] = [];
  for (const group of groups.values()) {
    const combined = group.find((g) => isCombinedRow(g.row));
    const lines = group.filter((g) => !isCombinedRow(g.row));
    const partiesOf = (entries: typeof group) =>
      Array.from(new Set(entries.map((g) => cleanParty(g.row.party)).filter((p) => p && !p.startsWith('COMBINED'))));
    const shown = combined
      ? [{ ...combined, parties: partiesOf(lines.length > 0 ? lines : group) }]
      : lines.map((g) => ({ ...g, parties: partiesOf([g]) }));
    for (const { row, votes, text, parties } of shown) {
      const stage = parseStage(s(row.stage));
      const office = parseOffice(s(row.office));
      const inRunoff = runoffEntrants.has(`${contestKey(row)}|${stage}_runoff|${candidateKey(row)}`);
      results.push({
        cycle: s(row.source_cycle),
        stage,
        office,
        district: office === 'house' ? optNum(row.district) : null,
        isSpecial: s(row.seat_term).toLowerCase() === 'unexpired',
        candidate: readableCandidateName(s(row.candidate_name)),
        parties,
        votes,
        votesText: text,
        share: optNum(row.percentage_raw),
        ...resolveOutcome(row, stage, inRunoff, racesWithWinner),
      });
    }
  }
  return results.sort(compareResults);
}

const OFFICE_ORDER = { president: 0, senate: 1, house: 2, other: 3 };
const STAGE_ORDER = { general_runoff: 0, general: 1, primary_runoff: 2, primary: 3 };

function compareResults(a: PlaceElectionResult, b: PlaceElectionResult): number {
  return (
    n(b.cycle) - n(a.cycle) ||
    OFFICE_ORDER[a.office] - OFFICE_ORDER[b.office] ||
    (a.district ?? 0) - (b.district ?? 0) ||
    Number(a.isSpecial) - Number(b.isSpecial) ||
    STAGE_ORDER[a.stage] - STAGE_ORDER[b.stage] ||
    (b.votes ?? 0) - (a.votes ?? 0)
  );
}

function describeOffice(r: PlaceElectionResult): string {
  const base =
    r.office === 'president'
      ? 'President'
      : r.office === 'senate'
        ? 'U.S. Senate'
        : r.office === 'house'
          ? r.district === null
            ? 'U.S. House, district not reported'
            : r.district > 0
              ? `U.S. House, District ${r.district}`
              : 'U.S. House, at large'
          : 'Federal office';
  return r.isSpecial ? `${base} (special election)` : base;
}

function describeOutcome(r: PlaceElectionResult): string {
  switch (r.outcome) {
    case 'won':
      return r.office === 'president' ? 'Won the state' : 'Won';
    case 'nominated':
      return 'Advanced';
    case 'advanced':
      return 'Went to a runoff';
    case 'see-note':
      return 'See note';
    case 'lost':
      return 'Did not win';
    case null:
      return 'Winner not marked';
  }
}

function formatParties(parties: string[]): string {
  return parties.map((p) => PARTY_LABELS[p] ?? p).join(', ') || 'Not reported';
}

export function formatVoteShare(share: number | null): string {
  if (share === null) return 'Not reported';
  const pct = share * 100;
  return pct > 0 && pct < 0.1 ? 'Under 0.1%' : `${pct.toFixed(1)}%`;
}

const RESULT_COLUMNS: DataTableColumn[] = [
  { key: 'cycle', label: 'Year', mono: true },
  { key: 'office', label: 'Office' },
  { key: 'candidate', label: 'Candidate' },
  { key: 'party', label: 'Party' },
  { key: 'result', label: 'Result' },
  { key: 'votes', label: 'Votes', align: 'right', mono: true },
  { key: 'pct', label: 'Share', align: 'right', mono: true },
  { key: 'stage', label: 'Stage' },
];

export function buildElectionTable(
  results: PlaceElectionResult[],
  options: { id: string; title: string; subtitle: string; coverageNote: string }
): DataTableSection {
  const shownNote =
    results.length > RESULTS_SHOWN
      ? `Showing the first ${RESULTS_SHOWN} of ${results.length.toLocaleString('en-US')} results, newest first.`
      : '';
  return {
    id: options.id,
    title: options.title,
    subtitle: options.subtitle,
    sourceTable: 'fec_election_results',
    totalMatches: results.length,
    scopeNote: [shownNote, options.coverageNote].filter(Boolean).join(' ') || undefined,
    columns: RESULT_COLUMNS,
    rows: results.slice(0, RESULTS_SHOWN).map((r, idx) => ({
      id: `${options.id}-${idx}`,
      cells: {
        cycle: r.cycle || 'Not reported',
        office: describeOffice(r),
        candidate: r.candidate,
        party: formatParties(r.parties),
        result: describeOutcome(r),
        votes: r.votes !== null ? r.votes.toLocaleString('en-US') : r.votesText,
        pct: r.votes === null ? 'Not reported' : formatVoteShare(r.share),
        stage: STAGE_LABELS[r.stage],
      },
      ...(r.note ? { cellSubtext: { result: clip(r.note, 220) } } : {}),
    })),
  };
}

type ElectionOffice = PlaceElectionResult['office'];

export type ElectionYears = Partial<Record<ElectionOffice, { min: number; max: number }>>;

/** The years that the source holds for each office, read from the source itself. */
export function findElectionYears(allRows: RawDossierRow[]): ElectionYears {
  const years: ElectionYears = {};
  for (const row of allRows) {
    const year = optNum(row.source_cycle);
    if (year === null || !readVotes(row)) continue;
    const office = parseOffice(s(row.office));
    const seen = years[office];
    years[office] = { min: Math.min(seen?.min ?? year, year), max: Math.max(seen?.max ?? year, year) };
  }
  return years;
}

export function describeElectionYears(years: ElectionYears, offices: ElectionOffice[]): string {
  const labels: Record<ElectionOffice, string> = {
    president: 'President', senate: 'Senate', house: 'House', other: 'Other offices',
  };
  return offices
    .flatMap((office) => {
      const span = years[office];
      return span ? [`${labels[office]} ${span.min === span.max ? span.min : `${span.min}–${span.max}`}`] : [];
    })
    .join(', ');
}
