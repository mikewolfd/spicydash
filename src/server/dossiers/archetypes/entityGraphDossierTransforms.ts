import type { LiveArchetypeDossier } from '../../../types/entities.ts';
import { truncateText } from '../../../utils/civicPrimitives.ts';
import { formatRelationshipLabel } from '../../../utils/formatters.ts';
import { composeOfficialSourceLink } from '../../../utils/officialUrlComposer.ts';
import { formatEdgeDates } from '../../../utils/relationshipGrouping.ts';
import type { Name } from '../../directory.ts';
import { formatOrgKindLabel } from '../../graph/graphIndexBuilders.ts';
import type { MultiCatalogDataCache } from '../../graph/graphTypes.ts';
import type { ResolvedEntityGraphRecord } from './entityGraphResolver.ts';

export function buildEntityGraphLinksAndIdentifiers(
  data: MultiCatalogDataCache,
  resolved: ResolvedEntityGraphRecord
): {
  externalLinks: { label: string; url: string }[];
  identifiers: LiveArchetypeDossier['identifiers'];
} {
  const { key, resolvedOrg, exactCommittee, person, nominationTitle, isRinKey, isSamUeiKey } =
    resolved;

  const externalLinks: { label: string; url: string }[] = [];
  const directOfficial = composeOfficialSourceLink(
    key,
    isRinKey ? 'rin' : nominationTitle ? 'nomination' : undefined
  );
  if (directOfficial) {
    externalLinks.push({ label: directOfficial.label, url: directOfficial.url });
  }
  if (resolvedOrg?.secCik) {
    const secLink = composeOfficialSourceLink(resolvedOrg.secCik, 'cik');
    if (secLink && !externalLinks.some((l) => l.url === secLink.url)) {
      externalLinks.push({ label: secLink.label, url: secLink.url });
    }
  }
  if (resolvedOrg?.fecCommitteeId) {
    const fecLink = composeOfficialSourceLink(resolvedOrg.fecCommitteeId, 'fec');
    if (fecLink && !externalLinks.some((l) => l.url === fecLink.url)) {
      externalLinks.push({ label: fecLink.label, url: fecLink.url });
    }
  }
  if (resolvedOrg?.uei) {
    const samLink = composeOfficialSourceLink(resolvedOrg.uei, 'sam uei');
    if (samLink && !externalLinks.some((l) => l.url === samLink.url)) {
      externalLinks.push({ label: samLink.label, url: samLink.url });
    }
  }
  if (
    exactCommittee?.is_current &&
    exactCommittee.website &&
    /^https?:\/\//i.test(exactCommittee.website)
  ) {
    externalLinks.push({ label: 'Official committee website', url: exactCommittee.website });
  }

  const identifiers: LiveArchetypeDossier['identifiers'] = [];
  if (isRinKey) {
    identifiers.push({
      label: 'Rule RIN',
      value: key.toUpperCase(),
      system: 'federal_register',
      href: directOfficial?.url,
    });
  } else if (nominationTitle) {
    identifiers.push({
      label: 'Nomination ID',
      value: key.toUpperCase(),
      system: 'congress_gov',
      href: directOfficial?.url,
    });
  } else if (exactCommittee) {
    identifiers.push({
      label: 'Committee code',
      value: exactCommittee.system_code.toUpperCase(),
      system: 'plain',
    });
    const parent = data.committees.lookup(exactCommittee.parentCode);
    if (parent) {
      identifiers.push({
        label: 'Parent committee',
        value: `${parent.name} (${parent.system_code.toUpperCase()})`,
        system: 'plain',
      });
    }
    if (exactCommittee.chamber) {
      identifiers.push({
        label: 'Chamber',
        value:
          exactCommittee.chamber.charAt(0).toUpperCase() + exactCommittee.chamber.slice(1),
        system: 'plain',
      });
    }
    identifiers.push({
      label: 'Status',
      value: exactCommittee.is_current ? 'Active committee' : 'Historical committee',
      system: 'plain',
    });
  } else if (resolvedOrg) {
    if (resolvedOrg.secCik) {
      const secLink = composeOfficialSourceLink(resolvedOrg.secCik, 'cik');
      identifiers.push({
        label: 'SEC CIK',
        value: resolvedOrg.secCik,
        system: 'sec_cik',
        href: secLink?.url,
      });
    }
    if (resolvedOrg.fecCommitteeId) {
      const fecLink = composeOfficialSourceLink(resolvedOrg.fecCommitteeId, 'fec');
      identifiers.push({
        label: 'FEC committee ID',
        value: resolvedOrg.fecCommitteeId,
        system: 'fec_committee',
        href: fecLink?.url,
      });
    }
    if (resolvedOrg.uei) {
      const samLink = composeOfficialSourceLink(resolvedOrg.uei, 'sam uei');
      identifiers.push({
        label: 'SAM.gov UEI',
        value: resolvedOrg.uei,
        system: 'sam_uei',
        href: samLink?.url,
      });
    }
    if (resolvedOrg.ein) {
      const einLink = composeOfficialSourceLink(resolvedOrg.ein, 'ein');
      identifiers.push({
        label: 'IRS EIN',
        value: resolvedOrg.ein,
        system: 'ein',
        href: einLink?.url,
      });
    }
    if (resolvedOrg.state) {
      identifiers.push({ label: 'State', value: resolvedOrg.state, system: 'plain' });
    }
  } else if (isSamUeiKey) {
    identifiers.push({
      label: 'SAM.gov UEI',
      value: key.toUpperCase(),
      system: 'sam_uei',
      href: directOfficial?.url,
    });
  } else if (!resolved.resolvedPersonName) {
    identifiers.push({ label: 'Subject query', value: key, system: 'plain' });
  }

  if (person?.bioguide) {
    identifiers.push({ label: 'Bioguide ID', value: person.bioguide, system: 'bioguide' });
  }
  if (person?.candidate) {
    identifiers.push({
      label: 'FEC candidate ID',
      value: person.candidate,
      system: 'fec_candidate',
    });
  }
  if (person) {
    identifiers.push({ label: 'As of', value: person.asOf, system: 'plain' });
  }

  return { externalLinks, identifiers };
}

