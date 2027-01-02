/** Sorts a name's connections into the lists of its page, for the build's files and for live reads alike. */
import { relationshipGroupOf } from '../../data/connectionGroups.ts';
import { OWNERSHIP_CHILD_TO_PARENT, OWNERSHIP_PARENT_TO_CHILD } from '../../data/spicyEntitiesMeta.ts';
import type { DossierList, DossierOwnershipEdge, DossierRelationship, EntityDossier } from '../../types/spicyEntities.ts';
import { classifyRelationshipFamily } from './graphCore.ts';
import { entityKindFromId } from './transport.ts';

export type ConnectionLists = Pick<EntityDossier, 'ownershipTree' | 'relationships' | 'totals' | 'hidden' | 'undated' | 'ended' | 'hasDisputedOwnership'>;

type ListedConnection = Omit<DossierRelationship, 'family' | 'counterpartyKind'> &
  Partial<Pick<DossierRelationship, 'counterpartyKind'>>;

export const emptyConnectionLists = (): ConnectionLists => ({
  ownershipTree: { parents: [], subsidiaries: [] },
  relationships: {},
  totals: {},
  hidden: {},
  undated: {},
  ended: {},
});

export function listOfConnection(relType: string, direction: 'outgoing' | 'incoming'): DossierList {
  const type = relType.trim().toLowerCase();
  const group = relationshipGroupOf(type);
  // Keep Schedule R nonprofit ties and EPA TRI facilities out of corporate parents/subsidiaries
  // while preserving the canonical 14-predicate schema_contract.v1.json set in spicyEntitiesMeta.ts.
  if (group?.id === 'schedule_r_related' || group?.id === 'epa_facilities') return group.id;
  if (OWNERSHIP_CHILD_TO_PARENT.has(type)) return direction === 'outgoing' ? 'parents' : 'subsidiaries';
  if (OWNERSHIP_PARENT_TO_CHILD.has(type)) return direction === 'incoming' ? 'parents' : 'subsidiaries';
  return group?.id ?? 'other';
}

export function countConnections(counts: ConnectionLists['totals'], list: DossierList, more: number): void {
  if (more > 0) counts[list] = (counts[list] ?? 0) + more;
}

/**
 * Some filings give the same company as both the owner and the subsidiary of a name. One of the two is
 * wrong, and the records do not say which, so neither is stated as a fact: both go to the other
 * ownership ties, marked as sources that disagree.
 */
export function setAsideOwnershipConflicts(lists: ConnectionLists): void {
  const { ownershipTree, totals, hidden } = lists;
  const period = ({ entityId, isCurrent }: DossierOwnershipEdge): string => `${entityId}|${isCurrent}`;
  const owners = new Set(ownershipTree.parents.map(period));
  const inBoth = new Set(ownershipTree.subsidiaries.map(period).filter((key) => owners.has(key)));
  if (inBoth.size === 0) return;
  lists.hasDisputedOwnership = true;
  // A list with nothing current shows its past ties, which are counted as hidden.
  const wasPast = { parents: !totals.parents, subsidiaries: !totals.subsidiaries };
  const disputed = (['parents', 'subsidiaries'] as const).flatMap((list) => {
    const taken = ownershipTree[list].filter((edge) => inBoth.has(period(edge)));
    ownershipTree[list] = ownershipTree[list].filter((edge) => !inBoth.has(period(edge)));
    const counts = wasPast[list] ? hidden : totals;
    counts[list] = Math.max(0, (counts[list] ?? 0) - taken.length);
    return taken.map((edge) => ({ edge, isPast: wasPast[list] }));
  });
  const isShown = disputed.filter(({ isPast }) => !isPast);
  // The other ties showed past ones only while there was nothing else.
  if (isShown.length > 0 && !totals.ownership) lists.relationships.ownership = [];
  countConnections(totals, 'ownership', isShown.length);
  countConnections(hidden, 'ownership', disputed.length - isShown.length);
  for (const { edge } of totals.ownership ? isShown : disputed) {
    const { entityId, canonicalName, ...shared } = edge;
    addConnection(lists, 'ownership', {
      ...shared,
      conflict: true,
      counterpartyId: entityId,
      counterpartyName: canonicalName,
      assertedBy: edge.assertedBy ?? null,
    });
  }
}

export function addConnection(
  { ownershipTree, relationships }: ConnectionLists,
  list: DossierList,
  { counterpartyId, counterpartyName, counterpartyKind, assertedBy, ...shared }: ListedConnection
): void {
  if (list === 'parents' || list === 'subsidiaries') {
    const edge: DossierOwnershipEdge = {
      ...shared,
      entityId: counterpartyId,
      canonicalName: counterpartyName,
      ...(assertedBy !== undefined ? { assertedBy } : {}),
    };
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
