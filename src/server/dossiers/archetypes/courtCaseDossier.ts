import type { CoverageState } from '../../../types/coverage.ts';
import type { ArchetypeSpec } from '../../../data/archetypeRegistry.ts';
import type { RollupMode } from '../../../types/navigation.ts';
import type { DataTableSection } from '../../../types/visualizations.ts';
import type { LiveArchetypeDossier } from '../../../types/entities.ts';
import { asOptionalNumber, asString as s } from '../../../utils/civicPrimitives.ts';
import {
  normalizeCaseName,
} from '../../../utils/displayNormalization.ts';
import {
  formatCleanDateToken,
} from '../../../utils/civicLabelFormatters.ts';
import { buildCandidateMatchesDossier } from '../dossierContext.ts';
import { kindKey, type FiledTable, type LookupTable } from '../../core/lookupFiles.ts';
import { requireReadableSource, type RawDossierRow } from '../dossierHelpers.ts';
import { readFiledRows, readKeyedRows } from '../keyedReads.ts';
import { SCDB_ISSUE_AREAS } from '../../justiceNames.ts';
import { buildJusticeVotesTable, findOpinionOfCourtAuthor, JUSTICE_VOTE_COLUMNS } from './justiceVotes.ts';
import { NOT_REPORTED, fmtCourtVote, unnamedRecord } from '../../reportedText.ts';

export const JUSTICE_VOTES: LookupTable = {
  table: 'scdb_justice_votes',
  keyColumn: 'case_id',
  columns: JUSTICE_VOTE_COLUMNS,
};

/** Filed by everything that can name a case, and by term for the list of other cases. */
export const SUPREME_COURT_CASES: FiledTable = {
  table: 'scdb_cases',
  keyColumn: 'case',
  columns: [
    'case_id', 'docket_id', 'term', 'chief', 'docket', 'case_name', 'date_decision', 'date_argument',
    'us_cite', 'sct_cite', 'issue_area', 'decision_direction', 'case_disposition', 'precedent_alteration',
    'maj_votes', 'min_votes',
  ],
  keysOf: (row) => [
    s(row.case_id), s(row.docket_id), s(row.docket), s(row.case_name), normalizeCaseName(s(row.case_name), 'people'),
    kindKey('term', s(row.term)),
  ],
  rowsPerFile: 80,
};

/** Outcome direction as defined in the Supreme Court Database codebook. */
const SCDB_DIRECTIONS: Record<number, string | undefined> = {
  1: 'Conservative',
  2: 'Liberal',
  3: 'Could not be classified',
};

/** What the Court did with the ruling it reviewed, as coded in the Supreme Court Database codebook. */
const SCDB_OUTCOMES: Record<number, { short: string; meaning: string } | undefined> = {
  1: { short: 'Request granted', meaning: 'The Court granted a stay, petition or motion.' },
  2: { short: 'Affirmed', meaning: 'The Court left the lower ruling in place, so the side that appealed lost.' },
  3: { short: 'Reversed', meaning: 'The Court overturned the lower ruling, so the side that appealed won.' },
  4: {
    short: 'Reversed and sent back',
    meaning: 'The Court overturned the lower ruling and returned the case, so the side that appealed won here.',
  },
  5: {
    short: 'Vacated and sent back',
    meaning: 'The Court vacated (set aside) and sent back the lower ruling to be decided again.',
  },
  6: { short: 'Partly reversed', meaning: 'The Court upheld part of the lower ruling and overturned the rest.' },
  7: {
    short: 'Partly reversed and sent back',
    meaning: 'The Court upheld part of the lower ruling, overturned the rest and returned the case.',
  },
  8: { short: 'Vacated (set aside)', meaning: 'The Court vacated (set aside) the lower ruling.' },
  9: { short: 'Petition denied or appeal dismissed', meaning: 'The lower ruling stays in place.' },
  10: { short: 'Question certified', meaning: 'The case passed a legal question to or from a lower court.' },
};

const MAX_SAME_TERM_CASES = 20;