export function buildEntityGraphSummaryAndStats(
  projectedAsOfDate: string | undefined,
  resolved: ResolvedEntityGraphRecord
): {
  plainSummary: string;
  stats: LiveArchetypeDossier['stats'];
} {
  const {
    key,
    isRinKey,
    totalEdgeCount,
    exactCommittee,
    resolvedOrg,
    person,
    displayTitle,
    conflictCount,
    canonicalEntityId,
    relTypeBreakdown,
    currentCommitteeMembers,
    formerCommitteeMembers,
    parentOrg,
  } = resolved;

  const committeeMemberTotal = relTypeBreakdown.get('committee_member') ?? 0;
  const formerOfficialTotal = relTypeBreakdown.get('former_official_of') ?? 0;
  const testifiedTotal = relTypeBreakdown.get('testified_representing') ?? 0;
  const ownerTotal = relTypeBreakdown.get('ten_percent_owner_of') ?? 0;
  const connectedOrgTotal = relTypeBreakdown.get('connected_organization') ?? 0;
  const projectedAsOfPhrase = projectedAsOfDate ? `as of ${projectedAsOfDate}` : '';
  const projectedAsOfScope = projectedAsOfDate
    ? `As of ${projectedAsOfDate}`
    : 'Exact linked-record match';

  const plainSummary = isRinKey
    ? `Federal rulemaking proceeding tracked under Regulation Identifier Number (RIN) ${key.toUpperCase()}.`
    : totalEdgeCount > 0 && exactCommittee
      ? `${displayTitle} (${exactCommittee.system_code.toUpperCase()}) has ${totalEdgeCount.toLocaleString('en-US')} linked ${totalEdgeCount === 1 ? 'record' : 'records'}${projectedAsOfPhrase ? ` (${projectedAsOfPhrase})` : ''}: ${committeeMemberTotal.toLocaleString('en-US')} committee ${committeeMemberTotal === 1 ? 'membership' : 'memberships'} (${currentCommitteeMembers} current, ${formerCommitteeMembers} former) and ${formerOfficialTotal.toLocaleString('en-US')} former official ${formerOfficialTotal === 1 ? 'record' : 'records'}.`
      : totalEdgeCount > 0 && resolvedOrg
        ? `${displayTitle} (${formatOrgKindLabel(resolvedOrg.orgKind)}${resolvedOrg.secCik ? `, SEC CIK ${resolvedOrg.secCik}` : resolvedOrg.fecCommitteeId ? `, FEC ${resolvedOrg.fecCommitteeId}` : ''}) has ${totalEdgeCount.toLocaleString('en-US')} linked ${totalEdgeCount === 1 ? 'record' : 'records'}${projectedAsOfPhrase ? ` (${projectedAsOfPhrase})` : ''}${conflictCount > 0 ? `, including ${conflictCount} source ${conflictCount === 1 ? 'disagreement' : 'disagreements'}` : ', with 0 source disagreements'}.`
        : totalEdgeCount > 0
          ? `${displayTitle} matches ${totalEdgeCount.toLocaleString('en-US')} direct relationship ${totalEdgeCount === 1 ? 'record' : 'records'}${projectedAsOfPhrase ? ` (${projectedAsOfPhrase})` : ''}.${conflictCount > 0 ? ` Two sources disagree about ${conflictCount} linked ${conflictCount === 1 ? 'record' : 'records'}.` : ''}`
          : resolvedOrg
            ? `${displayTitle} is listed as a ${formatOrgKindLabel(resolvedOrg.orgKind)}, and no other public records are linked to it. Same-name registrations in other federal systems (such as SEC, SAM.gov, or FEC) remain separate records.`
            : exactCommittee
              ? `${exactCommittee.is_current ? 'Active' : 'Historical'} ${exactCommittee.chamber ? `${exactCommittee.chamber.charAt(0).toUpperCase() + exactCommittee.chamber.slice(1)} ` : 'congressional '}committee (${exactCommittee.system_code.toUpperCase()}) recorded in the congressional committee directory with no direct relationship records matched.`
              : `No other public records are linked to "${displayTitle}" yet.`;

  const stats: LiveArchetypeDossier['stats'] = [];
  if (totalEdgeCount > 0) {
    stats.push({
      label: 'Linked records',
      value: totalEdgeCount.toLocaleString('en-US'),
      unit: totalEdgeCount === 1 ? 'record' : 'records',
      scopeNote: projectedAsOfScope,
      targetSectionId: 'profile-relationships',
      filterRole: 'all',
      plainNote: 'Direct relationship records tied to this record.',
      stafferNote: canonicalEntityId
        ? `projected_relationships exact ID ${canonicalEntityId}`
        : 'projected_relationships exact canonical ID matches.',
    });
    if (committeeMemberTotal > 0) {
      stats.push({
        label: person ? 'Current committee assignments' : 'Current members',
        value: currentCommitteeMembers.toLocaleString('en-US'),
        unit: person ? undefined : currentCommitteeMembers === 1 ? 'member' : 'members',
        scopeNote: `${committeeMemberTotal.toLocaleString('en-US')} total (${formerCommitteeMembers.toLocaleString('en-US')} former)${projectedAsOfPhrase ? ` · ${projectedAsOfPhrase}` : ''}`,
        targetSectionId: 'profile-relationships',
        filterRole: 'committee_member:current',
        plainNote: person
          ? 'Committee seats held on the record date.'
          : 'Members serving on the record date.',
        stafferNote: 'committee_member where is_current = true.',
      });
    }
    if (formerOfficialTotal > 0) {
      stats.push({
        label: 'Former officials',
        value: formerOfficialTotal.toLocaleString('en-US'),
        unit: formerOfficialTotal === 1 ? 'record' : 'records',
        scopeNote: projectedAsOfPhrase
          ? `LDA and former-official disclosures · ${projectedAsOfPhrase}`
          : 'LDA and former-official disclosures',
        targetSectionId: 'profile-relationships',
        filterRole: 'former_official_of',
        plainNote: 'Former staff or officials listing prior service here.',
        stafferNote: 'former_official_of edges.',
      });
    }
    if (testifiedTotal > 0) {
      stats.push({
        label: 'Congressional testimony',
        value: testifiedTotal.toLocaleString('en-US'),
        unit: testifiedTotal === 1 ? 'record' : 'records',
        scopeNote: projectedAsOfPhrase
          ? `Hearing witness appearances · ${projectedAsOfPhrase}`
          : 'Hearing witness appearances',
        targetSectionId: 'profile-relationships',
        filterRole: 'testified_representing',
        plainNote: 'Witness appearances representing this organization.',
        stafferNote: 'testified_representing edges.',
      });
    }
    if (ownerTotal > 0) {
      stats.push({
        label: '10% ownership filings',
        value: ownerTotal.toLocaleString('en-US'),
        unit: ownerTotal === 1 ? 'filing' : 'filings',
        scopeNote: projectedAsOfPhrase
          ? `SEC Form 4 / 13D links · ${projectedAsOfPhrase}`
          : 'SEC Form 4 / 13D ownership links',
        targetSectionId: 'profile-relationships',
        filterRole: 'ten_percent_owner_of',
        plainNote: 'Recorded 10% ownership links in SEC disclosures.',
        stafferNote: 'ten_percent_owner_of edges.',
      });
    }
    if (connectedOrgTotal > 0) {
      stats.push({
        label: 'Connected PACs',
        value: connectedOrgTotal.toLocaleString('en-US'),
        unit: connectedOrgTotal === 1 ? 'committee' : 'committees',
        scopeNote: projectedAsOfPhrase
          ? `FEC connected organizations · ${projectedAsOfPhrase}`
          : 'FEC connected organization links',
        targetSectionId: 'profile-relationships',
        filterRole: 'connected_organization',
        plainNote: 'Political action committees linked in FEC filings.',
        stafferNote: 'connected_organization edges.',
      });
    }
    if (conflictCount > 0) {
      stats.push({
        label: 'Source disagreements',
        value: conflictCount.toLocaleString('en-US'),
        unit: conflictCount === 1 ? 'row' : 'rows',
        scopeNote: 'Two sources disagree (not a finding of misconduct)',
        targetSectionId: 'profile-relationships',
        filterRole: 'conflict',
        plainNote: 'Records where two public sources disagree on a linked detail.',
        stafferNote: 'projected_relationships where conflict = true.',
      });
    }
    if (parentOrg) {
      stats.push({
        label: 'Corporate hierarchy',
        value: `${parentOrg.subsidiaryCount.toLocaleString('en-US')} linked`,
        unit: parentOrg.isSelfParent
          ? parentOrg.subsidiaryCount === 1
            ? 'subsidiary'
            : 'subsidiaries'
          : 'organizations',
        scopeNote: parentOrg.isSelfParent
          ? 'Ultimate parent entity'
          : `Ultimate parent: ${parentOrg.name}`,
        targetSectionId: 'profile-relationships',
        filterRole: parentOrg.isSelfParent ? 'subsidiary_of' : 'ultimate_parent',
        plainNote: 'Recorded parent and subsidiary links in federal disclosures.',
        stafferNote: 'ultimate_parent hierarchy edges.',
      });
    }
  }

  return { plainSummary, stats };
}

