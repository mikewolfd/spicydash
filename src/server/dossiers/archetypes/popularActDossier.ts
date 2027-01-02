import { usCodeKeyOf } from '../../../data/usCodeCitations.ts';
import { withoutThe } from '../../../utils/civicPrimitives.ts';
import type { ArchetypeSpec } from '../../../data/archetypeRegistry.ts';
import type {
  EntityArchetypeId,
  RollupMode,
} from '../../../types/navigation.ts';
import type { LiveArchetypeDossier, RecordPassage } from '../../../types/entities.ts';
import type { KeyStat } from '../../../types/visualizations.ts';
import { findRecordPage } from '../../../utils/officialRecordLinks.ts';
import { composeOfficialSourceLink } from '../../../utils/officialUrlComposer.ts';
import { loadPopularActs } from '../../graph/directoryReader.ts';
import { formatStatutesAtLarge, formatUscCitation } from '../../graph/graphIndexBuilders.ts';
import type { RefspecPopularActRow } from '../../graph/graphTypes.ts';
import type { ArchetypeDossierContext } from '../dossierContext.ts';
import { readPassage } from '../definedRecords/passages.ts';
import { readSectionInForce } from '../definedRecords/usCodeSection.ts';
import { buildSameNameChoicesDossier } from '../sameNameChoices.ts';
import {
  describeEnactment,
  findLawsPassedTogether,
  formatUscCitationKey,
  resolvePopularActMatches,
  type ResolvedPopularActMatches,
  type UscCitationKey,
} from './popularActMatching.ts';
import { findOperativeSectionsForAct } from './popularActOperativeSections.ts';

export { resolvePopularActMatches, type ResolvedPopularActMatches };

const PLACEMENTS_SHOWN = 100;
const SOURCE_TABLE = 'usc-popular-names';
const SOURCE_ROLE = 'Official U.S. Code Popular Name table mapped to statutory citations';

function citeCode(act: RefspecPopularActRow | undefined): string {
  return act && (act.usc_title || act.usc_section) ? formatUscCitation(act) : '';
}

function buildPlacementTable(
  acts: RefspecPopularActRow[],
  citation?: UscCitationKey
): LiveArchetypeDossier['tables'][number] {
  return {
    id: 'popular-act-sections',
    title: citation ? 'Laws listed here' : 'Where this law appears',
    subtitle: citation
      ? `Named laws that the U.S. Code’s index of popular names lists at ${formatUscCitationKey(citation)}.`
      : 'Places in the U.S. Code and the Statutes at Large listed in the official index of popular names.',
    sourceTable: SOURCE_TABLE,
    totalMatches: acts.length,
    isSampled: false,
    scopeNote:
      acts.length > PLACEMENTS_SHOWN
        ? `Showing the first ${PLACEMENTS_SHOWN} of ${acts.length.toLocaleString('en-US')}.`
        : undefined,
    columns: [
      { key: 'act', label: 'Law' },
      { key: 'usc', label: 'U.S. Code', mono: true },
      { key: 'law', label: 'Enacted as' },
      { key: 'stat', label: 'Statutes at Large', mono: true },
    ],
    rows: acts.slice(0, PLACEMENTS_SHOWN).map((a, idx) => {
      const usc = citeCode(a) || (a.see_also ? `See: ${a.see_also}` : 'Not reported');
      const stat = formatStatutesAtLarge(a) || 'Not reported';
      const cellHrefs: Record<string, { url: string; label: string; external?: boolean }> = {};
      const uscLink = citeCode(a) ? composeOfficialSourceLink(usc, 'usc') : null;
      const statLink = formatStatutesAtLarge(a) ? composeOfficialSourceLink(stat, 'stat') : null;
      const lawLink = a.table3_key ? composeOfficialSourceLink(a.table3_key, 'table3') : null;
      if (uscLink) cellHrefs.usc = { url: uscLink.url, label: uscLink.label, external: true };
      if (statLink) cellHrefs.stat = { url: statLink.url, label: statLink.label, external: true };
      if (lawLink) cellHrefs.law = { url: lawLink.url, label: lawLink.label, external: true };
      return {
        id: `act-${idx}`,
        cells: { act: a.name, usc, law: describeEnactment(a.table3_key), stat },
        cellHrefs: Object.keys(cellHrefs).length > 0 ? cellHrefs : undefined,
        ...(citation
          ? { cellDestinations: { act: { kind: 'archetype', archetype: 'popular-act', key: a.name } } }
          : {}),
        stafferNote: `Table III key ${a.table3_key || 'none'}; Code edition ${a.release_point || 'not given'}.`,
      };
    }),
  };
}

