import type { ArchetypeSpec } from '../../../data/archetypeRegistry.ts';
import type {
  EntityArchetypeId,
  RollupMode,
} from '../../../types/navigation.ts';
import type { LiveArchetypeDossier } from '../../../types/entities.ts';
import {
  extractExecutiveOrderReferences,
  parseExecutiveOrderMetadata,
  parseExecutiveOrderSections,
} from '../../../utils/executiveOrderParser.ts';
import { parseExecutiveOrderRenditions } from '../../../utils/officialUrlComposer.ts';
import { getExecutiveOrderArchive } from '../../graph/eoArchive.ts';
import type {
  ExecutiveOrderArchiveRow,
  RefspecAgencyRow,
} from '../../graph/graphTypes.ts';
import { buildStaleDataNotice } from '../../graph/staleFallback.ts';
import {
  buildNotFoundDossier,
  type ArchetypeDossierContext,
} from '../dossierContext.ts';

export function matchExecutiveOrderByKey(
  orders: ExecutiveOrderArchiveRow[],
  key: string
): { matched: ExecutiveOrderArchiveRow | undefined; cleanedNum: string } {
  const cleanedNum = key
    .replace(/^(?:Executive\s+Order|E\.?O\.?)[\s-]*(?:No\.?\s*)?/i, '')
    .trim();
  const lowerKey = key.toLowerCase();

  const matched =
    orders.find((o) => o.eoNumber && o.eoNumber === cleanedNum) ??
    orders.find((o) => o.documentNumber && o.documentNumber.toLowerCase() === lowerKey) ??
    orders.find((o) => o.title.toLowerCase() === lowerKey);

  return { matched, cleanedNum };
}

