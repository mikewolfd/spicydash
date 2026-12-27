/** Builds the page of any defined record type from its description (see pageSpec.ts). */
import type { ArchetypeSpec } from '../../../data/archetypeRegistry.ts';
import { RECORD_DEFINITIONS } from '../../../data/recordDefinitions.ts';
import type { LiveArchetypeDossier, RecordOpening, RecordPassage, ShowOpening } from '../../../types/entities.ts';
import type { DefinedRecordType, RollupMode } from '../../../types/navigation.ts';
import type { DataTableRow, DataTableSection } from '../../../types/visualizations.ts';
import { asOptionalNumber, asString, formatIsoDate, formatUtcShortDate } from '../../../utils/civicPrimitives.ts';
import { NOT_REPORTED } from '../../reportedText.ts';
import { requireReadableSource, type RawDossierRow } from '../dossierHelpers.ts';
import type { KeyedRows } from '../keyedReads.ts';
import { readPassage } from './passages.ts';
import type { Field, PageRecord, PageSpec, TableField, TableSpec } from './pageSpec.ts';

/** A date in words, or empty. */
export function dayOf(value: unknown): string {
  const day = formatIsoDate(value) || asString(value).match(/^\d{4}-\d{2}-\d{2}/)?.[0];
  return day ? formatUtcShortDate(day) : '';
}

export function readField({ value, as }: Field, row: RawDossierRow): string {
  const raw = typeof value === 'function' ? value(row) : row[value];
  if (as === 'date') return dayOf(raw);
  if (as === 'count') return asOptionalNumber(raw)?.toLocaleString('en-US') ?? '';
  return asString(raw).trim();
}

function buildRow(fields: TableField[], row: RawDossierRow, id: string): DataTableRow {
  const built: Required<Pick<DataTableRow, 'cells' | 'cellSubtext' | 'cellDestinations' | 'cellHrefs' | 'sortValues'>> =
    { cells: {}, cellSubtext: {}, cellDestinations: {}, cellHrefs: {}, sortValues: {} };
  for (const field of fields) {
    const { key, value, as } = field;
    const text = readField(field, row);
    built.cells[key] = text || NOT_REPORTED;
    const note = field.note?.(row);
    if (note) built.cellSubtext[key] = note;
    if (!text) continue;
    // "Dec 1" comes before "Nov 1" in the alphabet
    if (as === 'date') built.sortValues[key] = formatIsoDate(typeof value === 'function' ? value(row) : row[value]) || text;
    const page = field.page?.(row);
    const url = page ? undefined : field.url?.(row);
    if (page) built.cellDestinations[key] = page;
    else if (url) built.cellHrefs[key] = { url, label: `Open ${field.label.toLowerCase()} on the official site`, external: true };
  }
  return { id, ...built };
}

function buildTable(spec: TableSpec, record: PageRecord, mainTable: string, sources: PageSpec['related']): DataTableSection[] {
  const related = typeof spec.rows === 'string' ? record.related[spec.rows] : undefined;
  const read = typeof spec.rows === 'string' ? (related?.rows ?? []) : spec.rows(record);
  const rows = spec.arrange?.(read) ?? read;
  const wasRead = !related || (related.coverage.state !== 'failed' && related.coverage.state !== 'not_loaded');
  // An empty list says nothing that the figures do not, but a list that did not load must show.
  if (rows.length === 0 && wasRead) return [];
  return [
    {
      id: spec.id,
      title: spec.title,
      subtitle: typeof spec.subtitle === 'function' ? spec.subtitle(record) : spec.subtitle,
      sourceTable: typeof spec.rows === 'string' ? sources?.[spec.rows]?.table : mainTable,
      coverage: wasRead ? { state: 'complete', count: rows.length } : related.coverage,
      scopeNote: spec.scopeNote?.(record),
      columns: spec.fields.map(({ key, label, mono, align, fullWidth }) => ({ key, label, mono, align, fullWidth })),
      rows: rows.map((row, i) => buildRow(spec.fields, row, `${spec.id}-${i}`)),
    },
  ];
}

