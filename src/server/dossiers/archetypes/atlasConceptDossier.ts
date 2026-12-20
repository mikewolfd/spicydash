import type { LiveArchetypeDossier } from '../../../types/entities.ts';
import { asRawString as str } from '../../../utils/civicPrimitives.ts';
import { normalizeDisplayName } from '../../../utils/displayNormalization.ts';
import { readBoundedParquetSlice } from '../../core/parquetSlice.ts';
import { readParquetFromUrl } from '../../graph/parquetLoaders.ts';
import { logDegradedRead } from '../../logger.ts';
import { getLiveManifest } from '../../manifestService.ts';
import { topicProfile, type Bill } from '../../topics.ts';
import {
  buildNotFoundDossier,
  type ArchetypeDossierContext,
} from '../dossierContext.ts';

export async function buildAtlasConceptDossier(
  ctx: ArchetypeDossierContext
): Promise<LiveArchetypeDossier> {
  const { spec, key, rollupMode, data } = ctx;
  const entries = data.atlas.exact(key);
  if (!entries.length) {
    return buildNotFoundDossier(spec, key, rollupMode);
  }
  return topicProfile(
    entries,
    rollupMode,
    async () => {
      const source = data.billSubjects;
      if (!source) return [];
      data.bills ??= readParquetFromUrl(source.url, ['bill_id', 'subjects'], 'bill_subjects')
        .then((rows) => (rows.length === source.rowCount ? (rows as Bill[]) : []));
      const bills = await data.bills;
      if (!bills.length) data.bills = undefined;
      return bills;
    },
    async (billIds) => {
      const metaMap = new Map<
        string,
        { title?: string; sponsor?: string; latestActionDate?: string; latestActionText?: string }
      >();
      if (!billIds.length) return metaMap;
      try {
        const manifest = await getLiveManifest();
        const { rows } = await readBoundedParquetSlice(
          manifest,
          'congress_bills',
          ['bill_id', 'title', 'sponsor_full_name', 'latest_action_date', 'latest_action_text'],
          12000,
          15000,
          { fromHead: true }
        );
        const wanted = new Set(billIds.map((id) => id.toLowerCase()));
        for (const r of rows) {
          const bid = str(r.bill_id);
          if (!bid || !wanted.has(bid.toLowerCase())) continue;
          metaMap.set(bid, {
            title: str(r.title) || undefined,
            sponsor: str(r.sponsor_full_name)
              ? normalizeDisplayName(str(r.sponsor_full_name))
              : undefined,
            latestActionDate: str(r.latest_action_date).slice(0, 10) || undefined,
            latestActionText: str(r.latest_action_text) || undefined,
          });
        }
      } catch (err) {
        logDegradedRead('multiCatalog', 'congress_bills_topic_meta', err);
      }
      return metaMap;
    }
  );
}
