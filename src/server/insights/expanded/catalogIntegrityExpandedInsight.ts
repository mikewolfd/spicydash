import type { InsightDashboard } from '../../../types/entities.ts';
import { formatLifecycleEventKind } from '../../../utils/formatters.ts';
import { sourceTables } from '../../dashboardSources.ts';
import type { LifecycleEventRow } from '../../graph/graphTypes.ts';
import { directoryDestination } from '../../graph/graphIndexBuilders.ts';
import { titleCaseOrg } from '../core/coreTypes.ts';
import { countStat } from '../insightStats.ts';
import type { ExpandedGraphHydrationContext } from './expandedGraphHelpers.ts';

function plainArchiveCollectionLabel(archive: { id: string; title: string }): {
  name: string;
  focus: string;
} {
  switch (archive.id) {
    case 'eavs-clc':
      return {
        name: 'Elections and voting',
        focus: 'Voter turnout, mail ballots, polling places, election budgets, and voting lawsuits',
      };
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
        name: archive.title || 'Other public archive',
        focus: 'Not described yet',
      };
  }
}

/** Counts organization and person records by what happened to them. */
function changesByKind(events: LifecycleEventRow[]): { kind: string; count: number }[] {
  const counts = new Map<string, number>();
  for (const event of events) {
    counts.set(event.event_kind, (counts.get(event.event_kind) ?? 0) + 1);
  }
  return [...counts.entries()]
    .map(([kind, count]) => ({ kind, count }))
    .sort((a, b) => b.count - a.count || a.kind.localeCompare(b.kind));
}

/** Why the record changed, in plain words. Reviewer notes and pipeline logs are not shown. */
function changeReason(kind: string, name: string, relatedName: string | undefined): string {
  const other = relatedName && relatedName !== name ? relatedName : null;
  switch (kind) {
    case 'merged':
      return other ? `Combined with ${other}` : 'Combined with another record of the same name';
    case 'duplicate':
      return other ? `Second record for ${other}` : 'Second record for the same organization';
    case 'renamed':
      return other ? `Now recorded as ${other}` : 'Name changed at the source';
    case 'split':
      return other ? `Part of it became ${other}` : 'Split into separate records';
    case 'deactivated':
      return other ? `Closed or replaced by ${other}` : 'No longer listed as active by its source';
    default:
      return 'Updated by its source';
  }
}

const CHANGE_PHRASES: Record<string, string> = {
  deactivated: 'mark an organization as closed or inactive',
  merged: 'combine two records of the same organization or person',
  duplicate: 'remove a second record of the same organization',
  renamed: 'give an organization a new name',
  split: 'split one organization into several',
};

/** The federal college directory (IPEDS) supplies most of these records, which a reader cannot guess. */
const fromCollegeDirectory = (event: LifecycleEventRow): boolean => /^IPEDS\b/.test(event.evidence);

const NEARLY_ALL = 0.9;

function changesHeadline(events: LifecycleEventRow[], top: { kind: string; count: number } | undefined): string {
  if (!top) return 'No changes to organization or person records are on file';
  const colleges = events.filter((e) => e.event_kind === top.kind && fromCollegeDirectory(e)).length;
  const scope = colleges >= top.count * NEARLY_ALL ? ', nearly all of them colleges and trade schools' : '';
  return `${top.count.toLocaleString('en-US')} of ${events.length.toLocaleString('en-US')} recorded changes ${CHANGE_PHRASES[top.kind] ?? 'update a record'}${scope}`;
}

const MAX_CHANGE_ROWS = 20;

