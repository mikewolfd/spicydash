import type { ArchetypeSpec } from '../../../data/archetypeRegistry.ts';
import type { EntityArchetypeId } from '../../../types/navigation.ts';
import type {
  GraphEdgeRecord,
  GraphNodeSummary,
  NotableTwoHopPath,
} from '../../../types/graph.ts';
import {
  cleanRoleDetail,
  normalizeDisplayName,
} from '../../../utils/displayNormalization.ts';
import {
  matchEntityGraphEdges,
  normalizeEntityMatchText,
} from '../../../utils/entityGraphMatching.ts';
import { formatNominationRecordLabel } from '../../../utils/federalAgencyProfile.ts';
import { resolveUltimateParent } from '../../../utils/graphKernel.ts';
import type { CommitteeEntry } from '../../directory.ts';
import { uniqueCommitteeByName } from '../../graph/graphIndexBuilders.ts';
import type { MultiCatalogDataCache, OrgEntityMeta } from '../../graph/graphTypes.ts';

type IndexedPersonRecord = NonNullable<
  ReturnType<MultiCatalogDataCache['people']['byId']['get']>
>;

export interface ResolvedEntityGraphRecord {
  key: string;
  resolvedOrg: OrgEntityMeta | undefined;
  exactCommittee: CommitteeEntry | undefined;
  committeeOrg: string | undefined;
  person: IndexedPersonRecord | undefined;
  resolvedPersonName: string | undefined;
  canonicalEntityId: string | undefined;
  totalEdgeCount: number;
  matchedEdges: GraphEdgeRecord[];
  matchedDirectly: boolean;
  relTypeBreakdown: Map<string, number>;
  currentCommitteeMembers: number;
  formerCommitteeMembers: number;
  parentOrg:
    | { id: string; name: string; subsidiaryCount: number; isSelfParent?: boolean }
    | undefined;
  conflictCount: number;
  nominationTitle: string | null;
  isRelTypeKey: boolean;
  isRinKey: boolean;
  isSamUeiKey: boolean;
  displayTitle: string;
  resolvedGraphNode: GraphNodeSummary | null;
  notableTwoHopPaths: NotableTwoHopPath[];
  isUnresolvedEntity: boolean;
}