/** A large public law often holds several named laws, so each one leads to the others. */
function buildPassedTogetherTable(acts: RefspecPopularActRow[]): LiveArchetypeDossier['tables'][number] {
  const enacted = describeEnactment(acts[0].table3_key);
  return {
    id: 'laws-passed-together',
    title: `Other named laws in ${enacted}`,
    subtitle: 'Congress passed these as parts of one public law. They are in the order in which they were printed.',
    sourceTable: SOURCE_TABLE,
    totalMatches: acts.length,
    isSampled: false,
    scopeNote:
      acts.length > PLACEMENTS_SHOWN
        ? `Showing the first ${PLACEMENTS_SHOWN} of ${acts.length.toLocaleString('en-US')}.`
        : undefined,
    columns: [
      { key: 'act', label: 'Law' },
      { key: 'usc', label: 'U.S. Code', mono: true },
    ],
    rows: acts.slice(0, PLACEMENTS_SHOWN).map((a, idx) => ({
      id: `together-${idx}`,
      cells: { act: a.name, usc: citeCode(a) || 'Not reported' },
      cellDestinations: { act: { kind: 'archetype', archetype: 'popular-act', key: a.name } },
    })),
  };
}

function listNames(acts: RefspecPopularActRow[], limit: number): string {
  const names = Array.from(new Set(acts.map((a) => a.name)));
  const shown = names.slice(0, limit);
  if (names.length > limit) return `${shown.join(', ')} and ${(names.length - limit).toLocaleString('en-US')} more`;
  return shown.length > 1 ? `${shown.slice(0, -1).join(', ')} and ${shown[shown.length - 1]}` : (shown[0] ?? '');
}

function listSourceTables(filterHint?: string, uscTitle?: string): LiveArchetypeDossier['ddkTables'] {
  return [
    { tableName: SOURCE_TABLE, plainRole: SOURCE_ROLE, filterHint },
    ...(uscTitle
      ? [
          {
            tableName: 'us_code_sections',
            plainRole: 'Annual U.S. Code editions and statutory text',
            filterHint: `title = '${uscTitle}'`,
          },
        ]
      : []),
  ];
}

function baseRecord(
  spec: ArchetypeSpec,
  archetype: EntityArchetypeId,
  rollupMode: RollupMode
) {
  return {
    archetype,
    archetypeLabel: spec.label,
    engineGroup: spec.engineGroup,
    catalogSources: ['refspec'],
    servingTable: spec.servingTable,
    rollupMode,
    supportsParentRollup: false,
    inConnectionGraph: false,
    conflictCount: 0,
    whyItMatters: '',
    relationships: [],
  };
}

function buildCitationRecord(
  spec: ArchetypeSpec,
  archetype: EntityArchetypeId,
  rollupMode: RollupMode,
  acts: RefspecPopularActRow[],
  citation: UscCitationKey
): LiveArchetypeDossier {
  const label = formatUscCitationKey(citation);
  const lawCount = new Set(acts.map((a) => a.name)).size;
  const link = citation.section ? composeOfficialSourceLink(label, 'usc') : null;
  return {
    ...baseRecord(spec, archetype, rollupMode),
    key: label,
    title: label,
    subtitle: citation.section ? 'Section of the U.S. Code' : 'Title of the U.S. Code',
    plainSummary: `The official index places ${lawCount.toLocaleString('en-US')} named ${lawCount === 1 ? 'law' : 'laws'} at ${label}: ${listNames(acts, 3)}.`,
    externalLinks: link ? [{ label: `Read ${label}`, url: link.url }] : [],
    identifiersHeading: 'Place in the U.S. Code',
    identifiers: [
      { label: 'U.S. Code', value: label, system: citation.section ? 'usc' : 'plain', href: link?.url },
      ...currentThrough(acts[0]),
    ],
    stats: [
      {
        label: 'Laws listed here',
        value: lawCount.toLocaleString('en-US'),
        targetSectionId: 'popular-act-sections',
        plainNote: 'Named laws that the official index lists at this place.',
        stafferNote: `Distinct names in ${SOURCE_TABLE} with this exact title${citation.section ? ' and section' : ''}.`,
      },
    ],
    tables: [buildPlacementTable(acts, citation)],
    ddkTables: listSourceTables(
      citation.section
        ? `usc_title = '${citation.title}' AND usc_section = '${citation.section}'`
        : `usc_title = '${citation.title}'`,
      citation.title
    ),
  };
}