export function buildEntityGraphRelationshipsTable(
  resolved: ResolvedEntityGraphRecord
): LiveArchetypeDossier['tables'] {
  const { matchedEdges, totalEdgeCount, conflictCount } = resolved;
  if (matchedEdges.length === 0) return [];
  const edgeColumns: LiveArchetypeDossier['tables'][number]['columns'] = [
    { key: 'subject', label: 'Person or organization' },
    { key: 'relation', label: 'Relationship' },
    { key: 'object', label: 'Connected record' },
    { key: 'dates', label: 'Dates or status', mono: true },
    { key: 'detail', label: 'Role or source detail' },
    ...(conflictCount > 0 ? [{ key: 'flag', label: 'Data flag' }] : []),
  ];
  return [
    {
      id: 'archetype-edges',
      title: 'Public-record relationships',
      subtitle:
        'Direct roles, memberships, testimony, and institutional ties matched to this public record.',
      sourceTable: 'spicyentities.projected_relationships',
      totalMatches: totalEdgeCount,
      isSampled: totalEdgeCount > matchedEdges.length,
      scopeNote:
        totalEdgeCount > matchedEdges.length
          ? `Showing ${matchedEdges.length.toLocaleString('en-US')} of ${totalEdgeCount.toLocaleString('en-US')} exact relationship records (current and most recent first).`
          : `${totalEdgeCount.toLocaleString('en-US')} direct relationship ${totalEdgeCount === 1 ? 'record' : 'records'}${conflictCount === 0 ? ' · 0 data discrepancy flags' : ''}.`,
      columns: edgeColumns,
      rows: matchedEdges.map((e) => {
        const relLabel =
          e.relationshipType === 'committee_member'
            ? e.isCurrent
              ? 'Current committee member'
              : 'Former committee member'
            : formatRelationshipLabel(e.relationshipType);
        return {
          id: e.key,
          cells: {
            subject: e.subjectLabel,
            relation: relLabel,
            object: e.objectLabel,
            dates: formatEdgeDates(e, '—'),
            detail: e.roleDetail ? truncateText(e.roleDetail, 140, '…') : '-',
            ...(conflictCount > 0 ? { flag: e.conflict ? 'Source disagreement' : '-' } : {}),
          },
        };
      }),
    },
  ];
}

