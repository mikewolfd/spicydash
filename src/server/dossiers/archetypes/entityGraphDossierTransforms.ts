import { SITE_NAME } from '../../../data/siteName.ts';
import type { LiveArchetypeDossier } from '../../../types/entities.ts';
import { formatOrdinal, truncateText } from '../../../utils/civicPrimitives.ts';
import { describeEndedCongress } from '../../../utils/congressCalendar.ts';
import { formatRelationshipLabel } from '../../../utils/formatters.ts';
import { composeOfficialSourceLink } from '../../../utils/officialUrlComposer.ts';
import { formatEdgeDates } from '../../../utils/relationshipGrouping.ts';
import { personType, type Name } from '../../directory.ts';
import type { RecordDirectory } from '../../graph/recordDirectory.ts';
import { buildDirectionalStats, describeEntity } from './entityGraphNarrative.ts';
import type { ResolvedEntityGraphRecord } from './entityGraphResolver.ts';

export function buildEntityGraphLinksAndIdentifiers(
  data: RecordDirectory,
  resolved: ResolvedEntityGraphRecord
): {
  externalLinks: { label: string; url: string }[];
  identifiers: LiveArchetypeDossier['identifiers'];
} {
  const { key, resolvedOrg, exactCommittee, person, nominationTitle } = resolved;

  const externalLinks: { label: string; url: string }[] = [];
  const directOfficial = composeOfficialSourceLink(key, nominationTitle ? 'nomination' : undefined);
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
  if (nominationTitle) {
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
  }

  if (person?.bioguide) {
    identifiers.push({ label: 'Bioguide ID', value: person.bioguide, system: 'bioguide' });
  }
  // Never leak stale scalar person.candidate (e.g., Schumer's 1980 House FEC ID) onto official legislator views.
  if (person?.candidate && personType(person).archetype !== 'member-of-congress') {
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

function buildCommitteeSeatStat(
  resolved: ResolvedEntityGraphRecord,
  asOfPhrase: string
): LiveArchetypeDossier['stats'] {
  const seats = resolved.relationCounts.get('committee_member');
  if (!seats) return [];
  const isMember = seats.asSubject > 0;
  const total = seats.asSubject + seats.asObject;
  const { currentCommitteeSeats: current, seatsFromCongress, seatsPartial } = resolved;
  const oldCongress = seatsFromCongress ? formatOrdinal(seatsFromCongress) : '';
  return [
    {
      label: seatsFromCongress
        ? seatsPartial
          ? `${isMember ? 'Committee assignments' : 'Members'} (includes ${oldCongress} Congress)`
          : `${isMember ? 'Committee assignments' : 'Members'} in the ${oldCongress} Congress`
        : isMember ? 'Current committee assignments' : 'Current members',
      value: current.toLocaleString('en-US'),
      unit: isMember ? undefined : current === 1 ? 'member' : 'members',
      scopeNote: [
        `${total.toLocaleString('en-US')} total (${(total - current).toLocaleString('en-US')} former)`,
        asOfPhrase,
      ]
        .filter(Boolean)
        .join(' · '),
      targetSectionId: 'profile-relationships',
      filterRole: 'committee_member:current',
      plainNote: seatsFromCongress
        ? seatsPartial
          ? `Some of these seats are from ${describeEndedCongress(seatsFromCongress)}. Not all committees have updated for the new Congress yet.`
          : `These seats are from ${describeEndedCongress(seatsFromCongress)}. ${SITE_NAME} does not have the new Congress’s committees yet.`
        : isMember
        ? 'Committee seats held on the record date.'
        : 'Members serving on the record date.',
      stafferNote: 'committee_member where is_current = true.',
    },
  ];
}

function buildHierarchyStat(resolved: ResolvedEntityGraphRecord): LiveArchetypeDossier['stats'] {
  const { parentOrg } = resolved;
  if (!parentOrg) return [];
  const linked = parentOrg.subsidiaryCount;
  return [
    {
      label: 'Corporate hierarchy',
      value: `${linked.toLocaleString('en-US')} linked`,
      unit: parentOrg.isSelfParent
        ? linked === 1
          ? 'subsidiary'
          : 'subsidiaries'
        : linked === 1
          ? 'organization'
          : 'organizations',
      scopeNote: parentOrg.isSelfParent
        ? 'Ultimate parent entity'
        : `Ultimate parent: ${parentOrg.name}`,
      targetSectionId: 'profile-relationships',
      filterRole: parentOrg.isSelfParent ? 'subsidiary_of' : 'ultimate_parent',
      plainNote: 'Recorded parent and subsidiary links in federal disclosures.',
      stafferNote: 'ultimate_parent hierarchy edges.',
    },
  ];
}

export function buildEntityGraphSummaryAndStats(
  projectedAsOfDate: string | undefined,
  resolved: ResolvedEntityGraphRecord
): {
  plainSummary: string;
  stats: LiveArchetypeDossier['stats'];
} {
  const plainSummary = describeEntity(resolved);
  const total = resolved.allEdges.length;
  if (total === 0) return { plainSummary, stats: [] };

  const { canonicalEntityId, conflictCount } = resolved;
  const asOfPhrase = projectedAsOfDate ? `as of ${projectedAsOfDate}` : '';
  return {
    plainSummary,
    stats: [
      {
        label: 'Main connections',
        value: total.toLocaleString('en-US'),
        unit: total === 1 ? 'record' : 'records',
        scopeNote: projectedAsOfDate ? `As of ${projectedAsOfDate}` : undefined,
        targetSectionId: 'profile-relationships',
        filterRole: 'all',
        plainNote: 'Jobs, seats, testimony, ownership and campaign ties. Grants, lobbying, subsidiaries and board seats have lists of their own.',
        stafferNote: `projected_relationships exact ID ${canonicalEntityId}`,
      },
      ...buildCommitteeSeatStat(resolved, asOfPhrase),
      ...buildDirectionalStats(resolved, asOfPhrase),
      ...(conflictCount > 0
        ? [
            {
              label: 'Source disagreements',
              value: conflictCount.toLocaleString('en-US'),
              unit: conflictCount === 1 ? 'record' : 'records',
              scopeNote: 'Two sources disagree (not a finding of misconduct)',
              targetSectionId: 'profile-relationships',
              filterRole: 'conflict',
              plainNote: 'Records where two public sources disagree on a linked detail.',
              stafferNote: 'projected_relationships where conflict = true.',
            },
          ]
        : []),
      ...buildHierarchyStat(resolved),
    ],
  };
}

export function buildEntityGraphRelationshipsTable(
  resolved: ResolvedEntityGraphRecord
): LiveArchetypeDossier['tables'] {
  const { matchedEdges, conflictCount } = resolved;
  const totalEdgeCount = resolved.allEdges.length;
  if (matchedEdges.length === 0) return [];
  const edgeColumns: LiveArchetypeDossier['tables'][number]['columns'] = [
    { key: 'subject', label: 'Person or organization' },
    { key: 'relation', label: 'Relationship' },
    { key: 'object', label: 'Connected record' },
    { key: 'dates', label: 'Dates or status', mono: true },
    { key: 'detail', label: 'Role or source detail' },
    ...(conflictCount > 0 ? [{ key: 'flag', label: 'Data flag' }] : []),
  ];
  const seenEdgeRows = new Set<string>();
  const uniqueEdges = matchedEdges.filter((e) => {
    const key = [
      e.relationshipType,
      e.subjectLabel.replace(/\s+/g, ' ').trim().toLowerCase(),
      e.objectLabel.replace(/\s+/g, ' ').trim().toLowerCase(),
      formatEdgeDates(e, '—'),
      e.roleDetail ? truncateText(e.roleDetail, 140, '…').trim().toLowerCase() : '',
    ].join('|');
    if (seenEdgeRows.has(key)) return false;
    seenEdgeRows.add(key);
    return true;
  });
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
          ? `Showing ${uniqueEdges.length.toLocaleString('en-US')} unique rows from ${matchedEdges.length.toLocaleString('en-US')} of ${totalEdgeCount.toLocaleString('en-US')} relationship records, current and most recent first.`
          : `${uniqueEdges.length.toLocaleString('en-US')} direct relationship ${uniqueEdges.length === 1 ? 'record' : 'records'}.`,
      columns: edgeColumns,
      rows: uniqueEdges.map((e) => {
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
