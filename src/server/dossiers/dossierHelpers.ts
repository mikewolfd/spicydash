import type { ArchetypeSpec } from '../../data/archetypeRegistry.ts';
import type { CoverageState } from '../../types/coverage.ts';
import type { RollupMode } from '../../types/navigation.ts';
import type { LiveArchetypeDossier } from '../../types/entities.ts';
import { TtlCache } from '../../utils/ttlCache.ts';
import { readBoundedParquetSlice } from '../core/parquetSlice.ts';
import { logDegradedRead } from '../logger.ts';
import { getLiveManifest } from '../manifestService.ts';

export type RawDossierRow = Record<string, unknown>;

export interface DossierSliceResult {
  rows: RawDossierRow[];
  totalRows: number;
  sampled: boolean;
  coverage: CoverageState;
}

export const SPECIALIZED_ARCHETYPE_IDS = [
  'member-of-congress',
  'federal-judge',
  'healthcare-provider',
  'nonprofit-527',
  'hospital-research',
  'foreign-principal',
  'bill-diff',
  'court-case',
  'hearing-video',
  'place-district',
  'federal-rule',
] as const;

export type SpecializedArchetypeId = (typeof SPECIALIZED_ARCHETYPE_IDS)[number];

export type SpecializedDossierBuilder = (
  spec: ArchetypeSpec,
  key: string,
  rollupMode: RollupMode
) => Promise<LiveArchetypeDossier | null>;

const DOSSIER_SLICE_CACHE = new TtlCache<DossierSliceResult>({
  ttlMs: 10 * 60 * 1000,
  maxEntries: 80,
});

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

export function stripDossierHtml(html: string): string {
  return html
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

export async function readCachedDossierSlice(
  tableName: string,
  columns: string[],
  maxRows: number,
  fromTail = false
): Promise<DossierSliceResult> {
  const cacheKey = `${tableName}:${columns.join(',')}:${maxRows}:${fromTail ? 'tail' : 'head'}`;
  const cached = DOSSIER_SLICE_CACHE.get(cacheKey);
  if (cached) {
    return cached;
  }
  const manifest = await getLiveManifest();
  const entry = manifest.byTableName[tableName];
  if (!entry?.url) {
    return {
      rows: [],
      totalRows: 0,
      sampled: false,
      coverage: { state: 'not_loaded', reason: `Table ${tableName} missing from live manifest.` },
    };
  }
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
    const result: DossierSliceResult = {
      rows: slice.rows,
      totalRows,
      sampled: slice.sampled,
      coverage: slice.coverage,
    };
    DOSSIER_SLICE_CACHE.set(cacheKey, result);
    return result;
  } catch (err) {
    logDegradedRead('entityDossier', tableName, err);
    return {
      rows: [],
      totalRows,
      sampled: false,
      coverage: { state: 'failed', reason: `Could not read ${tableName} from the live catalog.` },
    };
  }
}
