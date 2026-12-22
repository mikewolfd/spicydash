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
import {
  readWholeDossierTable,
  requireReadableSource,
  type RawDossierRow,
} from '../dossierHelpers.ts';

/** Issue areas as defined in the Supreme Court Database codebook. */
const SCDB_ISSUE_AREAS: Record<number, string | undefined> = {
  1: 'Criminal procedure',
  2: 'Civil rights',
  3: 'First Amendment',
  4: 'Due process',
  5: 'Privacy',
  6: 'Attorneys',
  7: 'Unions',
  8: 'Economic activity',
  9: 'Judicial power',
  10: 'Federalism',
  11: 'Interstate relations',
  12: 'Federal taxation',
  13: 'Miscellaneous',
  14: 'Private action',
};

/** Outcome direction as defined in the Supreme Court Database codebook. */
const SCDB_DIRECTIONS: Record<number, string | undefined> = {
  1: 'Conservative',
  2: 'Liberal',
  3: 'Could not be classified',
};

const NOT_REPORTED = 'Not reported';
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
      normalizeCaseName(s(c.case_name)).toLowerCase() === lower
  );
}

function formatVoteSplit(row: RawDossierRow): string {
  const majority = asOptionalNumber(row.maj_votes);
  const minority = asOptionalNumber(row.min_votes);
  return majority === null || minority === null ? NOT_REPORTED : `${majority}–${minority}`;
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
        case: normalizeCaseName(s(c.case_name)) || s(c.case_id),
        docket: s(c.docket) || '—',
        date: formatCleanDateToken(s(c.date_decision)) || '—',
        vote: formatVoteSplit(c),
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
  casesCoverage?: CoverageState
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
        name: normalizeCaseName(s(c.case_name)) || s(c.case_id),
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
  const caseName = normalizeCaseName(s(matched.case_name)) || s(matched.case_id);
  const term = s(matched.term);
  const chief = s(matched.chief);
  const decided = formatCleanDateToken(s(matched.date_decision));
  const voteSplit = formatVoteSplit(matched);
  const hasVote = voteSplit !== NOT_REPORTED;
  const precedent = describePrecedent(matched.precedent_alteration);
  const issueArea = SCDB_ISSUE_AREAS[asOptionalNumber(matched.issue_area) ?? 0];
  const direction = SCDB_DIRECTIONS[asOptionalNumber(matched.decision_direction) ?? 0];
  const sameTermCases = selectSameTermCases(caseRows, matched);

  const tables: DataTableSection[] = [
    {
      id: 'case-details',
      title: 'Supreme Court decision profile',
      subtitle: 'Structured Supreme Court Database (SCDB) metadata for this decision.',
      sourceTable: 'scdb_cases',
      ...(casesCoverage ? { coverage: casesCoverage } : {}),
      columns: [
        { key: 'field', label: 'Field' },
        { key: 'value', label: 'Recorded value' },
      ],
      rows: [
        { id: 'f-name', cells: { field: 'Case name', value: caseName } },
        { id: 'f-issue', cells: { field: 'Issue area', value: issueArea ?? NOT_REPORTED } },
        { id: 'f-direction', cells: { field: 'Outcome as coded by the database', value: direction ?? NOT_REPORTED } },
        { id: 'f-docket', cells: { field: 'Docket number', value: s(matched.docket) || '—' } },
        { id: 'f-cite', cells: { field: 'U.S. Reports citation', value: s(matched.us_cite) || s(matched.sct_cite) || '—' } },
        { id: 'f-term', cells: { field: 'Supreme Court term', value: term ? `OT ${term}` : '—' } },
        { id: 'f-chief', cells: { field: 'Chief Justice court', value: chief || '—' } },
        { id: 'f-arg', cells: { field: 'Oral argument date', value: formatCleanDateToken(s(matched.date_argument)) || '—' } },
        { id: 'f-dec', cells: { field: 'Decision date', value: decided || '—' } },
        { id: 'f-vote', cells: { field: 'Vote split', value: voteSplit } },
        { id: 'f-prec', cells: { field: 'Effect on earlier rulings', value: precedent.detail } },
      ],
    },
  ];

  if (sameTermCases.length > 0) {
    tables.push(buildSameTermTable(sameTermCases, term, casesCoverage));
  }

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
      hasVote ? `Vote ${voteSplit}` : '',
    ]
      .filter(Boolean)
      .join(' · '),
    catalogSources: ['spicygov'],
    servingTable: 'scdb_cases',
    rollupMode,
    supportsParentRollup: false,
    inConnectionGraph: false,
    notableTwoHopPaths: [],
    precomputedTrails: [],
    conflictCount: 0,
    plainSummary: [
      `${caseName} was decided by the U.S. Supreme Court${decided ? ` on ${decided}` : ''}${hasVote ? ` by a ${voteSplit} vote` : ''}${chief ? ` under Chief Justice ${chief}` : ''}.`,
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
      ...(term ? [{ label: 'Term', value: `OT ${term}`, system: 'plain' }] : []),
    ],
    stats: [
      {
        label: 'Vote split',
        value: voteSplit,
        plainNote: 'Majority vs. dissenting justices.',
        stafferNote: 'scdb_cases maj_votes / min_votes.',
      },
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
    ],
  };
}

export async function buildCourtCaseDossier(
  spec: ArchetypeSpec,
  key: string,
  rollupMode: RollupMode
): Promise<LiveArchetypeDossier | null> {
  const casesSlice = await readWholeDossierTable(
    'scdb_cases',
    [
      'case_id',
      'docket_id',
      'term',
      'chief',
      'docket',
      'case_name',
      'date_decision',
      'date_argument',
      'us_cite',
      'sct_cite',
      'issue_area',
      'decision_direction',
      'precedent_alteration',
      'maj_votes',
      'min_votes',
    ]
  );
  requireReadableSource(casesSlice, 'Supreme Court cases');
  return transformCourtCaseDossier(spec, key, rollupMode, casesSlice.rows, casesSlice.coverage);
}
