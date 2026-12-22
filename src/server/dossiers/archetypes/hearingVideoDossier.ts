import type { CoverageState } from '../../../types/coverage.ts';
import type { ArchetypeSpec } from '../../../data/archetypeRegistry.ts';
import type { RollupMode } from '../../../types/navigation.ts';
import type { DataTableSection } from '../../../types/visualizations.ts';
import type { LiveArchetypeDossier } from '../../../types/entities.ts';
import {
  asString as s,
  formatCongressFilter,
  formatOrdinal,
  truncateText as clip,
} from '../../../utils/civicPrimitives.ts';
import {
  normalizeHearingTitle,
} from '../../../utils/displayNormalization.ts';
import {
  formatCleanDateToken,
} from '../../../utils/civicLabelFormatters.ts';
import {
  readCachedDossierSlice,
  type RawDossierRow,
} from '../dossierHelpers.ts';

export function transformHearingVideoDossier(
  spec: ArchetypeSpec,
  key: string,
  rollupMode: RollupMode,
  hearingRows: RawDossierRow[],
  hearingsCoverage?: CoverageState
): LiveArchetypeDossier | null {
  if (!hearingRows.length) return null;

  const trimmed = key.trim();
  const lower = trimmed.toLowerCase();

  const matched =
    hearingRows.find((h) => s(h.package_id).toLowerCase() === lower) ??
    hearingRows.find((h) => s(h.title).toLowerCase() === lower) ??
    hearingRows.find((h) => lower.length >= 6 && s(h.title).toLowerCase().includes(lower));

  if (!matched) return null;

  const pkgId = s(matched.package_id);
  const title = s(matched.title) || pkgId;
  const body = s(matched.body_text);
  const excerpt = body ? clip(body, 2200) : '';
  const govInfoUrl =
    s(matched.detail_source_url) ||
    (pkgId ? `https://www.govinfo.gov/app/details/${encodeURIComponent(pkgId)}` : undefined);

  const tables: DataTableSection[] = [
    {
      id: 'hearing-transcript-excerpt',
      title: 'Published hearing transcript excerpt',
      subtitle: 'Opening excerpt from the official Government Publishing Office (GovInfo) hearing transcript.',
      sourceTable: 'hearing_transcripts',
      ...(hearingsCoverage ? { coverage: hearingsCoverage } : {}),
      columns: [
        { key: 'section', label: 'Section' },
        { key: 'text', label: 'Transcript content' },
      ],
      rows: [
        {
          id: 'excerpt-1',
          cells: {
            section: 'Opening text',
            text: excerpt || 'Full transcript available via GovInfo link above.',
          },
        },
      ],
    },
  ];

  return {
    key: pkgId,
    archetype: 'hearing-video',
    archetypeLabel: spec.label,
    engineGroup: spec.engineGroup,
    title: normalizeHearingTitle(title),
    subtitle: [
      s(matched.chamber) ? `${s(matched.chamber)} hearing` : 'Congressional hearing',
      s(matched.congress) ? formatCongressFilter(s(matched.congress)) : '',
      formatCleanDateToken(s(matched.held_date || matched.date_issued)),
    ]
      .filter(Boolean)
      .join(' · '),
    catalogSources: ['spicygov'],
    servingTable: 'hearing_transcripts',
    rollupMode,
    supportsParentRollup: false,
    inConnectionGraph: false,
    notableTwoHopPaths: [],
    precomputedTrails: [],
    conflictCount: 0,
    plainSummary: `Official congressional hearing transcript (${pkgId}) held in the ${s(matched.chamber) || 'U.S. Congress'}${s(matched.held_date) ? ` on ${formatCleanDateToken(s(matched.held_date))}` : ''}.`,
    whyItMatters:
      'Preserves verbatim witness testimony, member questioning, and committee oversight records.',
    externalLinks: govInfoUrl ? [{ label: 'Read full transcript on GovInfo', url: govInfoUrl }] : [],
    identifiersHeading: 'Hearing record',
    identifiers: [
      { label: 'GovInfo package', value: pkgId, system: 'plain', href: govInfoUrl },
      ...(s(matched.congress) ? [{ label: 'Congress', value: formatOrdinal(s(matched.congress)), system: 'plain' }] : []),
      ...(s(matched.jacket_number) ? [{ label: 'Jacket number', value: s(matched.jacket_number), system: 'plain' }] : []),
    ],
    stats: [
      {
        label: 'Held date',
        value: formatCleanDateToken(s(matched.held_date || matched.date_issued)) || '—',
        plainNote: 'Date the congressional hearing convened.',
        stafferNote: 'hearing_transcripts.held_date.',
      },
      {
        label: 'Transcript length',
        value: body ? `${Math.round(body.split(/\s+/).length).toLocaleString('en-US')} words` : 'Indexed',
        targetSectionId: 'hearing-transcript-excerpt',
        plainNote: 'Approximate word count in indexed transcript.',
        stafferNote: 'hearing_transcripts.body_text.',
      },
    ],
    relationships: [],
    tables,
    ddkTables: [
      {
        tableName: 'hearing_transcripts',
        plainRole: 'Official congressional hearing transcripts from GovInfo',
        filterHint: `package_id = '${pkgId}'`,
      },
    ],
  };
}

export async function buildHearingVideoDossier(
  spec: ArchetypeSpec,
  key: string,
  rollupMode: RollupMode
): Promise<LiveArchetypeDossier | null> {
  const { rows: hearings, coverage: hearingsCoverage } = await readCachedDossierSlice(
    'hearing_transcripts',
    ['package_id', 'congress', 'chamber', 'title', 'date_issued', 'held_date', 'jacket_number', 'body_text', 'detail_source_url'],
    3600
  );
  return transformHearingVideoDossier(spec, key, rollupMode, hearings, hearingsCoverage);
}