/** The index names the last public law it includes, which says how current it is. */
function currentThrough(act: RefspecPopularActRow | undefined): LiveArchetypeDossier['identifiers'] {
  return act?.release_point
    ? [{ label: 'Index current through', value: describeEnactment(act.release_point), system: 'plain' }]
    : [];
}

function buildLawIdentifiers(
  primary: RefspecPopularActRow | undefined,
  crossRefNames: string[]
): LiveArchetypeDossier['identifiers'] {
  const code = citeCode(primary);
  const stat = formatStatutesAtLarge(primary);
  const lawLink = primary?.table3_key ? composeOfficialSourceLink(primary.table3_key, 'table3') : null;
  return [
    ...(code
      ? [{ label: 'Primary U.S. Code', value: code, system: 'usc', href: composeOfficialSourceLink(code, 'usc')?.url }]
      : []),
    ...(crossRefNames.length > 0
      ? [{ label: 'Indexed under', value: crossRefNames[0], system: 'plain' }]
      : []),
    ...(primary?.table3_key
      ? [
          {
            label: lawLink ? 'Public law' : 'Enacted as',
            value: lawLink ? primary.table3_key : describeEnactment(primary.table3_key),
            system: lawLink ? 'public_law' : 'plain',
            href: lawLink?.url,
            destination: lawLink ? findRecordPage(describeEnactment(primary.table3_key)) : undefined,
          },
        ]
      : []),
    ...(stat
      ? [{ label: 'Statutes at Large', value: stat, system: 'statutes_at_large', href: composeOfficialSourceLink(stat, 'stat')?.url }]
      : []),
    ...currentThrough(primary),
  ];
}

function buildLawLinks(primary: RefspecPopularActRow | undefined): { label: string; url: string }[] {
  const code = citeCode(primary);
  const codeLink = code ? composeOfficialSourceLink(code, 'usc') : null;
  const lawLink = primary?.table3_key ? composeOfficialSourceLink(primary.table3_key, 'table3') : null;
  const stat = formatStatutesAtLarge(primary);
  const statLink = stat ? composeOfficialSourceLink(stat, 'stat') : null;
  const second = lawLink ?? statLink;
  return [
    ...(codeLink ? [{ label: `Read ${code} (U.S. Code)`, url: codeLink.url }] : []),
    ...(second && second.url !== codeLink?.url ? [{ label: second.label, url: second.url }] : []),
  ];
}

function buildOperativeSectionsTable(displayName: string): LiveArchetypeDossier['tables'][number] | null {
  const sections = findOperativeSectionsForAct(displayName);
  if (sections.length === 0) return null;
  return {
    id: 'popular-act-operative-sections',
    title: 'Key operative sections',
    subtitle: 'Core codified U.S. Code provisions commonly cited beyond the Popular Name table’s opening section.',
    scopeNote: 'Curated section map verified against the codified U.S. Code (uscode.house.gov).',
    totalMatches: sections.length,
    isSampled: false,
    columns: [
      { key: 'actSection', label: 'Act section', mono: true },
      { key: 'usc', label: 'U.S. Code', mono: true },
      { key: 'summary', label: 'What it covers' },
    ],
    rows: sections.map((entry, idx) => ({
      id: `op-${idx}`,
      cells: {
        actSection: entry.actSection,
        usc: entry.citation,
        summary: entry.summary,
      },
      cellDestinations: {
        usc: { kind: 'archetype', archetype: 'usc-section', key: entry.uscKey },
      },
    })),
  };
}