/** A list for a page that is not made from a definition, such as a bill's. */
export function buildRelatedTable(spec: Omit<TableSpec, 'rows'>, table: string, read: KeyedRows): DataTableSection[] {
  return buildTable({ ...spec, rows: 'rows' }, { key: '', row: {}, related: { rows: read } }, table, {
    rows: { table, role: '', read: async () => read },
  });
}

function buildPassage(page: PageSpec, record: Pick<PageRecord, 'key' | 'row'>): RecordPassage | undefined {
  const spec = page.passage?.(record);
  if (!spec) return undefined;
  const { text, ...rest } = spec;
  const read = readPassage(text);
  return read.paragraphs.length > 0 ? { ...rest, ...read } : undefined;
}

function buildOpening(spec: ArchetypeSpec, page: PageSpec, { key, row, related }: Pick<PageRecord, 'key' | 'row'> & Partial<PageRecord>, type: DefinedRecordType): RecordOpening {
  return {
    archetype: type,
    archetypeLabel: spec.label,
    title: page.title({ key, row }),
    subtitle: page.subtitle.map((field) => readField(field, row)).filter(Boolean).join(' · '),
    identifiersHeading: page.factsHeading,
    identifiers: page.facts.flatMap((field) => {
      const value = readField(field, row);
      return value
        ? [{ label: field.label, value, system: 'plain', destination: field.page?.(row, related), href: field.url?.(row) }]
        : [];
    }),
  };
}

/** The page of one record, from rows that are already read. */
export function transformDefinedRecord(
  type: DefinedRecordType,
  page: PageSpec,
  spec: ArchetypeSpec,
  record: PageRecord,
  rollupMode: RollupMode
): LiveArchetypeDossier {
  const { key, related } = record;
  const official = RECORD_DEFINITIONS[type].officialPage(key);
  return {
    ...buildOpening(spec, page, record, type),
    key,
    engineGroup: spec.engineGroup,
    catalogSources: spec.catalogs,
    servingTable: page.source.table,
    passage: buildPassage(page, record),
    rollupMode,
    supportsParentRollup: false,
    inConnectionGraph: false,
    precomputedTrails: [],
    conflictCount: 0,
    plainSummary: page.summary(record),
    whyItMatters: '',
    externalLinks: page.links?.(record) ?? (official ? [{ label: `See it on ${official.publisher}`, url: official.url }] : []),
    stats: page.stats?.(record) ?? [],
    relationships: [],
    tables: page.tables.flatMap((table) => buildTable(table, record, page.source.table, page.related)),
    ddkTables: [
      { tableName: page.source.table, plainRole: page.role, filterHint: page.filterHint?.(key) ?? `${page.source.keyColumn} = '${key.replace(/'/g, "''")}'` },
      ...Object.entries(page.related ?? {})
        .filter(([name]) => related[name]?.rows.length)
        .map(([, { table, role }]) => ({ tableName: table, plainRole: role })),
    ],
  };
}

export async function buildDefinedRecord(
  type: DefinedRecordType,
  page: PageSpec,
  spec: ArchetypeSpec,
  rawKey: string,
  rollupMode: RollupMode,
  showOpening?: ShowOpening
): Promise<LiveArchetypeDossier | null> {
  const { source, newestBy, related = {} } = page;
  const definition = RECORD_DEFINITIONS[type];
  if (!definition.keyShape.test(rawKey)) return null;
  const read = await page.read(rawKey);
  requireReadableSource(read, definition.plural);
  const [row] = newestBy
    ? [...read.rows].sort((a, b) => formatIsoDateTime(b[newestBy]).localeCompare(formatIsoDateTime(a[newestBy])))
    : read.rows;
  if (!row) return null;
  const key = asString(row[source.keyColumn]) || rawKey;
  showOpening?.(buildOpening(spec, page, { key, row }, type));
  const entries = await Promise.all(
    Object.entries(related).map(async ([name, { read: readRelated }]) => [name, await readRelated(key, row)] as const)
  );
  return transformDefinedRecord(type, page, spec, { key, row, related: Object.fromEntries(entries) }, rollupMode);
}

/** Copies of one day differ by the hour. */
const formatIsoDateTime = (value: unknown): string => (value instanceof Date ? value.toISOString() : asString(value));