/**
 * Finds the cases a key points to: one row for a case ID, otherwise every case that
 * carries the exact docket number or name. Docket numbers restarted each term.
 */
export function findCourtCaseMatches(caseRows: RawDossierRow[], key: string): RawDossierRow[] {
  const lower = key.trim().toLowerCase();
  if (!lower) return [];
  const byId = caseRows.find(
    (c) => s(c.case_id).toLowerCase() === lower || s(c.docket_id).toLowerCase() === lower
  );
  if (byId) return [byId];
  const byDocket = caseRows.filter((c) => s(c.docket).toLowerCase() === lower);
  if (byDocket.length > 0) return byDocket;
  return caseRows.filter(
    (c) =>
      s(c.case_name).toLowerCase() === lower ||
      normalizeCaseName(s(c.case_name), 'people').toLowerCase() === lower
  );
}

/** The source flag only says whether a change was recorded, never that precedent was upheld. */
function describePrecedent(flag: unknown): { altered: boolean; short: string; detail: string } {
  const value = asOptionalNumber(flag);
  if (value === 1) {
    return {
      altered: true,
      short: 'Altered',
      detail: 'Formally altered an earlier Supreme Court ruling',
    };
  }
  return value === 0
    ? { altered: false, short: 'No change recorded', detail: 'No change to precedent recorded' }
    : { altered: false, short: NOT_REPORTED, detail: NOT_REPORTED };
}

/** Other decisions of the same term, closest decision date first. */
function selectSameTermCases(caseRows: RawDossierRow[], matched: RawDossierRow): RawDossierRow[] {
  const term = s(matched.term);
  if (!term) return [];
  const decidedAt = (row: RawDossierRow): number => {
    const time = Date.parse(s(row.date_decision));
    return Number.isNaN(time) ? Number.POSITIVE_INFINITY : time;
  };
  const anchor = decidedAt(matched);
  const distance = (row: RawDossierRow): number => {
    const at = decidedAt(row);
    return Number.isFinite(at) && Number.isFinite(anchor)
      ? Math.abs(at - anchor)
      : Number.MAX_SAFE_INTEGER;
  };
  return caseRows
    .filter((c) => s(c.term) === term && s(c.case_id) !== s(matched.case_id))
    .sort((a, b) => distance(a) - distance(b) || s(a.case_id).localeCompare(s(b.case_id)));
}

function buildSameTermTable(
  sameTermCases: RawDossierRow[],
  term: string,
  coverage?: CoverageState
): DataTableSection {
  const shown = sameTermCases.slice(0, MAX_SAME_TERM_CASES);
  return {
    id: 'same-term-cases',
    title: `Other decisions from the ${term} Supreme Court term`,
    subtitle: 'Separate cases the Court decided in the same term, nearest decision date first.',
    sourceTable: 'scdb_cases',
    totalMatches: sameTermCases.length,
    scopeNote:
      sameTermCases.length > shown.length
        ? `Showing ${shown.length} of ${sameTermCases.length.toLocaleString('en-US')} other decisions that term.`
        : undefined,
    ...(coverage ? { coverage } : {}),
    columns: [
      { key: 'case', label: 'Case' },
      { key: 'docket', label: 'Docket', mono: true },
      { key: 'date', label: 'Decided', mono: true },
      { key: 'vote', label: 'Vote', align: 'right', mono: true },
    ],
    rows: shown.map((c, idx) => ({
      id: `ot-${idx}`,
      cells: {
        case: normalizeCaseName(s(c.case_name), 'people') || unnamedRecord('case', s(c.case_id)),
        docket: s(c.docket) || '—',
        date: formatCleanDateToken(s(c.date_decision)) || '—',
        vote: fmtCourtVote(c),
      },
      cellDestinations: {
        case: { kind: 'archetype', archetype: 'court-case', key: s(c.case_id) },
      },
    })),
  };
}

