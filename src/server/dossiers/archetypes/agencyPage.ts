import type { LiveArchetypeDossier } from '../../../types/entities.ts';
import { findAgencyRecord } from '../../../utils/federalAgencyMatching.ts';
import { agencyFileOf, loadSiteFile } from '../../../utils/siteData.ts';
import { buildNotFoundDossier, type ArchetypeDossierContext } from '../dossierContext.ts';

/** CI writes agency profiles: each one needs the whole archives of rules, reports and orders. */
export async function loadAgencyDossier({
  spec,
  key,
  rollupMode,
  data,
}: ArchetypeDossierContext): Promise<LiveArchetypeDossier> {
  const agency = data.agencyByOrg.get(key.toLowerCase()) ?? findAgencyRecord(data.agencies, key);
  return agency ? loadSiteFile(agencyFileOf(agency.resource_iri)) : buildNotFoundDossier(spec, key, rollupMode);
}
