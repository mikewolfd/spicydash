/** Every relationship of one record, for the connections list of its page. */
import type { EntityArchetypeId } from '../../types/navigation.ts';
import { edgesOfRecord } from '../../utils/edgeLookup.ts';
import { normalizeEntityMatchText } from '../../utils/entityGraphMatching.ts';
import { findAgencyRecord } from '../../utils/federalAgencyMatching.ts';
import type { EntityRelationshipSet } from '../../utils/relationshipPages.ts';
import { withJudgeStatus } from '../dossiers/archetypes/courtJudgeStatus.ts';
import { resolveExactEntityId } from '../dossiers/exactEntityIds.ts';
import { loadDirectory } from './directoryReader.ts';
import { profileDestinations, uniqueCommitteeByName } from './graphIndexBuilders.ts';
import type { RecordDirectory } from './recordDirectory.ts';

/**
 * The directory record a page is about. An official ID is read by the record type's own numbering
 * systems, because one number can be a judge in one system and a company in another.
 */
export function resolveRelationshipOwner(
  data: RecordDirectory,
  archetype: EntityArchetypeId,
  key: string
): { canonicalId?: string; entityTitle: string } {
  if (archetype === 'federal-agency' || data.agencyByOrg.has(key)) {
    const agency = data.agencyByOrg.get(key) ?? findAgencyRecord(data.agencies, key);
    if (agency) {
      return { canonicalId: data.agencyOrg.get(agency.resource_iri), entityTitle: agency.name };
    }
  }
  if (archetype === 'congressional-committee') {
    const committee =
      data.committees.lookup(key) ??
      uniqueCommitteeByName(data.congressionalCommittees, normalizeEntityMatchText(key));
    if (committee) {
      return {
        canonicalId: data.committeeOrgIdByCode.get(committee.system_code.toLowerCase()),
        entityTitle: committee.name,
      };
    }
  }
  const node = data.csrIndex.getNodeById(key);
  const id =
    node?.id ??
    (data.orgMetaById.has(key) ? key : undefined) ??
    data.people.byId.get(key.toLowerCase())?.id ??
    resolveExactEntityId(data, archetype, key) ??
    undefined;
  if (!id) return { canonicalId: undefined, entityTitle: key };
  return {
    canonicalId: id,
    entityTitle:
      data.people.byId.get(id)?.name ?? data.orgMetaById.get(id)?.canonicalName ?? node?.label ?? key,
  };
}

export async function getEntityRelationshipSet(
  archetype: EntityArchetypeId,
  rawKey: string
): Promise<EntityRelationshipSet> {
  const key = rawKey.trim().slice(0, 1024);
  const data = await loadDirectory({ about: [key] });
  const { canonicalId, entityTitle } = resolveRelationshipOwner(data, archetype, key);

  const edges = canonicalId ? await withJudgeStatus(edgesOfRecord(data.edges, canonicalId)) : [];
  const ids = new Set(edges.flatMap((e) => [e.subjectId, e.objectId]));
  return {
    canonicalId,
    entityTitle,
    edges,
    degrees: Object.fromEntries([...ids].map((id) => [id, data.csrIndex.getNodeById(id)?.degree ?? 0])),
    destinations: profileDestinations(data, edges),
  };
}