export function buildEntityGraphDdkTables(
  resolved: ResolvedEntityGraphRecord,
  otherNames: Name[] | undefined,
  extraEnrichmentDdk: LiveArchetypeDossier['ddkTables']
): LiveArchetypeDossier['ddkTables'] {
  const { exactCommittee, committeeOrg, person, resolvedOrg, canonicalEntityId, key } = resolved;
  const filterIdValue = (canonicalEntityId || key).replace(/'/g, '');
  return [
    ...(exactCommittee
      ? [
          {
            tableName: 'congressional-tech.committees',
            plainRole: 'Committee name, history, chamber, parent and current status',
            filterHint: '',
            whereSql: `system_code = '${exactCommittee.system_code.replaceAll("'", "''")}'`,
          },
        ]
      : []),
    ...(person
      ? [
          {
            tableName: 'spicyentities.person_crosswalk',
            plainRole: 'Person, role and public identifiers',
            filterHint: "person_id = '" + filterIdValue + "'",
          },
        ]
      : []),
    ...(person?.bioguide
      ? [
          {
            tableName: 'spicygov.members',
            plainRole: 'Published member names and nicknames',
            filterHint: "bioguide_id = '" + person.bioguide + "'",
          },
        ]
      : []),
    ...(person?.terms.length
      ? [
          {
            tableName: 'congressional-tech.members',
            plainRole: 'Published service terms by Bioguide ID',
            filterHint: "bioguide_id = '" + person.bioguide + "'",
          },
        ]
      : []),
    ...(otherNames?.length
      ? [
          {
            tableName: 'spicyentities.entity_labels',
            plainRole: 'Other names for this identifier',
            filterHint: "entity_id = '" + filterIdValue + "'",
          },
        ]
      : []),
    ...(!exactCommittee || committeeOrg
      ? [
          {
            tableName: 'spicyentities.projected_relationships',
            plainRole: 'Indexed relationship records across people, committees, and organizations',
            filterHint: `subject_entity_id = '${filterIdValue}' OR object_entity_id = '${filterIdValue}'`,
            whereSql: canonicalEntityId
              ? `subject_entity_id = '${filterIdValue}' OR object_entity_id = '${filterIdValue}'`
              : undefined,
          },
        ]
      : []),
    ...(resolvedOrg
      ? [
          {
            tableName: 'spicyentities.organization_crosswalk',
            plainRole:
              'Canonical organization IDs linked to SEC CIK, FEC, SAM.gov UEI, and LDA identifiers',
            filterHint: `org_id = '${filterIdValue}'`,
          },
        ]
      : []),
    ...extraEnrichmentDdk,
  ];
}
