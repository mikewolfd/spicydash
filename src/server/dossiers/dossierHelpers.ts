import type { ArchetypeSpec } from '../../data/archetypeRegistry.ts';
import type { CoverageState } from '../../types/coverage.ts';
import type { CivicDestination, EntityArchetypeId, RollupMode } from '../../types/navigation.ts';
import type { LiveArchetypeDossier, ShowOpening } from '../../types/entities.ts';
import type { DataTableSection } from '../../types/visualizations.ts';
import { asString } from '../../utils/civicPrimitives.ts';
import { columnBytes, readBoundedParquetSlice, readFullTableColumns } from '../core/parquetSlice.ts';
import { logDegradedRead } from '../logger.ts';
import { getLiveManifest } from '../manifestService.ts';

export type RawDossierRow = Record<string, unknown>;

/** Every link of a page is checked before it is shown (linkValidator.ts), so this may name a record that is not there. */
export function linkTo(archetype: EntityArchetypeId, key: string, label?: string): CivicDestination {
  return { kind: 'archetype', archetype, key, ...(label ? { label } : {}) };
}

export interface DossierSliceResult {
  rows: RawDossierRow[];
  totalRows: number;
  sampled: boolean;
  coverage: CoverageState;
}

export type SpecializedDossierBuilder = (
  spec: ArchetypeSpec,
  key: string,
  rollupMode: RollupMode,
  showOpening?: ShowOpening
) => Promise<LiveArchetypeDossier | null>;

/** Most that one page may download of a table that it reads whole. A larger one needs a lookup (keyedReads.ts). */
const MAX_FULL_TABLE_BYTES = 200_000;

export function parseDossierSortableDate(raw: string): number {
  const clean = raw.trim();
  if (!clean) return 0;
  const iso = clean.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (iso) return Date.UTC(Number(iso[1]), Number(iso[2]) - 1, Number(iso[3]));
  const us = clean.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/);
  if (us) return Date.UTC(Number(us[3]), Number(us[1]) - 1, Number(us[2]));
  const compact = clean.match(/^(\d{4})(\d{2})(\d{2})$/);
  if (compact) return Date.UTC(Number(compact[1]), Number(compact[2]) - 1, Number(compact[3]));
  const parsed = Date.parse(clean);
  return Number.isNaN(parsed) ? 0 : parsed;
}

/** Dates a table by its own source. A source that gives no date leaves the table undated. */
export function withAsOfDate(
  table: DataTableSection,
  asOfDate: string | undefined
): DataTableSection & { asOfDate?: string } {
  return asOfDate ? { ...table, asOfDate } : table;
}

/** The YYYY-MM-DD part of a source date, or an empty string when it has none. */
export function dossierIsoDay(value: unknown): string {
  return asString(value).match(/^\d{4}-\d{2}-\d{2}/)?.[0] ?? '';
}

const TYPOGRAPHIC_ENTITIES: Record<string, string> = {
  rsquo: '’', lsquo: '‘', rdquo: '”', ldquo: '“', ndash: '–', mdash: '—', sect: '§', hellip: '…',
};

export function stripDossierHtml(html: string): string {
  return html
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&(?:amp;)?#0*(\d{1,6});/g, (_, code: string) => String.fromCodePoint(Number(code)))
    .replace(/&(?:amp;)?(rsquo|lsquo|rdquo|ldquo|ndash|mdash|sect|hellip);/gi, (_, name: string) => TYPOGRAPHIC_ENTITIES[name.toLowerCase()])
    // Last, so "&amp;lt;" stays the text "&lt;" instead of turning into "<".
    .replace(/&amp;/gi, '&')
    .replace(/\s+/g, ' ')
    .trim();
}

function missingTableResult(tableName: string): DossierSliceResult {
  return {
    rows: [],
    totalRows: 0,
    sampled: false,
    coverage: { state: 'not_loaded', reason: `Table ${tableName} missing from live manifest.` },
  };
}

function failedReadResult(tableName: string, totalRows: number): DossierSliceResult {
  return {
    rows: [],
    totalRows,
    sampled: false,
    coverage: { state: 'failed', reason: `Could not read ${tableName} from the live catalog.` },
  };
}

/**
 * Reads up to `maxRows` rows of a table. Results are cached per data release by
 * `readBoundedParquetSlice`, so one profile never mixes rows from two releases.
 */
export async function readCachedDossierSlice(
  tableName: string,
  columns: string[],
  maxRows: number,
  fromTail = false
): Promise<DossierSliceResult> {
  const manifest = await getLiveManifest();
  const entry = manifest.byTableName[tableName];
  if (!entry?.url) return missingTableResult(tableName);
  const totalRows = entry.rowCount ?? 0;
  try {
    const slice = await readBoundedParquetSlice(
      manifest,
      tableName,
      columns,
      maxRows,
      Math.max(1500, maxRows),
      { fromHead: !fromTail }
    );
    return { rows: slice.rows, totalRows, sampled: slice.sampled, coverage: slice.coverage };
  } catch (err) {
    logDegradedRead('entityDossier', tableName, err);
    return failedReadResult(tableName, totalRows);
  }
}

/**
 * Reads every row of a small table, so counts taken from it are true totals. Small is a matter of
 * download size: a table can be large with few rows.
 */
export async function readWholeDossierTable(
  tableName: string,
  columns: string[],
  maxBytes = MAX_FULL_TABLE_BYTES
): Promise<DossierSliceResult> {
  const manifest = await getLiveManifest();
  const entry = manifest.byTableName[tableName];
  if (!entry?.url) return missingTableResult(tableName);
  const totalRows = entry.rowCount ?? 0;
  try {
    if ((await columnBytes(manifest, tableName, columns)) > maxBytes) {
      return {
        rows: [],
        totalRows,
        sampled: false,
        coverage: { state: 'not_loaded', reason: 'This source is too large to check on this page.' },
      };
    }
    const { rows, coverage } = await readFullTableColumns(manifest, tableName, columns);
    return { rows, totalRows, sampled: false, coverage };
  } catch (err) {
    logDegradedRead('entityDossier', tableName, err);
    return failedReadResult(tableName, totalRows);
  }
}

/**
 * A profile must not say "not found" when its main source could not be read.
 * Throwing lets the route answer with a retryable error instead.
 */
export function requireReadableSource(slice: Pick<DossierSliceResult, 'coverage'>, sourceLabel: string): void {
  if (slice.coverage.state === 'failed' || slice.coverage.state === 'not_loaded') {
    throw new Error(`${sourceLabel} could not be read: ${slice.coverage.reason ?? 'unknown reason'}`);
  }
}

/** The entries of a list column, or none when the row has no list. */
export function listOf<T>(value: unknown): T[] {
  return Array.isArray(value) ? (value as (T | null | undefined)[]).filter((entry): entry is T => Boolean(entry)) : [];
}

/** Files each row under every key it has, so that a join does not search all rows again and again. */
export function groupRows(rows: RawDossierRow[], keysOf: (row: RawDossierRow) => Iterable<string>): Map<string, RawDossierRow[]> {
  const groups = new Map<string, RawDossierRow[]>();
  for (const row of rows) {
    for (const key of keysOf(row)) {
      const group = groups.get(key);
      if (group) group.push(row);
      else groups.set(key, [row]);
    }
  }
  return groups;
}
