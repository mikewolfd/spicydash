import { asyncBufferFromUrl, parquetMetadataAsync, parquetSchema } from 'hyparquet';
import { REFSPEC_POINTER_URL, SPICYENTITIES_POINTER_URL, SPICYGOV_POINTER_URL } from '../src/config/catalogUrls.ts';
import { getCatalogManifest } from '../src/server/manifestService.ts';
import { fetchLiveCatalogGraph } from '../src/utils/ddkBridge.ts';
import { resilientParquetFetch } from '../src/utils/parquetRangeReader.ts';
for (const [cat, url] of [['spicygov', SPICYGOV_POINTER_URL], ['spicyentities', SPICYENTITIES_POINTER_URL], ['refspec', REFSPEC_POINTER_URL]] as const) {
  const m = await getCatalogManifest(url);
  const tables = Object.entries(m.byTableName);
  for (let i = 0; i < tables.length; i += 12) {
    await Promise.all(tables.slice(i, i + 12).map(async ([t, meta]) => {
      let cols = '?', dates = '';
      try {
        const file = (meta.parts?.length ? meta.parts : [meta]).at(-1)!;
        const f = await asyncBufferFromUrl({ url: file.url!, fetch: resilientParquetFetch as typeof fetch });
        const md = await parquetMetadataAsync(f);
        cols = parquetSchema(md).children.map((c) => c.element.name).join(',');
      } catch (e) { cols = `ERR ${String(e).slice(0, 80)}`; }
      console.log(`TABLE ${cat}|${t}|${meta.rowCount}|${cols}|${dates}`);
    }));
  }
}
const g = await fetchLiveCatalogGraph();
for (const r of g.relationships) console.log(`REL ${r.sourceTable}(${r.sourceFields})|${r.targetTable}(${r.targetFields})|${r.resolution}|${r.meaning.slice(0, 160).replaceAll('\n', ' ')}`);
process.exit(0);
