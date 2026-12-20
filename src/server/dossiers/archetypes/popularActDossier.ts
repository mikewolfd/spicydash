import type { ArchetypeSpec } from '../../../data/archetypeRegistry.ts';
import type {
  EntityArchetypeId,
  RollupMode,
} from '../../../types/navigation.ts';
import type { LiveArchetypeDossier } from '../../../types/entities.ts';
import { composeOfficialSourceLink } from '../../../utils/officialUrlComposer.ts';
import { mergeCompatiblePopularActRows } from '../../../utils/popularActsMerge.ts';
import { formatUscCitation } from '../../graph/graphIndexBuilders.ts';
import type { RefspecPopularActRow } from '../../graph/graphTypes.ts';
import type { ArchetypeDossierContext } from '../dossierContext.ts';

export interface ResolvedPopularActMatches {
  displayName: string;
  crossRefNames: string[];
  matchingActs: RefspecPopularActRow[];
}

export function resolvePopularActMatches(
  popularActs: RefspecPopularActRow[],
  key: string
): ResolvedPopularActMatches {
  const lowerKey = key.toLowerCase().replace(/§\s*/g, '').replace(/\s+/g, ' ').trim();
  const rawMatchingActs = popularActs.filter((a) => {
    const uscStr = a.usc_title
      ? `${a.usc_title} u.s.c. ${a.usc_section}`.toLowerCase()
      : '';
    const statStr = a.statutes_at_large_volume
      ? `${a.statutes_at_large_volume} stat. ${a.statutes_at_large_page}`.toLowerCase()
      : '';
    return (
      a.name.toLowerCase() === lowerKey ||
      a.name_key === lowerKey ||
      a.name.toLowerCase().includes(lowerKey) ||
      a.name_key.includes(lowerKey) ||
      (uscStr && (uscStr === lowerKey || uscStr.includes(lowerKey) || lowerKey.includes(uscStr))) ||
      (statStr && statStr.includes(lowerKey)) ||
      (a.table3_key && a.table3_key.toLowerCase() === lowerKey) ||
      a.usc_title === lowerKey
    );
  });

  const exactNameActs = rawMatchingActs.filter(
    (a) => a.name.toLowerCase() === lowerKey || a.name_key === lowerKey
  );
  const initialScoped = exactNameActs.length > 0 ? exactNameActs : rawMatchingActs;

  const crossRefTargets = Array.from(
    new Set(
      initialScoped
        .filter((a) => !a.usc_title && a.see_also_key)
        .map((a) => a.see_also_key!.toLowerCase())
    )
  );
  const crossRefNames = Array.from(
    new Set(
      initialScoped
        .filter((a) => !a.usc_title && a.see_also)
        .map((a) => a.see_also!)
    )
  );
  const crossReferencedRows =
    crossRefTargets.length > 0
      ? popularActs.filter((a) => crossRefTargets.includes(a.name_key.toLowerCase()))
      : [];
  const displayName = exactNameActs[0]?.name ?? initialScoped[0]?.name ?? key;
  const scopedActs =
    crossReferencedRows.length > 0
      ? [
          ...crossReferencedRows,
          ...initialScoped.filter((a) =>
            Boolean(a.usc_title || a.statutes_at_large_volume || a.table3_key)
          ),
        ]
      : initialScoped;

  const matchingActs = mergeCompatiblePopularActRows(scopedActs).sort((a, b) => {
    const exactA = a.name.toLowerCase() === lowerKey ? 4 : 0;
    const exactB = b.name.toLowerCase() === lowerKey ? 4 : 0;
    const scoreA =
      exactA +
      (a.usc_title ? 2 : 0) +
      (a.usc_section ? 1 : 0) +
      (a.statutes_at_large_volume ? 1 : 0) +
      (a.table3_key ? 1 : 0);
    const scoreB =
      exactB +
      (b.usc_title ? 2 : 0) +
      (b.usc_section ? 1 : 0) +
      (b.statutes_at_large_volume ? 1 : 0) +
      (b.table3_key ? 1 : 0);
    return scoreB - scoreA;
  });

  return { displayName, crossRefNames, matchingActs };
}

