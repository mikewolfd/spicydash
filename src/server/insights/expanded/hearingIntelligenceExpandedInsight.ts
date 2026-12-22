import type { InsightDashboard } from '../../../types/entities.ts';
import { normalizeDisplayName } from '../../../utils/displayNormalization.ts';
import { measuredCounts, sourceTables } from '../../dashboardSources.ts';
import { rankingOr, takeawayList } from '../findings.ts';
import {
  hubBars,
  rankHubs,
  type ExpandedGraphHydrationContext,
} from './expandedGraphHelpers.ts';

export function hydrateHearingIntelligenceInsight(
  base: InsightDashboard,
  ctx: ExpandedGraphHydrationContext
): InsightDashboard {
  const {
    data,
    relCounts,
    hearingHubs,
    acceptedWitnessRows,
    witnessAcceptedCount,
    distinctWitnessCount,
    distinctLobbyistCount,
    witnessAsOfDate,
    relationshipsTable,
  } = ctx;

  const testified = relCounts.testified_representing ?? 0;
  const topHearingOrgs = rankHubs(hearingHubs).slice(0, 15);
  const topHearingOrg = topHearingOrgs[0]?.[1];
  const activeCommittees = data.congressionalCommittees.filter((c) => c.is_current);
  const committeeNameByCode = new Map(
    data.congressionalCommittees.map((c) => [c.system_code.toLowerCase(), c])
  );

  const joinedWitnessRows = acceptedWitnessRows
    .filter((w) => w.witness_name || w.witness_org)
    .slice(0, 18)
    .map((w, idx) => ({
      id: `wad-hear-${idx}`,
      cells: {
        witness: w.witness_name || w.witness_key_current,
        org: w.witness_org || 'Not listed in witness roster',
        chamber: w.chamber
          ? w.chamber.charAt(0).toUpperCase() + w.chamber.slice(1).toLowerCase()
          : 'Congress',
        lobbyistId: w.lda_lobbyist_id || 'Recorded',
      },
      cellHrefs: w.witness_package_id
        ? {
            witness: {
              url: `https://www.govinfo.gov/app/details/${encodeURIComponent(w.witness_package_id)}`,
              label: `Open hearing ${w.witness_package_id} on GovInfo`,
              external: true,
            },
          }
        : undefined,
      stafferNote: `witness_key_current ${w.witness_key_current} · lda_lobbyist_id ${w.lda_lobbyist_id}${w.occasion ? ` · ${w.occasion}` : ''}`,
    }));

  const liveChannelRows = data.congressionalChannels
    .filter((ch) => ch.title || ch.committee_label)
    .slice(0, 18)
    .map((ch, idx) => {
      const committee = committeeNameByCode.get(ch.system_code.toLowerCase());
      const chamberLabel = committee?.chamber
        ? committee.chamber.charAt(0).toUpperCase() + committee.chamber.slice(1)
        : 'Congress';
      return {
        id: `ct-ch-${idx}`,
        cells: {
          committee: committee?.name || ch.title || ch.committee_label,
          chamber: chamberLabel,
          channel: ch.handle || ch.title,
          role:
            ch.role === 'primary'
              ? 'Primary committee feed'
              : ch.role
                ? ch.role.charAt(0).toUpperCase() + ch.role.slice(1)
                : 'Official channel',
        },
      };
    });

  const tables = [
    ...(joinedWitnessRows.length > 0
      ? [
          {
            id: 'hearing-witness-lobbyist-decisions',
            title: 'Accepted hearing witness-to-lobbyist matches',
            subtitle: `Accepted matches between hearing appearances and registered lobbyist records${witnessAsOfDate ? ` (as of ${witnessAsOfDate})` : ''}.`,
            scopeNote: `${witnessAcceptedCount.toLocaleString('en-US')} accepted decisions · ${distinctWitnessCount.toLocaleString('en-US')} witness appearances (one person can appear multiple times) · ${distinctLobbyistCount.toLocaleString('en-US')} distinct Senate LDA lobbyists`,
            sourceTable: 'spicyentities.witness-appearance-decisions',
            columns: [
              { key: 'witness', label: 'Hearing witness' },
              { key: 'org', label: 'Stated organization' },
              { key: 'chamber', label: 'Chamber' },
              { key: 'lobbyistId', label: 'LDA lobbyist ID', align: 'right' as const, mono: true },
            ],
            rows: joinedWitnessRows,
          },
        ]
      : []),
    ...(topHearingOrgs.length > 0
      ? [
          {
            ...base.tables[0],
            sourceTable: 'spicyentities.projected-relationships',
            rows: topHearingOrgs.map(([id, h]) => ({
              id,
              cells: {
                org: h.label,
                appearances: h.count.toLocaleString('en-US'),
                current: h.current.toLocaleString('en-US'),
                role: h.role,
              },
            })),
          },
        ]
      : []),
    ...(liveChannelRows.length > 0
      ? [
          {
            id: 'ct-committee-channels',
            title: 'Official House and Senate committee video channels',
            subtitle: 'Channels where committees publish hearing video.',
            sourceTable: 'congressional-tech.channels',
            columns: [
              { key: 'committee', label: 'Congressional committee' },
              { key: 'chamber', label: 'Chamber' },
              { key: 'channel', label: 'Video channel' },
              { key: 'role', label: 'Channel role' },
            ],
            rows: liveChannelRows,
          },
        ]
      : []),
  ];

  const asOfSuffix = witnessAsOfDate ? ` (as of ${witnessAsOfDate})` : '';
  return {
    ...base,
    title: 'Congressional hearings and witness appearances',
    ddkTables: sourceTables({
      'spicyentities.witness-appearance-decisions': 'Matching decisions between hearing witnesses and lobbyists',
      'congressional-tech.witnesses': 'Hearing appearance and organization records',
      [relationshipsTable]: 'Witness, organization and committee links',
      'congressional-tech.channels': 'Video channels for committees',
      'congressional-tech.recordings': 'Indexed videos, including excerpts and recordings of unknown scope',
      'congressional-tech.committees': 'Committee names and chamber codes',
      'spicyentities.organization-crosswalk': 'Organization names for testimony links',
    }),
    dataSource: 'live',
    releaseId: data.entitiesRelease,
    updatedDate: witnessAsOfDate,
    cardHeadline: `Congressional hearings and witness appearances`,
    cardSummary: `${witnessAcceptedCount.toLocaleString('en-US')} accepted witness-lobbyist decisions covering ${distinctWitnessCount.toLocaleString('en-US')} witness appearances and ${distinctLobbyistCount.toLocaleString('en-US')} LDA lobbyists${asOfSuffix}.`,
    takeaways: takeawayList(
      topHearingOrg &&
        `${topHearingOrg.label} is named most often in testimony records, with ${topHearingOrg.count.toLocaleString('en-US')} links. One appearance can create several links.`,
      data.congressionalRecordingCount > 0 &&
        activeCommittees.length > 0 &&
        `The video archive covers ${data.congressionalRecordingCount.toLocaleString('en-US')} committee hearing videos, including excerpts, across ${activeCommittees.length.toLocaleString('en-US')} active committees.`
    ),
    stats: [
      {
        label: 'Accepted match decisions',
        value: witnessAcceptedCount.toLocaleString('en-US'),
        numericValue: witnessAcceptedCount,
        unitKind: 'count',
        scopeNote: witnessAsOfDate ? `As of ${witnessAsOfDate}` : 'Confirmed match decisions',
        plainNote: 'Confirmed witness-to-lobbyist match decisions (reported separately from unique people)',
        stafferNote: "spicyentities.witness_appearance_decisions · decision='accepted'",
        targetSectionId: joinedWitnessRows.length > 0 ? 'hearing-witness-lobbyist-decisions' : undefined,
      },
      {
        label: 'Witness appearances',
        value: distinctWitnessCount.toLocaleString('en-US'),
        numericValue: distinctWitnessCount,
        unitKind: 'count',
        scopeNote: 'Distinct hearing appearances (one person can appear multiple times)',
        plainNote: 'Distinct congressional hearing witness appearances matched to lobbyists',
        stafferNote: 'COUNT(DISTINCT witness_key_current)',
        targetSectionId: joinedWitnessRows.length > 0 ? 'hearing-witness-lobbyist-decisions' : undefined,
      },
      {
        label: 'Distinct LDA lobbyists',
        value: distinctLobbyistCount.toLocaleString('en-US'),
        numericValue: distinctLobbyistCount,
        unitKind: 'count',
        scopeNote: 'Unique registered Senate LDA lobbyists',
        plainNote: 'Unique registered Senate LDA lobbyists matched to hearing appearances',
        stafferNote: 'COUNT(DISTINCT lda_lobbyist_id)',
      },
      ...(data.congressionalRecordingCount > 0
        ? [
            {
              label: 'Hearing videos',
              value: data.congressionalRecordingCount.toLocaleString('en-US'),
              numericValue: data.congressionalRecordingCount,
              unitKind: 'count' as const,
              scopeNote: `${activeCommittees.length} active committees · includes excerpts`,
              plainNote: 'Committee hearing video recordings indexed across official channels',
              stafferNote: 'congressional-tech.recordings · row count',
              targetSectionId: liveChannelRows.length > 0 ? 'ct-committee-channels' : undefined,
            },
          ]
        : []),
      ...(testified > 0
        ? [
            {
              label: 'Witness-org links',
              value: testified.toLocaleString('en-US'),
              numericValue: testified,
              unitKind: 'count' as const,
              plainNote: 'Witness-to-organization testimony links across hearings',
              stafferNote: 'spicyentities.projected_relationships · testified_representing',
              targetSectionId: topHearingOrgs.length > 0 ? 'hearing-witness-top-table' : undefined,
            },
          ]
        : []),
    ],
    comparisonChart: rankingOr(
      {
        id: 'hearing-organization-ranking',
        title: 'Organizations named most often in testimony records',
        subtitle: `Links between hearing witnesses and the organizations they represented${asOfSuffix}. One appearance can create several links.`,
        variant: 'horizontal',
        primarySeriesName: 'Testimony links',
        unit: 'count',
        sourceTable: relationshipsTable,
        points: hubBars(topHearingOrgs, 'link', (hub) => ({
          tab: 'witnesses',
          filter: normalizeDisplayName(hub.label),
        })),
      },
      measuredCounts(
        'Hearing witnesses matched to registered lobbyists',
        `Separate counts of matches, appearances, and lobbyists${asOfSuffix}.`,
        'spicyentities.witness-appearance-decisions',
        [
          ['Accepted matches', witnessAcceptedCount, 'Matches between a witness and a lobbyist'],
          ['Witness appearances', distinctWitnessCount, 'One person can appear several times'],
          ['Registered lobbyists', distinctLobbyistCount, 'Each lobbyist counts once'],
        ]
      ).comparisonChart
    ),
    tables,
  };
}
