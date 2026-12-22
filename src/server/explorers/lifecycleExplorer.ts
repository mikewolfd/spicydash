import type { CivicDestination } from '../../types/navigation.ts';
import type { DataTableRow } from '../../types/visualizations.ts';
import { truncateText } from '../../utils/civicPrimitives.ts';
import { normalizeDisplayName } from '../../utils/displayNormalization.ts';
import { formatLifecycleEventKind } from '../../utils/formatters.ts';
import { directoryDestination } from '../graph/graphIndexBuilders.ts';
import {
  buildSearchBlob,
  reportedSortValues,
  topFilterOptions,
  type ExplorerDataset,
  type ExplorerMultiCatalogData,
  type ExplorerRow,
} from './explorerCore.ts';
import { NOT_REPORTED } from '../reportedText.ts';

export interface LifecycleRecord {
  id: string;
  date: string;
  kind: string;
  entityName: string;
  relatedName: string;
  /** Plain-language note on where the change comes from. */
  note: string;
  sourceUrl?: string;
  entityDestination: CivicDestination;
  relatedDestination: CivicDestination;
}

const NO_LINK: CivicDestination = { kind: 'none' };

/** Names the publisher behind an evidence string; the string itself holds file lines and record IDs. */
export function describeLifecycleEvidence(evidence: string): { note: string; sourceUrl?: string } {
  const college = evidence.match(/^IPEDS HD(\d{4})/i);
  if (college) {
    return { note: `U.S. Department of Education college directory, ${college[1]}` };
  }
  if (evidence.startsWith('urn:ref:agency-registry-view')) return { note: 'Federal Register agency list' };
  if (/^https:\/\/www\.govinfo\.gov\//i.test(evidence)) {
    return { note: 'Federal law on GovInfo', sourceUrl: evidence.split('#')[0] };
  }
  if (/lobbyist resolution merged/i.test(evidence)) {
    return { note: 'Lobbying disclosure records for the same person were combined' };
  }
  return evidence ? { note: 'Public registrations were matched in review' } : { note: NOT_REPORTED };
}

/** Every recorded agency change, one record per pair of old and new agency. */
export function collectAgencyChanges(
  data: Pick<ExplorerMultiCatalogData, 'agencies' | 'agencyEvents'>
): LifecycleRecord[] {
  const names = new Map(data.agencies.map((a) => [a.resource_iri, a.name]));
  const linkTo = (key: string): CivicDestination =>
    names.has(key) ? { kind: 'archetype', archetype: 'federal-agency', key } : NO_LINK;
  return data.agencyEvents.map((ev, i) => ({
    id: `agency-${ev.event_id || 'event'}-${i}`,
    date: ev.effective_date,
    kind: 'agency_succession',
    entityName: names.get(ev.result) ?? '',
    relatedName: ev.originals.map((o) => names.get(o)).filter(Boolean).join(', '),
    note: ev.date_basis ? ev.date_basis.charAt(0).toUpperCase() + ev.date_basis.slice(1) : NOT_REPORTED,
    entityDestination: linkTo(ev.result),
    relatedDestination: ev.originals.length === 1 ? linkTo(ev.originals[0]) : NO_LINK,
  }));
}

/** Every recorded change to an organization or person record. */
export function collectEntityChanges(data: ExplorerMultiCatalogData): LifecycleRecord[] {
  const nameOf = (id: string): string =>
    data.orgMetaById.get(id)?.canonicalName ??
    data.inactiveNames.get(id) ??
    data.people.byId.get(id)?.name ??
    '';
  return data.lifecycleEvents.map((ev, i) => ({
    id: `change-${ev.event_id || 'event'}-${i}`,
    date: ev.effective_on,
    kind: ev.event_kind,
    entityName: nameOf(ev.entity_id),
    relatedName: ev.related_entity_id ? nameOf(ev.related_entity_id) : '',
    ...describeLifecycleEvidence(ev.evidence),
    entityDestination: directoryDestination(data, ev.entity_id),
    relatedDestination: directoryDestination(data, ev.related_entity_id),
  }));
}

function toLifecycleRow(record: LifecycleRecord): ExplorerRow {
  const kind = formatLifecycleEventKind(record.kind);
  const row: DataTableRow = {
    id: record.id,
    cells: {
      date: record.date || 'Undated',
      entity: record.entityName ? normalizeDisplayName(record.entityName) : 'Name not listed',
      change: kind,
      related: record.relatedName ? normalizeDisplayName(record.relatedName) : '—',
      evidence: truncateText(record.note, 160),
    },
    cellDestinations: { entity: record.entityDestination, related: record.relatedDestination },
    ...(record.sourceUrl
      ? { cellHrefs: { evidence: { url: record.sourceUrl, label: 'Read the law on GovInfo', external: true } } }
      : {}),
    sortValues: reportedSortValues({ date: record.date }),
  };
  return { ...row, _filterVal: kind, _searchBlob: `${buildSearchBlob(row)} ${record.note.toLowerCase()}` };
}

export function buildLifecycleExplorerDataset(
  records: LifecycleRecord[],
  scope: 'agencies' | 'entities'
): ExplorerDataset {
  const isAgencies = scope === 'agencies';
  const rows = [...records].sort((a, b) => b.date.localeCompare(a.date)).map(toLifecycleRow);
  return {
    title: isAgencies
      ? 'Explore federal agency reorganizations and lineage'
      : 'Explore organization name and identifier changes',
    subtitle: isAgencies
      ? 'Which agency replaced which, and when. Each row pairs one earlier agency with the agency that followed it.'
      : 'Colleges, companies, agencies and lobbyist records that closed, merged, split or changed names.',
    searchPlaceholder: isAgencies
      ? 'Search an agency or the one it replaced (e.g. Energy, Commerce)…'
      : 'Search a name or type of change (e.g. merged)…',
    sourceTable: isAgencies ? 'refspec.agency_events' : 'spicyentities.lifecycle_events',
    activeTab: 'default',
    filterLabel: 'Change type',
    filterOptions: topFilterOptions(rows.map((r) => r._filterVal || '')),
    sourceTotalRows: records.length,
    scannedRows: rows.length,
    columns: [
      { key: 'date', label: isAgencies ? 'Effective date' : 'Date recorded', mono: true },
      { key: 'entity', label: isAgencies ? 'Successor agency' : 'Organization or person' },
      { key: 'change', label: 'Change' },
      { key: 'related', label: isAgencies ? 'Predecessor' : 'Related record' },
      { key: 'evidence', label: isAgencies ? 'Basis for the date' : 'Source' },
    ],
    rows,
  };
}
