import type { DataTableRow, DataTableSection } from '../../../types/visualizations.ts';
import type { InsightDashboard } from '../../../types/entities.ts';
import { SITE_NAME } from '../../../data/siteName.ts';
import { sourceTables } from '../../dashboardSources.ts';
import { namesOfOneEntity } from '../../tableFilterNames.ts';
import { normalizeDisplayName } from '../../../utils/displayNormalization.ts';
import { directoryDestination } from '../../graph/graphIndexBuilders.ts';
import { countStat } from '../insightStats.ts';
import { witnessMatchTable } from '../witnessMatches.ts';
import type { ExpandedGraphHydrationContext } from './expandedGraphHelpers.ts';

export const HEARING_MATCH_TABLE_ID = 'hearing-witness-lobbyist-decisions';
const CHANNELS_TABLE_ID = 'ct-committee-channels';
const MATCH_ROWS = 18;
const CHANNEL_ROWS = 18;

function capitalized(text: string): string {
  return text ? text.charAt(0).toUpperCase() + text.slice(1) : '';
}

function channelRows(data: ExpandedGraphHydrationContext['data']): DataTableRow[] {
  const committeeByCode = new Map(
    data.congressionalCommittees.map((c) => [c.system_code.toLowerCase(), c])
  );
  return data.congressionalChannels
    .filter((channel) => channel.title || channel.committee_label)
    .map((channel) => {
      const committee = committeeByCode.get(channel.system_code.toLowerCase());
      return {
        committee: committee?.name || channel.title || channel.committee_label,
        chamber: capitalized(committee?.chamber ?? '') || 'Not reported',
        channel: channel.handle || channel.title,
        role: channel.role === 'primary' ? 'Main channel' : capitalized(channel.role) || 'Not reported',
      };
    })
    .sort((a, b) => a.committee.localeCompare(b.committee) || a.channel.localeCompare(b.channel))
    .slice(0, CHANNEL_ROWS)
    .map((cells, idx) => ({ id: `ct-ch-${idx}`, cells }));
}

function testimonyTable(
  base: InsightDashboard,
  ctx: ExpandedGraphHydrationContext
): DataTableSection | null {
  const top = ctx.hearingOrganizations.slice(0, 15);
  if (top.length === 0) return null;
  return {
    ...base.tables[0],
    title: 'Organizations that sent the most witnesses',
    subtitle: 'Different people who testified for each organization, in the hearings on record.',
    sourceTable: ctx.relationshipsTable,
    columns: [
      { key: 'org', label: 'Organization' },
      { key: 'witnesses', label: 'Witnesses', align: 'right', mono: true },
    ],
    rows: top.map((org) => ({
      id: org.id,
      cells: { org: org.label, witnesses: org.linked.size.toLocaleString('en-US') },
      cellDestinations: { org: directoryDestination(ctx.data, org.id) },
      sortValues: { witnesses: org.linked.size },
    })),
  };
}