export function assembleExecutiveOrderDossier(
  spec: ArchetypeSpec,
  archetype: EntityArchetypeId,
  key: string,
  rollupMode: RollupMode,
  matched: ExecutiveOrderArchiveRow,
  cleanedNum: string,
  eoArchive: { stale: boolean; asOf: string | null },
  agencies: RefspecAgencyRow[]
): LiveArchetypeDossier {
  const eoNum = matched.eoNumber || (/^\d{4,5}$/.test(cleanedNum) ? cleanedNum : '');
  const docNum = matched.documentNumber || '';
  const eoTitle = matched.title || key;
  const president = matched.president || 'White House';
  const signingDate = matched.signingDate || '';
  const pubDate = matched.publicationDate || '';
  const links = { htmlUrl: matched.htmlUrl, pdfUrl: matched.pdfUrl };
  const resolvedLinks = links.htmlUrl
    ? links
    : parseExecutiveOrderRenditions(null, docNum, eoNum);

  const parsedMeta = parseExecutiveOrderMetadata(matched.rawMetadataJson);
  const parsedSections = parseExecutiveOrderSections(matched.bodyText || '');
  const extractedRefs = extractExecutiveOrderReferences(
    matched.bodyText || '',
    eoNum,
    parsedMeta.dispositionNotes,
    agencies.map((a) => ({
      name: a.name,
      shortName: a.short_name,
      resourceIri: a.resource_iri,
    }))
  );

  const externalLinks: { label: string; url: string }[] = [
    { label: 'Read on FederalRegister.gov', url: resolvedLinks.htmlUrl },
  ];
  if (resolvedLinks.pdfUrl) {
    externalLinks.push({
      label: 'Official PDF (GovInfo)',
      url: resolvedLinks.pdfUrl,
    });
  }

  const identifiers: LiveArchetypeDossier['identifiers'] = [
    {
      label: 'Executive Order',
      value: eoNum ? `EO ${eoNum}` : 'Unnumbered',
      system: 'federal_register',
      href: resolvedLinks.htmlUrl,
    },
  ];
  if (docNum) {
    identifiers.push({
      label: 'FR document number',
      value: docNum,
      system: 'federal_register',
      href: resolvedLinks.htmlUrl,
    });
  }
  if (parsedMeta.frCitation) {
    identifiers.push({
      label: 'FR citation',
      value: parsedMeta.frCitation,
      system: 'federal_register',
    });
  }
  if (signingDate) {
    identifiers.push({ label: 'Signed', value: signingDate, system: 'plain' });
  }
  if (pubDate) {
    identifiers.push({ label: 'Published', value: pubDate, system: 'plain' });
  }
  if (parsedMeta.effectiveOn && parsedMeta.effectiveOn !== signingDate) {
    identifiers.push({ label: 'Effective date', value: parsedMeta.effectiveOn, system: 'plain' });
  }
  if (parsedSections.wordCount > 0) {
    const secCount = parsedSections.sections.length;
    const lengthLabel =
      secCount > 0
        ? `${secCount} ${secCount === 1 ? 'section' : 'sections'} · ${parsedSections.wordCount.toLocaleString('en-US')} words`
        : `${parsedSections.wordCount.toLocaleString('en-US')} words`;
    identifiers.push({ label: 'Length', value: lengthLabel, system: 'plain' });
  }
  identifiers.push({ label: 'Issuing president', value: president, system: 'plain' });

  const subtitleParts = [
    signingDate ? `Signed ${signingDate} by President ${president}` : `President ${president}`,
    pubDate ? `Published ${pubDate}` : '',
  ].filter(Boolean);

  const eoStaleData = buildStaleDataNotice([
    {
      label: 'Executive Orders archive',
      stale: eoArchive.stale,
      asOf: eoArchive.asOf,
    },
  ]);

  return {
    key: eoNum || docNum || key,
    archetype,
    archetypeLabel: spec.label,
    engineGroup: spec.engineGroup,
    title: eoNum ? `Executive Order ${eoNum}: ${eoTitle}` : eoTitle,
    subtitle: subtitleParts.join(' · '),
    catalogSources: ['spicygov'],
    servingTable: spec.servingTable,
    rollupMode,
    supportsParentRollup: false,
    inConnectionGraph: false,
    notableTwoHopPaths: [],
    precomputedTrails: [],
    conflictCount: 0,
    ...(eoStaleData ? { staleData: eoStaleData } : {}),
    plainSummary:
      parsedSections.leadSummary ||
      `President ${president} signed ${eoNum ? `Executive Order ${eoNum}` : 'this executive order'}${signingDate ? ` on ${signingDate}` : ''}${pubDate ? ` (published in the Federal Register on ${pubDate})` : ''}.`,
    whyItMatters: '',
    externalLinks,
    identifiersHeading: 'Document record',
    identifiers,
    documentContent: {
      preamble: parsedSections.preamble,
      sections: parsedSections.sections,
      wordCount: parsedSections.wordCount,
      frCitation: parsedMeta.frCitation,
      pageCount: parsedMeta.pageCount,
      dispositionNotes: parsedMeta.dispositionNotes,
      eoNotes: parsedMeta.eoNotes,
      effectiveOn: parsedMeta.effectiveOn,
      mentionedAgencies: extractedRefs.mentionedAgencies,
      referencedOrders: extractedRefs.referencedOrders,
      citedStatutes: extractedRefs.citedStatutes,
    },
    stats: [],
    lineageStages: undefined,
    relationships: [],
    tables: [],
    ddkTables: [
      {
        tableName: 'executive_order_observations',
        plainRole:
          'Presidential executive orders with full text, signing dates, legal disposition notes, and Federal Register document renditions',
        filterHint: eoNum
          ? `executive_order_number = '${eoNum.replace(/'/g, '')}'`
          : `document_number = '${docNum.replace(/'/g, '')}'`,
      },
    ],
  };
}

export async function buildExecutiveOrderDossier(
  ctx: ArchetypeDossierContext
): Promise<LiveArchetypeDossier> {
  const { spec, archetype, key, rollupMode, data } = ctx;
  const eoArchive = await getExecutiveOrderArchive();
  const { matched, cleanedNum } = matchExecutiveOrderByKey(eoArchive.rows, key);
  if (!matched) {
    return buildNotFoundDossier(spec, key, rollupMode);
  }
  return assembleExecutiveOrderDossier(
    spec,
    archetype,
    key,
    rollupMode,
    matched,
    cleanedNum,
    eoArchive,
    data.agencies
  );
}
