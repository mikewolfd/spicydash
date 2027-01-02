import type { LiveArchetypeDossier } from '../../../types/entities.ts';
import { findAgencyRecord } from '../../../utils/federalAgencyMatching.ts';
import { agencyFileOf, loadSiteFile } from '../../../utils/siteData.ts';
import { archetypeForOrgKind } from '../../graph/graphIndexBuilders.ts';
import type { RefspecAgencyRow } from '../../graph/graphTypes.ts';
import type { RecordDirectory } from '../../graph/recordDirectory.ts';
import {
  buildNotFoundDossier,
  type ArchetypeDossierBuilder,
  type ArchetypeDossierContext,
} from '../dossierContext.ts';

/**
 * Resolves a federal agency key (canonical URN, slug, acronym, name, or `org:...` graph ID)
 * to a RefSpec agency row via `agencyByOrg`, direct lookup, or `orgMetaById` name/alias fallback.
 */
export function resolveAgencyRecordForKey(
  data: Pick<RecordDirectory, 'agencies' | 'agencyByOrg' | 'orgMetaById' | 'names'>,
  key: string
): RefspecAgencyRow | undefined {
  const cleanKey = key.trim();
  if (!cleanKey) return undefined;
  const lowerKey = cleanKey.toLowerCase();
  const direct =
    data.agencyByOrg.get(cleanKey) ??
    data.agencyByOrg.get(lowerKey) ??
    findAgencyRecord(data.agencies, cleanKey);
  if (direct) return direct;

  const org = data.orgMetaById.get(cleanKey) ?? data.orgMetaById.get(lowerKey);
  if (!org) return undefined;

  const byCanonical = findAgencyRecord(data.agencies, org.canonicalName);
  if (byCanonical) return byCanonical;

  const aliases = data.names.byId.get(org.orgId) ?? [];
  for (const alias of aliases) {
    const matched = findAgencyRecord(data.agencies, alias.label);
    if (matched) return matched;
  }
  return undefined;
}

/** CI writes agency profiles: each one needs the whole archives of rules, reports and orders. */
export async function loadAgencyDossier(
  ctx: ArchetypeDossierContext,
  fallbackGraphBuilder?: ArchetypeDossierBuilder
): Promise<LiveArchetypeDossier> {
  const { spec, key, rollupMode, data } = ctx;
  const agency = resolveAgencyRecordForKey(data, key);
  if (agency) {
    return loadSiteFile(agencyFileOf(agency.resource_iri));
  }

  // Federal sub-agencies / components (such as CISA) may exist as `org:...` records in the
  // entity graph without a Federal Register agency row; render their graph dossier instead of 404.
  const org = data.orgMetaById.get(key) ?? data.orgMetaById.get(key.toLowerCase());
  if (fallbackGraphBuilder && org && archetypeForOrgKind(org.orgKind) === 'federal-agency') {
    return fallbackGraphBuilder(ctx);
  }

  return buildNotFoundDossier(spec, key, rollupMode);
}