export function hydrateHearingIntelligenceInsight(
  base: InsightDashboard,
  ctx: ExpandedGraphHydrationContext
): InsightDashboard {
  const {
    data,
    hearingOrganizations,
    acceptedWitnessRows,
    distinctWitnessCount,
    distinctLobbyistCount,
    witnessAsOfDate,
    relationshipsTable,
  } = ctx;
  const witnessCount = new Set([
    ...hearingOrganizations.flatMap((org) => [...org.linked.keys()]),
    ...(data.unlinkedWitnessIds ?? []),
  ]).size;
  const activeCommittees = data.congressionalCommittees.filter((c) => c.is_current).length;
  const matchTable = witnessMatchTable(
    HEARING_MATCH_TABLE_ID,
    acceptedWitnessRows,
    MATCH_ROWS,
    'spicyentities.witness-appearance-decisions'
  );
  const testimony = testimonyTable(base, ctx);
  const channels = channelRows(data);
  const tables: DataTableSection[] = [
    ...(testimony ? [testimony] : []),
    ...(matchTable ? [matchTable] : []),
    ...(channels.length > 0
      ? [
          {
            id: CHANNELS_TABLE_ID,
            title: 'Official House and Senate committee video channels',
            subtitle: `Shows ${channels.length} of ${data.congressionalChannels.length.toLocaleString('en-US')} channels, in alphabetical order by committee.`,
            sourceTable: 'congressional-tech.channels',
            totalMatches: data.congressionalChannels.length,
            columns: [
              { key: 'committee', label: 'Congressional committee' },
              { key: 'chamber', label: 'Chamber' },
              { key: 'channel', label: 'Video channel' },
              { key: 'role', label: 'Channel role' },
            ],
            rows: channels,
          },
        ]
      : []),
  ];

  const asOf = witnessAsOfDate ? ` (as of ${witnessAsOfDate})` : '';
  const top = hearingOrganizations[0];
  const isOneOrganization = namesOfOneEntity(hearingOrganizations.map((org) => org.label));
  const appearances = distinctWitnessCount.toLocaleString('en-US');
  const lobbyists = distinctLobbyistCount.toLocaleString('en-US');
  const lobbyistSentence = `At least ${lobbyists} registered lobbyists testified at hearings, ${appearances} times in all${asOf}.`;
  const headline = top
    ? `Among the congressional hearings on ${SITE_NAME}, ${top.linked.size.toLocaleString('en-US')} people testified for the ${top.label.replace(/^the /i, '')}, more than for any other organization`
    : `At least ${lobbyists} registered lobbyists testified at hearings, ${appearances} times in all`;

  return {
    ...base,
    title: 'Congressional hearings and who testified',
    ddkTables: sourceTables({
      'spicyentities.witness-appearance-decisions': 'Matches between hearing witnesses and lobbyists',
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
    cardHeadline: headline,
    cardSummary: `${headline}. ${lobbyistSentence}`,
    takeaways: [],
    stats: [
      ...(witnessCount > 0
        ? [
            countStat({
              key: 'witnesses',
              label: 'People who testified',
              value: witnessCount,
              plainNote: `They spoke for ${hearingOrganizations.length.toLocaleString('en-US')} organizations`,
              stafferNote: `${relationshipsTable} · testified_representing, distinct people`,
              targetSectionId: testimony?.id,
            }),
          ]
        : []),
      countStat({
        key: 'witness-appearances',
        label: 'Witness appearances by lobbyists',
        value: distinctWitnessCount,
        plainNote: `Hearing appearances by ${lobbyists} registered lobbyists`,
        scopeNote: `One person can testify many times${asOf}`,
        stafferNote: 'spicyentities.witness_appearance_decisions · distinct appearances',
        targetSectionId: matchTable ? HEARING_MATCH_TABLE_ID : undefined,
      }),
      ...(data.congressionalRecordingCount > 0
        ? [
            countStat({
              key: 'videos',
              label: 'Hearing videos',
              value: data.congressionalRecordingCount,
              plainNote: 'Committee videos on official channels, including excerpts',
              scopeNote: activeCommittees > 0 ? `${activeCommittees} active committees` : undefined,
              stafferNote: 'congressional-tech.recordings · row count',
              targetSectionId: channels.length > 0 ? CHANNELS_TABLE_ID : undefined,
            }),
          ]
        : []),
    ],
    comparisonChart: {
      id: 'hearing-intelligence-chart',
      title: 'Organizations that sent the most witnesses to Congress',
      subtitle:
        'Different people who testified for each organization, in the hearings on record. The records table lists every appearance.',
      variant: 'horizontal',
      primarySeriesName: 'Witnesses',
      unit: 'count',
      sourceTable: relationshipsTable,
      points: hearingOrganizations.slice(0, 7).map((org) => ({
        label: org.label,
        primaryValue: org.linked.size,
        primaryLabel: `${org.linked.size.toLocaleString('en-US')} people`,
        destination: directoryDestination(data, org.id),
        tableFilter: isOneOrganization(org.label)
          ? { tab: 'witnesses', filter: normalizeDisplayName(org.label) }
          : undefined,
      })),
    },
    tables,
  };
}
