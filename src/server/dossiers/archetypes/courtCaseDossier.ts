import type { CoverageState } from '../../../types/coverage.ts';
import type { ArchetypeSpec } from '../../../data/archetypeRegistry.ts';
import type { RollupMode } from '../../../types/navigation.ts';
import type { DataTableSection } from '../../../types/visualizations.ts';
import type { LiveArchetypeDossier } from '../../../types/entities.ts';
import { asString as s } from '../../../utils/civicPrimitives.ts';
import {
  normalizeCaseName,
} from '../../../utils/displayNormalization.ts';
import {
  formatCleanDateToken,
} from '../../../utils/civicLabelFormatters.ts';
import {
  readCachedDossierSlice,
  type RawDossierRow,
} from '../dossierHelpers.ts';

export function transformCourtCaseDossier(
  spec: ArchetypeSpec,
  key: string,
  rollupMode: RollupMode,
  caseRows: RawDossierRow[],
  casesCoverage?: CoverageState
): LiveArchetypeDossier | null {
  if (!caseRows.length) return null;

  const trimmed = key.trim();
  const lower = trimmed.toLowerCase();

  const matched =
    caseRows.find((c) => s(c.case_id).toLowerCase() === lower || s(c.docket_id).toLowerCase() === lower) ??
    caseRows.find((c) => s(c.docket).toLowerCase() === lower) ??
    caseRows.find((c) => s(c.case_name).toLowerCase() === lower) ??
    caseRows.find((c) => lower.length >= 5 && s(c.case_name).toLowerCase().includes(lower));

  if (!matched) return null;

  const caseName = normalizeCaseName(s(matched.case_name) || s(matched.case_id));
  const term = s(matched.term);
  const voteSplit = `${s(matched.maj_votes) || '?'}–${s(matched.min_votes) || '?'}`;
  const altered =
    s(matched.precedent_alteration) === '1' ||
    s(matched.precedent_alteration).toLowerCase() === 'true';

  const sameTermCases = caseRows
    .filter((c) => s(c.term) === term && s(c.case_id) !== s(matched.case_id))
    .slice(0, 20);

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
        { id: 'f-docket', cells: { field: 'Docket number', value: s(matched.docket) || '—' } },
        { id: 'f-cite', cells: { field: 'U.S. Reports citation', value: s(matched.us_cite) || s(matched.sct_cite) || '—' } },
        { id: 'f-term', cells: { field: 'Supreme Court term', value: term ? `OT ${term}` : '—' } },
        { id: 'f-chief', cells: { field: 'Chief Justice court', value: s(matched.chief) || '—' } },
        { id: 'f-arg', cells: { field: 'Oral argument date', value: formatCleanDateToken(s(matched.date_argument)) || '—' } },
        { id: 'f-dec', cells: { field: 'Decision date', value: formatCleanDateToken(s(matched.date_decision)) || '—' } },
        { id: 'f-vote', cells: { field: 'Vote split', value: voteSplit } },
        { id: 'f-prec', cells: { field: 'Precedent alteration', value: altered ? 'Yes — altered prior precedent' : 'No' } },
      ],
    },
  ];

  if (sameTermCases.length > 0) {
    tables.push({
      id: 'same-term-cases',
      title: `Other decisions from the ${term} Supreme Court term`,
      subtitle: 'Companion rulings decided during the same October Term.',
      sourceTable: 'scdb_cases',
      ...(casesCoverage ? { coverage: casesCoverage } : {}),
      columns: [
        { key: 'case', label: 'Case' },
        { key: 'docket', label: 'Docket', mono: true },
        { key: 'date', label: 'Decided', mono: true },
        { key: 'vote', label: 'Vote', align: 'right', mono: true },
      ],
      rows: sameTermCases.map((c, idx) => ({
        id: `ot-${idx}`,
        cells: {
          case: normalizeCaseName(s(c.case_name)),
          docket: s(c.docket) || '—',
          date: formatCleanDateToken(s(c.date_decision)) || '—',
          vote: `${s(c.maj_votes) || '?'}–${s(c.min_votes) || '?'}`,
        },
        cellDestinations: {
          case: { kind: 'archetype', archetype: 'court-case', key: s(c.case_id) },
        },
      })),
    });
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
      `Vote ${voteSplit}`,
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
    plainSummary: `${caseName} was decided by the U.S. Supreme Court${s(matched.date_decision) ? ` on ${formatCleanDateToken(s(matched.date_decision))}` : ''} by a ${voteSplit} vote during the ${s(matched.chief) || ''} Court${altered ? ', formally altering prior Supreme Court precedent' : ''}.`,
    whyItMatters:
      'Supreme Court rulings set binding nationwide precedent governing federal statutes, agencies, and constitutional law.',
    externalLinks: [{ label: 'Read opinion on CourtListener', url: clSearchUrl }],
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
        label: 'Precedent status',
        value: altered ? 'Altered' : 'Maintained',
        plainNote: altered ? 'Formally overruled or altered prior precedent.' : 'Did not formally alter prior precedent.',
        stafferNote: 'scdb_cases.precedent_alteration.',
      },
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
  const { rows: cases, coverage: casesCoverage } = await readCachedDossierSlice(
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
      'petitioner',
      'respondent',
      'issue_area',
      'decision_direction',
      'precedent_alteration',
      'maj_opin_writer',
      'maj_votes',
      'min_votes',
    ],
    30000
  );
  return transformCourtCaseDossier(spec, key, rollupMode, cases, casesCoverage);
}
