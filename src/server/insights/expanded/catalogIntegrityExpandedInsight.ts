import type { InsightDashboard } from '../../../types/entities.ts';
import { formatLifecycleEventKind } from '../../../utils/formatters.ts';
import { sourceTables } from '../../dashboardSources.ts';
import { directoryDestination } from '../../graph/graphIndexBuilders.ts';
import { topCounts } from '../extended/extendedHelpers.ts';
import { partOf, takeawayList } from '../findings.ts';
import type { ExpandedGraphHydrationContext } from './expandedGraphHelpers.ts';

function plainArchiveCollectionLabel(id: string): { name: string; focus: string } {
  switch (id) {
    case 'spicygov':
      return {
        name: 'Core federal spending, bills, and disclosures',
        focus: 'Congressional bills, spending, FEC filings, Medicare, and court dockets',
      };
    case 'spicyentities':
      return {
        name: 'Connected people and organizations registry',
        focus: 'Corporate parents, lobbying ties, official roles, and source-disagreement flags',
      };
    case 'refspec':
      return {
        name: 'Federal agencies, laws, and policy topics',
        focus: 'Official agency names, reorganization history, popular laws, and ID formats',
      };
    case 'congressional-tech':
      return {
        name: 'Congressional hearings, witnesses, and video',
        focus: 'Committee schedules, witness rosters, hearing recordings, and transcripts',
      };
    case 'spicyregs':
      return {
        name: 'Federal rulemaking and public comments',
        focus: 'Agency dockets, White House OIRA reviews, and public comment activity',
      };
    default:
      return {
        name: id,
        focus: 'Public federal dataset collection',
      };
  }
}