function buildLawRecord(
  spec: ArchetypeSpec,
  archetype: EntityArchetypeId,
  rollupMode: RollupMode,
  resolved: ResolvedPopularActMatches,
  passedTogether: RefspecPopularActRow[]
): LiveArchetypeDossier {
  const { displayName, crossRefNames, matchingActs } = resolved;
  const primary = matchingActs[0];
  const code = citeCode(primary);
  const enacted = primary?.table3_key ? describeEnactment(primary.table3_key) : '';
  // The index can send an old act to the law that replaced it, whose number and place are not the act's own.
  const listedUnder = primary && primary.name !== displayName ? crossRefNames[0] : undefined;
  const places = matchingActs.filter((a) => citeCode(a));
  const titles = Array.from(new Set(places.map((a) => a.usc_title).filter(Boolean)));
  const placesStat: KeyStat[] =
    places.length > 0
      ? [
          {
            label: 'Places in the U.S. Code',
            value: places.length.toLocaleString('en-US'),
            scopeNote: titles.map((t) => `Title ${t}`).join(', '),
            targetSectionId: 'popular-act-sections',
            plainNote: 'Listings in the official index. The law can run on from there.',
            stafferNote: `Rows with a U.S. Code citation in ${SOURCE_TABLE}.`,
          },
        ]
      : [];
  const location = code ? ` ${listedUnder ? 'That law’s' : 'Its'} text starts at ${code} in the U.S. Code.` : ' The index gives no U.S. Code section for it.';
  const lead =
    crossRefNames.length > 0
      ? `The official index files the ${withoutThe(displayName)} under the ${withoutThe(crossRefNames[0])}.`
      : `The ${withoutThe(displayName)}${enacted ? ` became law as ${enacted}` : ' is a federal law'}.`;
  const operativeTable = buildOperativeSectionsTable(displayName);
  return {
    ...baseRecord(spec, archetype, rollupMode),
    key: displayName,
    title: displayName,
    subtitle: listedUnder
      ? `Listed under the ${withoutThe(listedUnder)}`
      : [code, enacted].filter(Boolean).join(' · ') || 'Named federal law',
    plainSummary: `${lead}${location}`,
    externalLinks: buildLawLinks(primary),
    identifiersHeading: listedUnder ? `Statutory record of the ${withoutThe(listedUnder)}` : 'Statutory record',
    identifiers: buildLawIdentifiers(primary, crossRefNames),
    stats: placesStat,
    tables: [
      ...(operativeTable ? [operativeTable] : []),
      buildPlacementTable(matchingActs),
      ...(passedTogether.length > 0 ? [buildPassedTogetherTable(passedTogether)] : []),
    ],
    ddkTables: listSourceTables(`name = '${displayName.replace(/'/g, "''")}'`, primary?.usc_title),
  };
}

export function assemblePopularActDossier(
  spec: ArchetypeSpec,
  archetype: EntityArchetypeId,
  key: string,
  rollupMode: RollupMode,
  popularActs: RefspecPopularActRow[]
): LiveArchetypeDossier {
  const resolved = resolvePopularActMatches(popularActs, key);
  switch (resolved.kind) {
    case 'citation':
      return buildCitationRecord(
        spec, archetype, rollupMode, resolved.matchingActs, resolved.citation
      );
    case 'law':
      return buildLawRecord(spec, archetype, rollupMode, resolved, findLawsPassedTogether(popularActs, resolved));
    case 'suggestions':
      return buildSameNameChoicesDossier({
        spec,
        rollupMode,
        requestedName: key,
        noun: { singular: 'law', plural: 'laws' },
        exactName: false,
        summary: resolved.reason,
        choices: resolved.suggestions.map((a) => ({
          key: a.name,
          name: a.name,
          detail: [citeCode(a), a.table3_key ? describeEnactment(a.table3_key) : ''].filter(Boolean).join(' · '),
        })),
        linkArchetype: 'popular-act',
        sourceTable: SOURCE_TABLE,
        sourceRole: SOURCE_ROLE,
      });
    case 'none':
      return {
        ...baseRecord(spec, archetype, rollupMode),
        key: resolved.displayName,
        title: resolved.displayName,
        subtitle: 'No matching law found',
        notFound: true,
        suggestedSearchQuery: key,
        plainSummary: `The U.S. Code’s index of popular names has no law listed for “${key}”.`,
        identifiers: [],
        stats: [],
        tables: [],
        ddkTables: listSourceTables(),
      };
  }
}

/** The opening section says what most laws are for, which a list of citations does not. */
export function describeOpening(citation: string, section: { heading: string; text: string }): RecordPassage | undefined {
  const read = readPassage(section.text);
  if (read.paragraphs.length === 0) return undefined;
  const link = composeOfficialSourceLink(citation, 'usc');
  return {
    id: 'law-opening',
    title: section.heading ? `How the law begins: ${section.heading}` : 'How the law begins',
    credit: `This is the text of ${citation}, where the official index says that the law starts.`,
    ...read,
    more: link ? { label: `Read all of ${citation}`, url: link.url } : undefined,
  };
}

export async function buildPopularActDossier(
  ctx: ArchetypeDossierContext
): Promise<LiveArchetypeDossier> {
  const acts = await loadPopularActs();
  const dossier = assemblePopularActDossier(ctx.spec, ctx.archetype, ctx.key, ctx.rollupMode, acts);
  const resolved = resolvePopularActMatches(acts, ctx.key);
  const citation = resolved.kind === 'law' ? citeCode(resolved.matchingActs[0]) : '';
  const sectionKey = usCodeKeyOf(citation);
  const section = sectionKey && (await readSectionInForce(sectionKey));
  return section ? { ...dossier, passage: describeOpening(citation, section) } : dossier;
}