export function resolveEntityGraphRecord(
  data: MultiCatalogDataCache,
  spec: ArchetypeSpec,
  archetype: EntityArchetypeId,
  key: string
): ResolvedEntityGraphRecord {
  const lowerKey = key.toLowerCase();
  const normKey = normalizeEntityMatchText(key);
  const isRelTypeKey = Boolean(data.relationshipCounts[key]);

  let resolvedOrg: OrgEntityMeta | undefined =
    data.orgMetaById.get(key) ??
    (() => {
      const extId =
        data.orgIdByExternalId.get(lowerKey) ??
        data.orgIdByExternalId.get(`cik:${lowerKey.padStart(10, '0')}`) ??
        data.committeeOrgIdByCode.get(lowerKey);
      return extId ? data.orgMetaById.get(extId) : undefined;
    })();

  const exactCommittee =
    archetype === 'congressional-committee' || resolvedOrg?.committeeSystemCode
      ? data.committees.lookup(key) ??
        data.committees.lookup(resolvedOrg?.committeeSystemCode ?? '') ??
        uniqueCommitteeByName(data.congressionalCommittees, normKey)
      : undefined;
  const committeeOrg =
    exactCommittee && data.committeeOrgIdByCode.get(exactCommittee.system_code.toLowerCase());
  if (committeeOrg) resolvedOrg = data.orgMetaById.get(committeeOrg);

  const person = data.people.byId.get(lowerKey) ?? data.people.byExternal.get(lowerKey);
  const resolvedPersonName = person?.name;
  const canonicalEntityId = resolvedOrg?.orgId ?? committeeOrg ?? person?.id;

  const rawAllMatchedEdges = canonicalEntityId
    ? data.edges.filter(
        (e) => e.subjectId === canonicalEntityId || e.objectId === canonicalEntityId
      )
    : exactCommittee
      ? []
      : matchEntityGraphEdges(data.edges, key, { isRelTypeKey, maxRows: 500 });

  const sortedMatchedEdges = [...rawAllMatchedEdges].sort((a, b) => {
    const curDiff = Number(Boolean(b.isCurrent)) - Number(Boolean(a.isCurrent));
    if (curDiff !== 0) return curDiff;
    const dateCmp = (b.validFrom || '').localeCompare(a.validFrom || '');
    if (dateCmp !== 0) return dateCmp;
    return a.subjectLabel.localeCompare(b.subjectLabel);
  });

  const totalEdgeCount = sortedMatchedEdges.length;
  const matchedEdges = sortedMatchedEdges.slice(0, 250).map((e) => ({
    ...e,
    subjectKind:
      formatNominationRecordLabel(e.subjectId) ||
      formatNominationRecordLabel(e.subjectLabel)
        ? 'nomination'
        : e.subjectKind,
    objectKind:
      formatNominationRecordLabel(e.objectId) ||
      formatNominationRecordLabel(e.objectLabel)
        ? 'nomination'
        : e.objectKind,
    subjectLabel: normalizeDisplayName(
      formatNominationRecordLabel(e.subjectLabel) ?? e.subjectLabel
    ),
    objectLabel: normalizeDisplayName(
      formatNominationRecordLabel(e.objectLabel) ?? e.objectLabel
    ),
    roleDetail: cleanRoleDetail(e.roleDetail),
  }));

  const matchedDirectly = totalEdgeCount > 0;
  const relTypeBreakdown = new Map<string, number>();
  let currentCommitteeMembers = 0;
  let formerCommitteeMembers = 0;
  for (const e of sortedMatchedEdges) {
    relTypeBreakdown.set(
      e.relationshipType,
      (relTypeBreakdown.get(e.relationshipType) ?? 0) + 1
    );
    if (e.relationshipType === 'committee_member') {
      if (e.isCurrent) currentCommitteeMembers += 1;
      else formerCommitteeMembers += 1;
    }
  }

  let parentOrg:
    | { id: string; name: string; subsidiaryCount: number; isSelfParent?: boolean }
    | undefined;
  if (spec.supportsParentRollup && matchedDirectly) {
    const directSubject =
      canonicalEntityId ||
      matchedEdges.find(
        (e) =>
          e.subjectId.toLowerCase() === lowerKey ||
          normalizeEntityMatchText(e.subjectLabel) === normKey
      )?.subjectId ||
      key;
    const parentInfo = resolveUltimateParent(directSubject, data.edges);
    const hasHierarchy =
      parentInfo.subsidiaryIds.length > 0 || parentInfo.parentId !== directSubject;
    if (hasHierarchy) {
      parentOrg = {
        id: parentInfo.parentId,
        name: parentInfo.parentName,
        subsidiaryCount: parentInfo.subsidiaryIds.length,
        isSelfParent: parentInfo.parentId === directSubject,
      };
    }
  }

  const conflictCount = sortedMatchedEdges.filter((e) => e.conflict).length;

  const matchedNodeLabel = (() => {
    const targetId = (canonicalEntityId || key).toLowerCase();
    for (const e of matchedEdges) {
      if (e.subjectId.toLowerCase() === targetId && e.subjectLabel) return e.subjectLabel;
      if (e.objectId.toLowerCase() === targetId && e.objectLabel) return e.objectLabel;
    }
    return undefined;
  })();

  const nominationTitle = formatNominationRecordLabel(key);
  const isRinKey = /^\d{4}-[A-Z]{2}\d{2}$/i.test(key);
  const isSamUeiKey =
    /^[A-Z0-9]{12}$/.test(key) &&
    /[A-Z]/.test(key) &&
    /\d/.test(key) &&
    (Boolean(resolvedOrg?.uei) ||
      matchedEdges.some((e) => e.key.toLowerCase().includes(`sam:${lowerKey}`)));

  const displayTitle = isRelTypeKey
    ? spec.sampleLabel
    : nominationTitle
      ? nominationTitle
      : isRinKey
        ? `Federal rulemaking RIN ${key.toUpperCase()}`
        : exactCommittee
          ? exactCommittee.name
          : resolvedOrg?.canonicalName
            ? resolvedOrg.canonicalName
            : resolvedPersonName
              ? resolvedPersonName
              : matchedNodeLabel ?? key;

  const resolvedGraphNode = matchedDirectly
    ? data.csrIndex.resolveNode(canonicalEntityId || key)
    : null;
  const notableTwoHopPaths = resolvedGraphNode
    ? data.csrIndex.getNotableTwoHopConnections(resolvedGraphNode.id, 6)
    : [];

  const isUnresolvedEntity =
    !resolvedOrg &&
    !exactCommittee &&
    !resolvedPersonName &&
    !matchedDirectly &&
    !isRelTypeKey &&
    !isRinKey &&
    !nominationTitle &&
    !isSamUeiKey;

  return {
    key,
    resolvedOrg,
    exactCommittee,
    committeeOrg,
    person,
    resolvedPersonName,
    canonicalEntityId,
    totalEdgeCount,
    matchedEdges,
    matchedDirectly,
    relTypeBreakdown,
    currentCommitteeMembers,
    formerCommitteeMembers,
    parentOrg,
    conflictCount,
    nominationTitle,
    isRelTypeKey,
    isRinKey,
    isSamUeiKey,
    displayTitle,
    resolvedGraphNode,
    notableTwoHopPaths,
    isUnresolvedEntity,
  };
}