export function hydrateCatalogIntegrityInsight(
  base: InsightDashboard,
  ctx: ExpandedGraphHydrationContext
): InsightDashboard {
  const { data, entitiesDate, refspecDate } = ctx;
  const fed = data.federationGraph;
  const topEventKind = topCounts(
    data.lifecycleEvents.map((ev) => ({ kind: formatLifecycleEventKind(ev.event_kind) })),
    'kind'
  )[0];

  const federationRows = (fed?.catalogs ?? []).map((cat) => {
    const info = plainArchiveCollectionLabel(cat.id);
    return {
      id: `fed-cat-${cat.id}`,
      cells: {
        collection: info.name,
        datasets: cat.nodeCount.toLocaleString('en-US'),
        bridges: cat.crossCatalogBridgeCount.toLocaleString('en-US'),
        coverage: info.focus,
      },
    };
  });

  return {
    ...base,
    title: 'Entity matching and identifier verification',
    ddkTables: [
      ...sourceTables({
        'spicyentities.entity-lifecycle-events': 'Organization name and status changes',
        'spicyentities.entity-redirects': 'Superseded and current identifiers',
        'spicyentities.organization-crosswalk': 'Organization names and status',
        'spicyentities.witness-appearance-decisions': 'Witness matching decisions',
      }),
      {
        tableName: 'refspec.identifier-definitions',
        plainRole: 'Official formats for federal and third-party IDs',
        filterHint: '',
        parquetUrl: data.identifierDefinitionsUrl,
      },
    ],
    dataSource: 'live',
    releaseId: fed?.releaseShortId || data.entitiesRelease,
    updatedDate: entitiesDate || refspecDate,
    cardHeadline: fed
      ? `${fed.catalogs.length} linked federal archives and ${fed.nodeCount.toLocaleString('en-US')} indexed datasets`
      : `${data.identifierDefinitions.length} identifier formats and ${data.lifecycleEvents.length.toLocaleString('en-US')} status events`,
    cardSummary: fed
      ? `Connects ${fed.nodeCount.toLocaleString('en-US')} datasets across ${fed.catalogs.length} public archives with ${data.lifecycleEvents.length.toLocaleString('en-US')} organization status events and ${data.entityRedirects.length.toLocaleString('en-US')} merged IDs.`
      : `Documents ${data.identifierDefinitions.length} identifier formats, ${data.lifecycleEvents.length.toLocaleString('en-US')} organization status events, and ${data.entityRedirects.length.toLocaleString('en-US')} merged IDs.`,
    stats: fed
      ? [
          {
            label: 'Connected public archives',
            value: String(fed.catalogs.length),
            plainNote:
              'Federal spending, entities, agencies, hearings, and rulemaking linked together',
            stafferNote: `ddk-federation-v1 (${fed.catalogs.map((c) => c.id).join(', ')})`,
          },
          {
            label: 'Indexed public datasets',
            value: fed.nodeCount.toLocaleString('en-US'),
            plainNote: `${fed.edgeCount.toLocaleString('en-US')} recorded graph links including ${fed.crossCatalogBridgeCount} cross-archive bridges`,
            stafferNote: `ddk-record-graph-v1 (${fed.nodeCount} nodes, ${fed.edgeCount} edges)`,
          },
          {
            label: 'Recorded status changes',
            value: data.lifecycleEvents.length.toLocaleString('en-US'),
            plainNote: 'Dated mergers, name changes, and filing status updates',
            stafferNote: 'spicyentities.entity_lifecycle_events',
          },
          {
            label: 'Identifier formats',
            value: String(data.identifierDefinitions.length),
            plainNote: `Official formats for federal and third-party identifiers`,
            stafferNote: 'refspec.identifier-definitions',
          },
        ]
      : base.stats,
    takeaways: takeawayList(
      topEventKind &&
        `“${topEventKind.key}” is the most common recorded change: ${partOf(topEventKind.count, data.lifecycleEvents.length, 'events')}.`,
      data.entityRedirects.length > 0 &&
        `${data.entityRedirects.length.toLocaleString('en-US')} outdated identifiers now point to a current record.`
    ),
    comparisonChart: {
      ...base.comparisonChart,
      primarySeriesName: 'Records',
      title: 'Identity records and archive links',
      subtitle: 'These measures describe different kinds of records and cannot be added together.',
      points: [
        {
          label: 'Witness matching decisions',
          primaryValue: data.witnessDecisions.length,
          primaryLabel: `${data.witnessDecisions.length.toLocaleString('en-US')} decisions`,
        },
        {
          label: 'Recorded status changes',
          primaryValue: data.lifecycleEvents.length,
          primaryLabel: `${data.lifecycleEvents.length.toLocaleString('en-US')} events`,
        },
        {
          label: 'Redirected identifiers',
          primaryValue: data.entityRedirects.length,
          primaryLabel: `${data.entityRedirects.length.toLocaleString('en-US')} merged IDs`,
        },
        ...(fed
          ? [
              {
                label: 'All dataset relationships',
                primaryValue: fed.edgeCount,
                primaryLabel: `${fed.edgeCount.toLocaleString('en-US')} links (${fed.crossCatalogBridgeCount} cross-archive)`,
              },
            ]
          : [
              {
                label: 'Identifier formats',
                primaryValue: data.identifierDefinitions.length,
                primaryLabel: `${data.identifierDefinitions.length} formats`,
              },
            ]),
      ],
    },
    tables: [
      ...(federationRows.length > 0
        ? [
            {
              id: 'federated-archives-overview',
              title: 'Datasets in the public catalog',
              subtitle:
                'Datasets with a published relationship. Some tables have no links and are outside this graph.',
              scopeNote: 'Each cross-archive link appears in the counts for both archives it connects.',
              columns: [
                { key: 'collection', label: 'Public record archive' },
                { key: 'datasets', label: 'Datasets', align: 'right' as const },
                { key: 'bridges', label: 'Cross-archive links', align: 'right' as const },
                { key: 'coverage', label: 'What it covers' },
              ],
              rows: federationRows,
            },
          ]
        : []),
      {
        ...base.tables[0],
        rows: [...data.lifecycleEvents]
          .sort((a, b) => b.effective_on.localeCompare(a.effective_on))
          .slice(0, 20)
          .map((ev, idx) => ({
            id: `${ev.event_id || 'lifecycle-ev'}-${idx}`,
            cells: {
              date: ev.effective_on || 'Recorded',
              entity:
                data.orgMetaById.get(ev.entity_id)?.canonicalName ??
                data.inactiveNames.get(ev.entity_id) ??
                data.people.byId.get(ev.entity_id.toLowerCase())?.name ??
                ev.entity_id,
              event: formatLifecycleEventKind(ev.event_kind),
              evidence: ev.evidence || 'Federal registry record',
            },
            cellDestinations: {
              entity: directoryDestination(data, ev.entity_id) ?? { kind: 'none' },
            },
          })),
      },
    ],
  };
}
