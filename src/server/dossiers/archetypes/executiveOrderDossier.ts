import type { ArchetypeSpec } from '../../../data/archetypeRegistry.ts';
import type {
  EntityArchetypeId,
  RollupMode,
} from '../../../types/navigation.ts';
import type { LiveArchetypeDossier } from '../../../types/entities.ts';
import { asRawString } from '../../../utils/civicPrimitives.ts';
import {
  extractExecutiveOrderReferences,
  parseExecutiveOrderMetadata,
  parseExecutiveOrderSections,
} from '../../../utils/executiveOrderParser.ts';
import { parseExecutiveOrderRenditions } from '../../../utils/officialUrlComposer.ts';
import { EXECUTIVE_ORDERS, transformExecutiveOrderRows } from '../../graph/eoArchive.ts';
import type {
  ExecutiveOrderArchiveRow,
  RefspecAgencyRow,
} from '../../graph/graphTypes.ts';
import { readFiledRows } from '../keyedReads.ts';
import { requireReadableSource } from '../dossierHelpers.ts';
import {
  buildCandidateMatchesDossier,
  buildNotFoundDossier,
  type ArchetypeDossierContext,
} from '../dossierContext.ts';

const orderNumberOf = (key: string): string =>
  key.replace(/^(?:Executive\s+Order|E\.?O\.?)[\s-]*(?:No\.?\s*)?/i, '').trim();

export function matchExecutiveOrderByKey(
  orders: ExecutiveOrderArchiveRow[],
  key: string
): { matched: ExecutiveOrderArchiveRow | undefined; cleanedNum: string } {
  const cleanedNum = orderNumberOf(key);
  const lowerKey = key.toLowerCase();

  // A correction notice can carry the order's number; the longest text is the order itself.
  const [byNumber] = orders
    .filter((o) => o.eoNumber && o.eoNumber === cleanedNum)
    .sort((a, b) => b.bodyText.length - a.bodyText.length);
  const matched =
    byNumber ??
    orders.find((o) =>
      [o, ...(o.corrections ?? [])].some((d) => d.documentNumber && d.documentNumber.toLowerCase() === lowerKey)
    );
  if (matched) return { matched, cleanedNum };

  // Titles repeat ("Adjustments of Certain Rates of Pay" is issued yearly), so a title
  // identifies an order only when exactly one carries it.
  const byTitle = findExecutiveOrdersByTitle(orders, key);
  return { matched: byTitle.length === 1 ? byTitle[0] : undefined, cleanedNum };
}

export function findExecutiveOrdersByTitle(
  orders: ExecutiveOrderArchiveRow[],
  key: string
): ExecutiveOrderArchiveRow[] {
  const lowerKey = key.trim().toLowerCase();
  return lowerKey ? orders.filter((o) => o.title.toLowerCase() === lowerKey) : [];
}

export function assembleExecutiveOrderDossier(
  spec: ArchetypeSpec,
  archetype: EntityArchetypeId,
  key: string,
  rollupMode: RollupMode,
  matched: ExecutiveOrderArchiveRow,
  agencies: RefspecAgencyRow[]
): LiveArchetypeDossier {
  const eoNum = matched.eoNumber;
  const docNum = matched.documentNumber || '';
  const eoTitle = matched.title || key;
  // The archive loader writes "White House" when the source names no president.
  const president = matched.president === 'White House' ? '' : matched.president;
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

  // A correction or reprint is part of this order, not an order of its own.
  for (const correction of matched.corrections ?? []) {
    externalLinks.push({
      label: `Correction published ${correction.publicationDate} (${correction.documentNumber})`,
      url: correction.htmlUrl,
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
  for (const correction of matched.corrections ?? []) {
    identifiers.push({ label: 'Corrected', value: correction.publicationDate, system: 'plain', href: correction.htmlUrl });
  }
  if (parsedMeta.effectiveOn && parsedMeta.effectiveOn !== signingDate) {
    identifiers.push({ label: 'Effective date', value: parsedMeta.effectiveOn, system: 'plain' });
  }
  if (parsedSections.wordCount > 0) {
    const secCount = parsedSections.sections.filter((section) => section.number !== 'annex').length;
    const lengthLabel =
      secCount > 0
        ? `${secCount} ${secCount === 1 ? 'section' : 'sections'} · ${parsedSections.wordCount.toLocaleString('en-US')} words`
        : `${parsedSections.wordCount.toLocaleString('en-US')} words`;
    identifiers.push({ label: 'Length', value: lengthLabel, system: 'plain' });
  }
  if (president) {
    identifiers.push({ label: 'Issuing president', value: president, system: 'plain' });
  }

  const subtitleParts = [
    signingDate
      ? `Signed ${signingDate}${president ? ` by President ${president}` : ''}`
      : president
        ? `President ${president}`
        : '',
    pubDate ? `Published ${pubDate}` : '',
  ].filter(Boolean);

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
    plainSummary:
      parsedSections.leadSummary ||
      `${eoNum ? `Executive Order ${eoNum}` : 'This executive order'} was signed${president ? ` by President ${president}` : ''}${signingDate ? ` on ${signingDate}` : ''}${pubDate ? ` and published in the Federal Register on ${pubDate}` : ''}.`,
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

/** Every order that a number, document number or title could mean, each with its corrections. */
async function readOrders(key: string): Promise<ExecutiveOrderArchiveRow[]> {
  const read = async (keys: string[]) => {
    const slice = await readFiledRows(EXECUTIVE_ORDERS, keys);
    requireReadableSource(slice, 'Executive orders');
    return slice.rows;
  };
  const named = await read([...new Set([orderNumberOf(key), key.trim(), `title:${key.trim()}`])]);
  const numbers = [...new Set(named.map((row) => asRawString(row.executive_order_number)).filter(Boolean))];
  const unnumbered = named.filter((row) => !asRawString(row.executive_order_number));
  return transformExecutiveOrderRows([...(await read(numbers)), ...unnumbered]);
}

export async function buildExecutiveOrderDossier(
  ctx: ArchetypeDossierContext
): Promise<LiveArchetypeDossier> {
  const { spec, archetype, key, rollupMode, data } = ctx;
  const orders = await readOrders(key);
  const { matched } = matchExecutiveOrderByKey(orders, key);
  if (!matched) {
    const sameTitle = findExecutiveOrdersByTitle(orders, key);
    if (sameTitle.length === 0) return buildNotFoundDossier(spec, key, rollupMode);
    return buildCandidateMatchesDossier(
      spec,
      key,
      rollupMode,
      sameTitle.map((o) => ({
        key: o.eoNumber || o.documentNumber,
        name: o.eoNumber ? `Executive Order ${o.eoNumber}: ${o.title}` : o.title,
        detail: o.signingDate || o.publicationDate,
      })),
      'Signed'
    );
  }
  return assembleExecutiveOrderDossier(
    spec,
    archetype,
    key,
    rollupMode,
    matched,
    data.agencies
  );
}
