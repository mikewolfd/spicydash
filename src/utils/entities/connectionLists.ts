/** Sorts a name's connections into the lists of its page, for the build's files and for live reads alike. */
import { relationshipGroupOf } from '../../data/connectionGroups.ts';
import { OWNERSHIP_CHILD_TO_PARENT, OWNERSHIP_PARENT_TO_CHILD } from '../../data/spicyEntitiesMeta.ts';
import type { DossierList, DossierOwnershipEdge, DossierRelationship, EntityDossier } from '../../types/spicyEntities.ts';
import { classifyRelationshipFamily } from './graphCore.ts';
import { entityKindFromId } from './transport.ts';

export type ConnectionLists = Pick<EntityDossier, 'ownershipTree' | 'relationships' | 'totals' | 'hidden'>;

type ListedConnection = Omit<DossierRelationship, 'family' | 'counterpartyKind'> &
  Partial<Pick<DossierRelationship, 'counterpartyKind'>>;

export const emptyConnectionLists = (): ConnectionLists => ({
  ownershipTree: { parents: [], subsidiaries: [] },
  relationships: {},
  totals: {},
  hidden: {},
});

export function listOfConnection(relType: string, direction: 'outgoing' | 'incoming'): DossierList {
  const type = relType.trim().toLowerCase();
  if (OWNERSHIP_CHILD_TO_PARENT.has(type)) return direction === 'outgoing' ? 'parents' : 'subsidiaries';
  if (OWNERSHIP_PARENT_TO_CHILD.has(type)) return direction === 'incoming' ? 'parents' : 'subsidiaries';
  return relationshipGroupOf(type)?.id ?? 'other';
}

export function countConnections(counts: ConnectionLists['totals'], list: DossierList, more: number): void {
  if (more > 0) counts[list] = (counts[list] ?? 0) + more;
}

export function addConnection(
  { ownershipTree, relationships }: ConnectionLists,
  list: DossierList,
  { counterpartyId, counterpartyName, counterpartyKind, assertedBy, ...shared }: ListedConnection
): void {
  if (list === 'parents' || list === 'subsidiaries') {
    const edge: DossierOwnershipEdge = { ...shared, entityId: counterpartyId, canonicalName: counterpartyName };
    ownershipTree[list].push(edge);
    return;
  }
  (relationships[list] ??= []).push({
    ...shared,
    family: classifyRelationshipFamily(shared.relationshipType),
    counterpartyId,
    counterpartyName,
    counterpartyKind: counterpartyKind ?? entityKindFromId(counterpartyId),
    assertedBy,
  });
}
