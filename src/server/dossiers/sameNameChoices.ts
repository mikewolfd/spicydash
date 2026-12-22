import type { ArchetypeSpec } from '../../data/archetypeRegistry.ts';
import type { LiveArchetypeDossier } from '../../types/entities.ts';
import type { EntityArchetypeId, RollupMode } from '../../types/navigation.ts';

const MAX_CHOICES_SHOWN = 100;

export interface SameNameChoice {
  /** Exact official identifier that opens the record. */
  key: string;
  name: string;
  /** What tells this record apart from the others (place, dates, party, ...). */
  detail: string;
}

interface SameNameChoicesInput {
  spec: ArchetypeSpec;
  rollupMode: RollupMode;
  /** The name as the reader typed it. */
  requestedName: string;
  /** What the records are, for example "member of Congress" / "members of Congress". */
  noun: { singular: string; plural: string };
  choices: SameNameChoice[];
  /** True when every choice has exactly the requested name; false for partial matches. */
  exactName: boolean;
  /** Replaces the standard sentence when the key was not a name. */
  summary?: string;
  /** Record type the links open, when it differs from the page's own type. */
  linkArchetype?: EntityArchetypeId;
  sourceTable: string;
  sourceRole: string;
}

/** Compares names without case, accents or punctuation. */
export function foldName(raw: string): string {
  return raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/['’]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

/** True when every word of the query is a whole word of the candidate name. */
export function containsAllNameWords(candidate: string, query: string): boolean {
  const queryWords = foldName(query).split(' ').filter(Boolean);
  if (queryWords.join('').length < 3) return false;
  const words = new Set(foldName(candidate).split(' '));
  return queryWords.every((w) => words.has(w));
}

/**
 * A name is not an identity. When a name does not point at exactly one record,
 * this page lists the records so the reader picks one; it never picks for them.
 */
export function buildSameNameChoicesDossier(input: SameNameChoicesInput): LiveArchetypeDossier {
  const { spec, rollupMode, requestedName, choices, exactName, sourceTable } = input;
  const name = requestedName.trim();
  const total = choices.length;
  const totalText = total.toLocaleString('en-US');
  const noun = total === 1 ? input.noun.singular : input.noun.plural;
  const nameSummary = exactName
    ? `${totalText} ${noun} share the name “${name}”. Choose one to open its record.`
    : `No record is named exactly “${name}”. ${totalText} ${noun} ${total === 1 ? 'has' : 'have'} those words in the name. Choose one to open its record.`;
  const summary = input.summary ?? nameSummary;
  return {
    // Not a record key: the prefix keeps the name from resolving to any one record.
    key: `name:${name}`,
    archetype: spec.id,
    archetypeLabel: spec.label,
    engineGroup: spec.engineGroup,
    title: exactName ? `${name}: ${totalText} ${noun} share this name` : `Records matching “${name}”`,
    subtitle: 'Choose the record you want',
    catalogSources: spec.catalogs,
    servingTable: sourceTable,
    rollupMode,
    supportsParentRollup: false,
    inConnectionGraph: false,
    notableTwoHopPaths: [],
    precomputedTrails: [],
    conflictCount: 0,
    plainSummary: summary,
    whyItMatters: '',
    identifiers: [],
    stats: [],
    relationships: [],
    tables: [
      {
        id: 'same-name-choices',
        title: 'Choose a record',
        subtitle: summary,
        sourceTable,
        totalMatches: total,
        scopeNote:
          total > MAX_CHOICES_SHOWN
            ? `Showing the first ${MAX_CHOICES_SHOWN} of ${totalText}. Add a word to the name to narrow the list.`
            : undefined,
        columns: [
          { key: 'name', label: 'Name' },
          { key: 'detail', label: 'How to tell them apart', fullWidth: true },
        ],
        rows: choices.slice(0, MAX_CHOICES_SHOWN).map((choice) => ({
          id: `choice-${choice.key}`,
          cells: { name: choice.name, detail: choice.detail || 'No other details reported' },
          cellDestinations: {
            name: { kind: 'archetype', archetype: input.linkArchetype ?? spec.id, key: choice.key },
          },
        })),
      },
    ],
    ddkTables: [{ tableName: sourceTable, plainRole: input.sourceRole }],
  };
}
