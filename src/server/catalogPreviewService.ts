import { parquetMetadataAsync, asyncBufferFromUrl, parquetReadObjects } from 'hyparquet';
import { compressors } from 'hyparquet-compressors';
import type { CatalogTablePreviewResponse } from '../types/catalog.ts';
import { assertAllowedCatalogUrl, getLiveManifest } from './manifestService.ts';
import { buildCsvDocument } from '../utils/displayNormalization.ts';
import { TtlCache } from '../utils/ttlCache.ts';
import { logDegradedRead } from './logger.ts';

const PREVIEW_CACHE = new TtlCache<CatalogTablePreviewResponse>({
  ttlMs: 10 * 60 * 1000,
  maxEntries: 64,
});

function formatCellValue(v: unknown): string {
  if (v === null || v === undefined) return '';
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  if (typeof v === 'bigint') return v.toString();
  if (typeof v === 'object') {
    try {
      const s = JSON.stringify(v, (_key, val) =>
        typeof val === 'bigint' ? val.toString() : val
      );
      return s.length > 140 ? `${s.slice(0, 137)}...` : s;
    } catch (err) {
      logDegradedRead('catalogPreview', 'formatCellValue', err);
      return '';
    }
  }
  const s = String(v).replace(/\s+/g, ' ').trim();
  return s.length > 160 ? `${s.slice(0, 157)}...` : s;
}

/**
 * Fetches a bounded live preview (first 20 rows, up to 10 readable columns)
 * from any table in the SpicyGov manifest for the non-technical Data Drawer tab.
 *
 * Opens the resolved Parquet URL once via `asyncBufferFromUrl`, inspects its
 * schema metadata, and reads the requested row slice directly from that handle
 * so no redundant fallback Parquet read is ever issued.
 */
export async function getCatalogTablePreview(
  rawTableName: string,
  limit = 20
): Promise<CatalogTablePreviewResponse> {
  const cleanName = rawTableName
    .trim()
    .replace(/^[a-z0-9_-]+\./i, '')
    .replace(/-/g, '_')
    .toLowerCase();
  const safeLimit = Math.max(1, Math.min(50, limit));
  const cacheKey = `${cleanName}:${safeLimit}`;

  return PREVIEW_CACHE.getOrLoad(cacheKey, async () => {
    const manifest = await getLiveManifest();
    const entry =
      manifest.byTableName[cleanName] ||
      manifest.byTableName[rawTableName.trim()] ||
      Object.entries(manifest.byTableName).find(
        ([k]) => k.replace(/_/g, '') === cleanName.replace(/_/g, '')
      )?.[1];

    if (!entry) {
      return {
        tableName: rawTableName,
        rowCount: 0,
        columns: [],
        rows: [],
      };
    }

    assertAllowedCatalogUrl(entry.url);

    const file = await asyncBufferFromUrl({
      url: entry.url,
      byteLength: entry.byteLength,
    });
    const meta = await parquetMetadataAsync(file);

    // Pick top-level primitive columns, skipping bulky raw JSON / hash / internal locator columns
    const allCols = meta.schema
      .slice(1)
      .filter((s: { num_children?: number; name: string }) => !s.num_children && s.name !== 'element')
      .map((s: { name: string }) => s.name);

    const preferredCols = allCols.filter(
      (c) =>
        !/(?:_json$|_sha256$|_digest$|source_locator|raw_fields|raw_row|body_text|summary_html|page_reading|fragments)/i.test(
          c
        )
    );
    const selectedCols = (preferredCols.length > 0 ? preferredCols : allCols).slice(0, 10);

    const rawRows = (await parquetReadObjects({
      file,
      columns: selectedCols,
      rowStart: 0,
      rowEnd: safeLimit,
      compressors,
    })) as Record<string, unknown>[];

    const rows = rawRows.slice(0, safeLimit).map((r) => {
      const out: Record<string, string> = {};
      for (const col of selectedCols) {
        out[col] = formatCellValue(r[col]);
      }
      return out;
    });

    return {
      tableName: cleanName,
      rowCount: entry.rowCount,
      columns: selectedCols,
      rows,
      parquetUrl: entry.url,
    };
  });
}

export function previewToCsv(preview: CatalogTablePreviewResponse): string {
  return buildCsvDocument(
    preview.columns.map((c) => ({ key: c, label: c })),
    preview.rows
  );
}