export function transformCourtCaseDossier(
  spec: ArchetypeSpec,
  key: string,
  rollupMode: RollupMode,
  caseRows: RawDossierRow[],
  casesCoverage?: CoverageState,
  justiceVotes?: { rows: RawDossierRow[]; coverage: CoverageState }
): LiveArchetypeDossier | null {
  const matches = findCourtCaseMatches(caseRows, key);
  if (matches.length === 0) return null;
  if (matches.length > 1) {
    return buildCandidateMatchesDossier(
      spec,
      key.trim(),
      rollupMode,
      matches.map((c) => ({
        key: s(c.case_id),
        name: normalizeCaseName(s(c.case_name), 'people') || unnamedRecord('case', s(c.case_id)),
        detail: [
          formatCleanDateToken(s(c.date_decision)),
          s(c.us_cite) || s(c.sct_cite),
          s(c.docket) ? `Docket ${s(c.docket)}` : '',
        ]
          .filter(Boolean)
          .join(' · '),
      })),
      'Decided and cited as'
    );
  }

  const matched = matches[0];
  const caseName = normalizeCaseName(s(matched.case_name), 'people') || unnamedRecord('case', s(matched.case_id));
  const term = s(matched.term);
  const chief = s(matched.chief);
  const decided = formatCleanDateToken(s(matched.date_decision));
  const argued = formatCleanDateToken(s(matched.date_argument));
  const voteSplit = fmtCourtVote(matched);
  const hasVote = voteSplit !== NOT_REPORTED;
  const precedent = describePrecedent(matched.precedent_alteration);
  const issueArea = SCDB_ISSUE_AREAS[asOptionalNumber(matched.issue_area) ?? 0];
  const direction = SCDB_DIRECTIONS[asOptionalNumber(matched.decision_direction) ?? 0];
  const outcome = SCDB_OUTCOMES[asOptionalNumber(matched.case_disposition) ?? 0];
  const sameTermCases = selectSameTermCases(caseRows, matched);

  const tables: DataTableSection[] = [
    ...(justiceVotes ? buildJusticeVotesTable(justiceVotes.rows, justiceVotes.coverage) : []),
  ];

  if (sameTermCases.length > 0) {
    tables.push(buildSameTermTable(sameTermCases, term, casesCoverage));
  }

  const opinionAuthor = justiceVotes ? findOpinionOfCourtAuthor(justiceVotes.rows) : '';
  const clSearchUrl = `https://www.courtlistener.com/?q=${encodeURIComponent(s(matched.us_cite) || caseName)}`;

  return {
    key: s(matched.case_id),
    archetype: 'court-case',
    archetypeLabel: spec.label,
    engineGroup: spec.engineGroup,
    title: caseName,
    subtitle: [
      term ? `Supreme Court Term ${term}` : 'U.S. Supreme Court',
      s(matched.us_cite) || s(matched.sct_cite),
      hasVote ? `Vote ${voteSplit.replace(/([-\u2013])/g, '\u2060$1\u2060')}` : '',
    ]
      .filter(Boolean)
      .join(' · '),
    catalogSources: ['spicygov'],
    servingTable: 'scdb_cases',
    rollupMode,
    supportsParentRollup: false,
    inConnectionGraph: false,
    precomputedTrails: [],
    conflictCount: 0,
    plainSummary: [
      `${caseName} was decided by the U.S. Supreme Court${decided ? ` on ${decided}` : ''}${hasVote ? ` by ${/^8/.test(voteSplit) ? 'an' : 'a'} ${voteSplit} vote` : ''}${chief ? ` under Chief Justice ${chief}` : ''}.`,
      outcome?.meaning ?? '',
      issueArea ? `Issue area: ${issueArea}.` : '',
      precedent.altered ? 'It formally altered an earlier Supreme Court ruling.' : '',
    ]
      .filter(Boolean)
      .join(' '),
    whyItMatters: '',
    externalLinks: [{ label: 'Find the opinion on CourtListener', url: clSearchUrl }],
    identifiersHeading: 'Case citation',
    identifiers: [
      { label: 'SCDB case ID', value: s(matched.case_id), system: 'plain' },
      ...(s(matched.docket) ? [{ label: 'Docket', value: s(matched.docket), system: 'plain' }] : []),
      ...(s(matched.us_cite) ? [{ label: 'U.S. citation', value: s(matched.us_cite), system: 'plain' }] : []),
      ...(s(matched.sct_cite) ? [{ label: 'S. Ct. citation', value: s(matched.sct_cite), system: 'plain' }] : []),
      ...(term ? [{ label: 'Term', value: `October Term ${term}`, system: 'plain' }] : []),
      ...(argued ? [{ label: 'Argued', value: argued, system: 'plain' }] : []),
      ...(decided ? [{ label: 'Decided', value: decided, system: 'plain' }] : []),
      ...(chief ? [{ label: 'Chief Justice', value: chief, system: 'plain' }] : []),
      ...(opinionAuthor
        ? [
            {
              label: 'Opinion of the Court',
              value:
                chief && opinionAuthor.toLowerCase() === chief.toLowerCase()
                  ? `Chief Justice ${opinionAuthor}`
                  : `Justice ${opinionAuthor}`,
              system: 'plain',
            },
          ]
        : []),
    ],
    stats: [
      {
        label: 'Vote split',
        value: voteSplit,
        targetSectionId: tables.some((t) => t.id === 'justice-votes') ? 'justice-votes' : undefined,
        plainNote: 'Justices in the majority, then those who dissented.',
        stafferNote: 'scdb_cases maj_votes / min_votes.',
      },
      ...(outcome
        ? [
            {
              label: 'Outcome',
              value: outcome.short,
              plainNote: outcome.meaning,
              stafferNote: 'scdb_cases.case_disposition.',
            },
          ]
        : []),
      ...(direction
        ? [
            {
              label: 'Direction of the ruling',
              value: direction,
              plainNote: 'A label from the Supreme Court Database, based on who won and the type of case.',
              stafferNote: 'scdb_cases.decision_direction.',
            },
          ]
        : []),
      {
        label: 'Effect on earlier rulings',
        value: precedent.short,
        plainNote: precedent.detail,
        stafferNote: 'scdb_cases.precedent_alteration (blank or 0 means no change recorded).',
      },
      ...(issueArea
        ? [
            {
              label: 'Issue area',
              value: issueArea,
              plainNote: 'Subject of the case, as classified by the Supreme Court Database.',
              stafferNote: 'scdb_cases.issue_area.',
            },
          ]
        : []),
    ],
    relationships: [],
    tables,
    ddkTables: [
      {
        tableName: 'scdb_cases',
        plainRole: 'Supreme Court Database case outcomes, votes, and citations',
        filterHint: `case_id = '${s(matched.case_id)}'`,
      },
      {
        tableName: 'scdb_justice_votes',
        plainRole: 'How each justice voted',
        filterHint: `case_id = '${s(matched.case_id)}'`,
      },
    ],
  };
}

export async function buildCourtCaseDossier(
  spec: ArchetypeSpec,
  key: string,
  rollupMode: RollupMode
): Promise<LiveArchetypeDossier | null> {
  const found = await readFiledRows(SUPREME_COURT_CASES, [key]);
  requireReadableSource(found, 'Supreme Court cases');
  const [matched, ...others] = findCourtCaseMatches(found.rows, key);
  if (!matched || others.length > 0) {
    return transformCourtCaseDossier(spec, key, rollupMode, found.rows, found.coverage);
  }
  const [sameTerm, justiceVotes] = await Promise.all([
    readFiledRows(SUPREME_COURT_CASES, [`term:${s(matched.term)}`]),
    readKeyedRows(JUSTICE_VOTES, [s(matched.case_id)]),
  ]);
  const cases = sameTerm.rows.some((c) => s(c.case_id) === s(matched.case_id)) ? sameTerm : found;
  return transformCourtCaseDossier(spec, s(matched.case_id), rollupMode, cases.rows, cases.coverage, justiceVotes);
}
