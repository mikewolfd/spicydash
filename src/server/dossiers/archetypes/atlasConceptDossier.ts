import type { LiveArchetypeDossier } from '../../../types/entities.ts';
import { buildOfficialTermDossier } from '../../topics.ts';
import {
  buildNotFoundDossier,
  type ArchetypeDossierContext,
} from '../dossierContext.ts';
import { buildPartDDrugDossier } from './partDDrugDossier.ts';

export async function buildAtlasConceptDossier(
  ctx: ArchetypeDossierContext
): Promise<LiveArchetypeDossier> {
  const { spec, key, rollupMode, data } = ctx;
  const entries = data.atlas.exact(key);
  if (entries.length > 0) {
    return buildOfficialTermDossier(entries, rollupMode, data.topicSlugFor(key));
  }
  const drug = await buildPartDDrugDossier(spec, key, rollupMode);
  return drug ?? buildNotFoundDossier(spec, key, rollupMode);
}