function buildPopularActSectionTable(
  matchingActs: RefspecPopularActRow[]
): LiveArchetypeDossier['tables'][number] {
  return {
    id: 'popular-act-sections',
    title: 'U.S. Code sections and statutory citations',
    subtitle:
      'Distinct codified U.S. Code placements and Statutes at Large references recorded in the Office of the Law Revision Counsel Popular Name index.',
    sourceTable: 'usc-popular-names',
    totalMatches: matchingActs.length,
    isSampled: false,
    scopeNote: `Exact count: ${matchingActs.length.toLocaleString('en-US')} distinct statutory placements.`,
    columns: [
      { key: 'act', label: 'Popular act name' },
      { key: 'usc', label: 'U.S. Code section', mono: true },
      { key: 'stat', label: 'Statutes at Large', mono: true },
      { key: 'table3', label: 'Table III key', mono: true },
      { key: 'release', label: 'Code edition', mono: true },
    ],
    rows: matchingActs.slice(0, 100).map((a, idx) => {
      const uscText =
        a.usc_title || a.usc_section
          ? formatUscCitation(a)
          : a.see_also
            ? `See: ${a.see_also}`
            : '—';
      const statText = a.statutes_at_large_volume
        ? `${a.statutes_at_large_volume} Stat. ${a.statutes_at_large_page}`
        : '—';
      const table3Text = a.table3_key || '—';
      const uscHref =
        a.usc_title || a.usc_section ? composeOfficialSourceLink(uscText, 'usc') : null;
      const statHref =
        statText !== '—' ? composeOfficialSourceLink(statText, 'stat') : null;
      const table3Href =
        table3Text !== '—' ? composeOfficialSourceLink(table3Text, 'table3') : null;
      const cellHrefs: Record<string, { url: string; label: string; external?: boolean }> = {};
      if (uscHref) {
        cellHrefs.usc = { url: uscHref.url, label: uscHref.label, external: true };
      }
      if (statHref) {
        cellHrefs.stat = { url: statHref.url, label: statHref.label, external: true };
      }
      if (table3Href) {
        cellHrefs.table3 = { url: table3Href.url, label: table3Href.label, external: true };
      }
      return {
        id: `act-${idx}`,
        cells: {
          act: a.name,
          usc: uscText,
          stat: statText,
          table3: table3Text,
          release: a.release_point || '—',
        },
        cellHrefs: Object.keys(cellHrefs).length > 0 ? cellHrefs : undefined,
      };
    }),
  };
}