export function hydrateCatalogIntegrityInsight(
  base: InsightDashboard,
  ctx: ExpandedGraphHydrationContext
): InsightDashboard {
  const { data, entitiesDate, refspecDate } = ctx;
  const fed = data.federationGraph;
  const nameOf = (id: string): string | undefined =>
    data.orgMetaById.get(id)?.canonicalName ??
    data.inactiveNames.get(id) ??
    data.people.byId.get(id.toLowerCase())?.name;
  const relatedName = (id: string): string | undefined => {
    const name = nameOf(id);
    return name && titleCaseOrg(name);
  };
  const changes = changesByKind(data.lifecycleEvents);
  const topChange = changes[0];
  const namedChanges = [...data.lifecycleEvents]
    .sort((a, b) => b.effective_on.localeCompare(a.effective_on))
    .flatMap((event) => {
      const name = nameOf(event.entity_id);
      return name ? [{ event, name: titleCaseOrg(name) }] : [];
    });

  const federationRows = (fed?.catalogs ?? []).map((cat) => {
    const info = plainArchiveCollectionLabel(cat);
    return {
      id: `fed-cat-${cat.id}`,
      cells: {
        collection: info.name,
        datasets: cat.nodeCount.toLocaleString('en-US'),
        bridges: cat.crossCatalogBridgeCount.toLocaleString('en-US'),
        coverage: info.focus,
      },
      sortValues: { datasets: cat.nodeCount, bridges: cat.crossCatalogBridgeCount },
    };
  });

  return {
    ...base,
    title: 'Organizations that closed, merged or changed names',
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
    cardHeadline: changesHeadline(data.lifecycleEvents, topChange),
    cardSummary: `Tracks ${data.lifecycleEvents.length.toLocaleString('en-US')} mergers, name changes and closures, and ${data.entityRedirects.length.toLocaleString('en-US')} old identifiers that now point to a newer record.`,
    stats: [
      countStat({
        key: 'record-changes',
        label: 'Recorded status changes',
        value: data.lifecycleEvents.length,
        plainNote: 'Dated mergers, name changes and closures of organizations and people',
        stafferNote: 'spicyentities.entity_lifecycle_events',
        targetSectionId: base.tables[0]?.id,
      }),
      countStat({
        key: 'identifier-formats',
        label: 'Identifier formats',
        value: data.identifierDefinitions.length,
        plainNote: 'Official ID formats, such as bill numbers and company registration numbers',
        stafferNote: 'refspec.identifier-definitions',
      }),
      ...(fed
        ? [
            countStat({
              key: 'archives',
              label: 'Connected public archives',
              value: fed.catalogs.length,
              plainNote: 'Collections of federal records that link to each other',
              stafferNote: 'ddk-federation-v1',
            }),
            countStat({
              key: 'datasets',
              label: 'Indexed public datasets',
              value: fed.nodeCount,
              plainNote: `Connected by ${fed.edgeCount.toLocaleString('en-US')} links, ${fed.crossCatalogBridgeCount} of them between archives`,
              stafferNote: 'ddk-record-graph-v1',
            }),
          ]
        : []),
    ],
    comparisonChart: {
      id: 'record-changes-by-kind',
      title: 'Changes to organization and person records, by type',
      subtitle: 'Each bar counts dated changes recorded by the source registries.',
      variant: 'horizontal',
      primarySeriesName: 'Recorded changes',
      unit: 'count',
      sourceTable: 'spicyentities.entity-lifecycle-events',
      points: changes.map(({ kind, count }) => ({
        label: formatLifecycleEventKind(kind),
        primaryValue: count,
        primaryLabel: count.toLocaleString('en-US'),
        tableFilter: { filter: formatLifecycleEventKind(kind) },
      })),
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
        columns: [
          { key: 'date', label: 'Effective date', mono: true },
          { key: 'entity', label: 'Organization or official' },
          { key: 'event', label: 'Change' },
          { key: 'evidence', label: 'What happened' },
        ],
        subtitle: 'Newest changes first.',
        scopeNote: `${namedChanges.length.toLocaleString('en-US')} of ${data.lifecycleEvents.length.toLocaleString('en-US')} changes concern a record with a public name. Only those are listed.`,
        totalMatches: namedChanges.length,
        rows: namedChanges.slice(0, MAX_CHANGE_ROWS).map(({ event, name }, idx) => ({
          id: `record-change-${idx}`,
          cells: {
            date: event.effective_on || 'Not reported',
            entity: name,
            event: formatLifecycleEventKind(event.event_kind),
            evidence: changeReason(event.event_kind, name, relatedName(event.related_entity_id)),
          },
          cellDestinations: {
            entity: directoryDestination(data, event.entity_id),
          },
          sortValues: { date: event.effective_on },
        })),
      },
    ],
  };
}