export function assemblePopularActDossier(
  spec: ArchetypeSpec,
  archetype: EntityArchetypeId,
  key: string,
  rollupMode: RollupMode,
  popularActs: RefspecPopularActRow[]
): LiveArchetypeDossier {
  const { displayName, crossRefNames, matchingActs } = resolvePopularActMatches(
    popularActs,
    key
  );
  const primary = matchingActs[0];
  const uniqueTitles = Array.from(
    new Set(matchingActs.filter((a) => Boolean(a.usc_title)).map((a) => `Title ${a.usc_title}`))
  );
  const primaryCitation =
    primary && (primary.usc_title || primary.usc_section) ? formatUscCitation(primary) : '';
  const primaryUscLink = primaryCitation ? composeOfficialSourceLink(primaryCitation, 'usc') : null;
  const primaryPubLawLink = primary?.table3_key
    ? composeOfficialSourceLink(primary.table3_key, 'table3')
    : null;
  const primaryStatStr = primary?.statutes_at_large_volume
    ? `${primary.statutes_at_large_volume} Stat. ${primary.statutes_at_large_page}`
    : '';
  const primaryStatLink = primaryStatStr ? composeOfficialSourceLink(primaryStatStr, 'stat') : null;

  const externalLinks: { label: string; url: string }[] = [];
  if (primaryUscLink) {
    externalLinks.push({ label: `Read ${primaryCitation} (U.S. Code)`, url: primaryUscLink.url });
  }
  if (primaryPubLawLink && primaryPubLawLink.url !== primaryUscLink?.url) {
    externalLinks.push({ label: primaryPubLawLink.label, url: primaryPubLawLink.url });
  } else if (primaryStatLink && primaryStatLink.url !== primaryUscLink?.url) {
    externalLinks.push({ label: primaryStatLink.label, url: primaryStatLink.url });
  }

  const identifiers: LiveArchetypeDossier['identifiers'] = [];
  if (primaryCitation) {
    identifiers.push({
      label: 'Primary U.S. Code',
      value: primaryCitation,
      system: 'usc',
      href: primaryUscLink?.url,
    });
  }
  if (crossRefNames.length > 0) {
    identifiers.push({ label: 'Indexed under', value: crossRefNames[0], system: 'plain' });
  }
  if (primary?.table3_key) {
    identifiers.push({
      label: primaryPubLawLink ? 'Public law' : 'Table III key',
      value: primary.table3_key,
      system: primaryPubLawLink ? 'public_law' : 'plain',
      href: primaryPubLawLink?.url,
    });
  }
  if (primaryStatStr) {
    identifiers.push({
      label: 'Statutes at Large',
      value: primaryStatStr,
      system: 'statutes_at_large',
      href: primaryStatLink?.url,
    });
  }
  if (primary?.release_point) {
    identifiers.push({ label: 'Code edition', value: primary.release_point, system: 'plain' });
  }

  const stats: LiveArchetypeDossier['stats'] =
    matchingActs.length > 0
      ? [
          {
            label: 'Distinct statutory placements',
            value: String(matchingActs.length),
            unit: matchingActs.length === 1 ? 'placement' : 'placements',
            scopeNote: 'Exact count in U.S. Code Popular Name index',
            targetSectionId: 'popular-act-sections',
            plainNote: 'Distinct U.S. Code and Statutes at Large placements recorded for this act.',
            stafferNote: 'Deduplicated rows in usc-popular-names.',
          },
          ...(uniqueTitles.length > 0
            ? [
                {
                  label: 'U.S. Code titles',
                  value: String(uniqueTitles.length),
                  unit: uniqueTitles.length === 1 ? 'title' : 'titles',
                  scopeNote: uniqueTitles.slice(0, 4).join(', '),
                  targetSectionId: 'popular-act-sections',
                  plainNote: 'Distinct U.S. Code titles cited by these placements.',
                  stafferNote: 'Distinct usc_title values.',
                },
              ]
            : []),
          ...(primary?.usc_title
            ? [
                {
                  label: 'Primary title',
                  value: `Title ${primary.usc_title}`,
                  scopeNote: primaryCitation,
                  targetSectionId: 'popular-act-sections',
                  plainNote: 'Primary codified U.S. Code title for this act.',
                  stafferNote: 'Primary usc_title.',
                },
              ]
            : []),
        ]
      : [];

  return {
    key: displayName,
    archetype,
    archetypeLabel: spec.label,
    engineGroup: spec.engineGroup,
    title: archetype === 'usc-section' ? key : displayName,
    subtitle: primaryCitation
      ? `${primaryCitation} · U.S. Code Popular Name Index`
      : 'U.S. Code Popular Name Index',
    notFound: matchingActs.length === 0 ? true : undefined,
    suggestedSearchQuery: key,
    catalogSources: ['refspec'],
    servingTable: spec.servingTable,
    rollupMode,
    supportsParentRollup: false,
    inConnectionGraph: false,
    notableTwoHopPaths: [],
    conflictCount: 0,
    plainSummary:
      matchingActs.length > 0
        ? crossRefNames.length > 0
          ? `${displayName} is indexed in the U.S. Code Popular Name Table under ${crossRefNames[0]}, with ${matchingActs.length} distinct statutory ${matchingActs.length === 1 ? 'placement' : 'placements'}${uniqueTitles.length > 0 ? ` across ${uniqueTitles.join(', ')}` : ''}.`
          : `${displayName} has ${matchingActs.length} distinct statutory ${matchingActs.length === 1 ? 'placement' : 'placements'} recorded in the U.S. Code Popular Name index${uniqueTitles.length > 0 ? ` across ${uniqueTitles.join(', ')}` : ''}.`
        : `No statutory placements matching "${key}" were found in the U.S. Code Popular Name index.`,
    whyItMatters: '',
    externalLinks,
    identifiersHeading: 'Statutory record',
    identifiers,
    stats,
    lineageStages: undefined,
    relationships: [],
    tables: matchingActs.length > 0 ? [buildPopularActSectionTable(matchingActs)] : [],
    ddkTables: [
      {
        tableName: 'usc-popular-names',
        plainRole: 'Official U.S. Code Popular Name table mapped to statutory citations',
        filterHint: `name ILIKE '%${key.replace(/'/g, '')}%'`,
      },
      ...(primary?.usc_title
        ? [
            {
              tableName: 'us_code_sections',
              plainRole: 'Annual U.S. Code editions and statutory text',
              filterHint: `title = '${primary.usc_title}'`,
            },
          ]
        : []),
    ],
  };
}

export async function buildPopularActDossier(
  ctx: ArchetypeDossierContext
): Promise<LiveArchetypeDossier> {
  return assemblePopularActDossier(
    ctx.spec,
    ctx.archetype,
    ctx.key,
    ctx.rollupMode,
    ctx.data.popularActs
  );
}
