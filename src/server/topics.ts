import type { RollupMode } from '../types/navigation.ts';
import type { DataTableSection } from '../types/visualizations.ts';
import type { AtlasConceptHit } from '../types/graph.ts';
import type { LiveArchetypeDossier } from '../types/entities.ts';
import {
  formatBillIdLabel,
  formatCongressFilter,
  formatCongressSession,
  formatOrdinal,
} from '../utils/civicPrimitives.ts';
import { composeCongressBillUrl } from '../utils/officialUrlComposer.ts';
import { logDegradedRead } from './logger.ts';

export type Bill = { bill_id: string; subjects: string[] };

export interface BillSummaryMeta {
  title?: string;
  sponsor?: string;
  latestActionDate?: string;
  latestActionText?: string;
}

export {
  formatBillIdLabel,
  formatCongressFilter,
  formatCongressSession,
  formatOrdinal,
};

export function subjectBills(bills: Bill[], labels: Set<string>) {
  const byCongress = new Map<number, Set<string>>();
  const ids = new Set<string>();
  for (const { bill_id, subjects } of bills) {
    if (!bill_id || !subjects?.some(s => labels.has(s))) continue;
    const congress = Number(bill_id.split('-')[0]);
    if (!Number.isInteger(congress) || ids.has(bill_id)) continue;
    ids.add(bill_id);
    const set = byCongress.get(congress) ?? new Set<string>();
    set.add(bill_id);
    byCongress.set(congress, set);
  }
  return { count: ids.size, groups: Array.from(byCongress).sort(([a],[b]) => b - a) };
}

const RECENT_BILLS_SHOWN = 40;

/** Search text the bill table reads as "this subject exactly", so its list matches the count. */
export function exactSubjectQuery(subject: string): string {
  return `subject:"${subject}"`;
}

/**
 * Every bill of the newest Congress, plus older Congresses until the list can be
 * filled. Whole Congresses only: their bills are in no date order, so stopping
 * partway would drop bills newer than the ones shown.
 */
export function pickRecentBillIds(groups: [number, Set<string>][]): string[] {
  const ids: string[] = [];
  for (const [, billIds] of groups) {
    if (ids.length >= RECENT_BILLS_SHOWN) break;
    ids.push(...billIds);
  }
  return ids;
}

function buildBillsByCongressTable(
  title: string,
  subject: string,
  groups: [number, Set<string>][],
  metaMap: ReadonlyMap<string, BillSummaryMeta>
): DataTableSection {
  return {
    id: 'topic-bills', title: 'Legislation by Congress', sourceTable: 'bill_subjects',
    subtitle: 'Select any Congress or bill count to browse the matching legislation, or select a sample bill to open its legislative profile.',
    columns: [
      { key: 'congress', label: 'Congress' },
      { key: 'count', label: 'Bills and resolutions', align: 'right', mono: true },
      { key: 'example', label: 'Sample bill' },
      { key: 'official', label: 'Official source' },
    ],
    rows: groups.map(([congress, ids]) => {
      const idList = Array.from(ids);
      const id = idList.find((bid) => metaMap.has(bid)) ?? idList[0];
      const meta = metaMap.get(id);
      const link = composeCongressBillUrl(id);
      const filterLabel = formatCongressFilter(congress);
      return {
        id: String(congress),
        cells: {
          congress: formatCongressSession(congress),
          count: ids.size.toLocaleString('en-US'),
          example: formatBillIdLabel(id),
          official: 'Congress.gov',
        },
        cellSubtext: meta?.title ? { example: meta.title.slice(0, 88) } : undefined,
        cellDestinations: {
          congress: {
            kind: 'dashboard',
            insightId: 'bill-version-changes',
            label: `Browse ${filterLabel} bills`,
            explorer: { tab: 'bills', filter: filterLabel, query: '' },
          },
          count: {
            kind: 'dashboard',
            insightId: 'bill-version-changes',
            label: `Browse ${ids.size.toLocaleString('en-US')} ${title} bills in the ${filterLabel}`,
            explorer: { tab: 'bills', filter: filterLabel, query: exactSubjectQuery(subject) },
          },
          example: {
            kind: 'archetype',
            archetype: 'bill-diff',
            key: id,
            label: `Open bill profile for ${formatBillIdLabel(id)}`,
          },
        },
        cellHrefs: link ? { official: { url: link.url, label: link.label, external: true } } : undefined,
      };
    }),
  };
}

function buildRecentBillsTable(
  title: string,
  subject: string,
  billIds: string[],
  metaMap: ReadonlyMap<string, BillSummaryMeta>
): DataTableSection {
  const dateOf = (id: string) => metaMap.get(id)?.latestActionDate ?? '';
  const shown = [...billIds]
    .sort((a, b) => dateOf(b).localeCompare(dateOf(a)) || Number(b.split('-')[0]) - Number(a.split('-')[0]))
    .slice(0, RECENT_BILLS_SHOWN);
  const dated = shown.some((id) => dateOf(id));
  return {
    id: 'topic-recent-bills',
    title: dated ? 'Recent bills and resolutions' : 'Bills and resolutions from the latest Congress',
    subtitle: dated
      ? `Bills listed under “${title}”, by date of latest action, newest first. Select a bill to open its profile.`
      : `Bills listed under “${title}”. Titles and dates could not be loaded just now, so these are in no particular order.`,
    sourceTable: 'bill_subjects',
    columns: [
      { key: 'bill', label: 'Bill', mono: true },
      { key: 'title', label: 'Title and sponsor' },
      { key: 'congress', label: 'Congress' },
      { key: 'action', label: 'Latest action' },
      { key: 'official', label: 'Official source' },
    ],
    rows: shown.map((billId) => {
      const meta = metaMap.get(billId);
      const congress = Number(billId.split('-')[0]);
      const billLabel = formatBillIdLabel(billId);
      const filterLabel = formatCongressFilter(congress);
      const link = composeCongressBillUrl(billId);
      const profile = {
        kind: 'archetype' as const,
        archetype: 'bill-diff' as const,
        key: billId,
        label: `Open bill profile for ${billLabel}`,
      };
      return {
        id: `recent-${billId}`,
        cells: {
          bill: billLabel,
          title: meta?.title || 'Title not loaded',
          congress: formatCongressSession(congress),
          action: meta?.latestActionDate || 'Date not listed',
          official: link ? 'Congress.gov' : 'Not reported',
        },
        cellSubtext: meta?.sponsor ? { title: `Sponsor: ${meta.sponsor}` } : undefined,
        cellDestinations: {
          bill: profile,
          title: profile,
          congress: {
            kind: 'dashboard',
            insightId: 'bill-version-changes',
            label: `Browse ${title} bills in the ${filterLabel}`,
            explorer: { tab: 'bills', filter: filterLabel, query: exactSubjectQuery(subject) },
          },
        },
        cellHrefs: link
          ? { official: { url: link.url, label: link.label, external: true } }
          : undefined,
      };
    }),
  };
}

export async function topicProfile(
  entries: AtlasConceptHit[],
  rollupMode: RollupMode,
  getBills: () => Promise<Bill[]>,
  getBillMeta?: (ids: string[]) => Promise<Map<string, BillSummaryMeta>>
): Promise<LiveArchetypeDossier> {
  const title = entries.find(entry => /[a-z]/.test(entry.label))?.label ?? entries[0].label;
  const vocabularies = new Set(entries.map(entry => entry.scheme)).size;
  const terms = new Set(entries.filter(e => e.scheme.endsWith(':crs-legislative-subject-terms')).map(e => e.label));
  const links = entries.flatMap(from => from.related.map(to => ({ from, to })));
  const cross = links.filter(({ to }) => to.crossVocabulary).length;
  const codes = (entry: AtlasConceptHit) => entry.codes.join(', ') || 'None';
  const tables: DataTableSection[] = [{
    id: 'topic-classifications', title: 'How agencies use this term',
    subtitle: 'Each row comes from a different federal glossary or code system. A shared label can carry different meanings across agencies.',
    sourceTable: 'refspec.atlas-concepts',
    columns: [{ key: 'source', label: 'Vocabulary' }, { key: 'code', label: 'Code' },
      { key: 'meaning', label: 'Published definition' }],
    rows: entries.map(entry => ({
      id: entry.resource,
      cells: { source: entry.schemeShortName, code: codes(entry), meaning: entry.definition || 'Not reported' },
    })),
  }];
  const quote = (value: string) => "'" + value.replaceAll("'", "''") + "'";
  const resources = entries.map(e => quote(e.resource)).join(', ');
  const ddkTables = [
    { tableName: 'refspec.atlas-concepts', plainRole: 'Official terms and codes', filterHint: 'resource IN (' + resources + ')' },
    { tableName: 'refspec.atlas-relations', plainRole: 'Relationships between terms', filterHint: 'subject IN (' + resources + ')' },
  ];
  const stats: LiveArchetypeDossier['stats'] = [
    { label: 'Classifications', value: String(entries.length), targetSectionId: 'topic-classifications',
      plainNote: 'Individual source entries', stafferNote: 'Distinct resource IDs' },
  ];
  if (terms.size) {
    // One subject term stands behind the count; its own spelling is what bills list.
    const subject = [...terms][0];
    ddkTables.push({ tableName: 'bill_subjects', plainRole: 'Legislation listed under this subject',
      filterHint: Array.from(terms, term => 'list_contains(subjects, ' + quote(term) + ')').join(' OR ') });
    const bills = await getBills();
    if (bills.length) {
      const { count, groups } = subjectBills(bills, terms);
      if (count) {
        stats.push({ label: 'Bills and resolutions', value: count.toLocaleString('en-US'),
          targetSectionId: 'topic-bills', scopeNote: 'Partial archive · exact subject',
          plainNote: 'Distinct bill IDs with this subject', stafferNote: 'Distinct bill_id' });
      }
      const recentIds = pickRecentBillIds(groups);
      const metaMap = getBillMeta
        ? await getBillMeta(recentIds).catch((err) => {
            logDegradedRead('topics', 'getBillMeta', err);
            return new Map<string, BillSummaryMeta>();
          })
        : new Map<string, BillSummaryMeta>();

      tables.push(buildBillsByCongressTable(title, subject, groups, metaMap));
      if (recentIds.length > 0) tables.push(buildRecentBillsTable(title, subject, recentIds, metaMap));
    } else {
      tables.push({ id: 'topic-bills', title: 'Legislation by Congress', subtitle: 'The bill subject file could not be verified. Try again later.',
        fetchFailed: true, columns: [], rows: [] });
    }
  }
  if (links.length) {
    stats.push({ label: 'Related terms', value: String(links.length), targetSectionId: 'topic-relations',
      scopeNote: cross + ' across vocabularies', plainNote: 'Published relationships', stafferNote: 'Outgoing statements' });
    tables.push({
      id: 'topic-relations', title: 'Related terms', sourceTable: 'refspec.atlas-relations',
      subtitle: 'Published links between official government terms. Each row reads from the classification on the left to the related term on the right.',
      columns: [{ key: 'from', label: 'Classification' }, { key: 'predicate', label: 'Relationship' },
        { key: 'term', label: 'Related term' }, { key: 'scheme', label: 'Vocabulary' }],
      rows: links.map(({ from, to }, i) => ({
        id: String(i), cells: { from: [from.schemeShortName, ...from.codes].join(' · '),
          predicate: to.predicate, term: to.targetLabel, scheme: to.targetScheme },
        cellDestinations: { term: to.targetLabel.toLowerCase() === title.toLowerCase() ? { kind: 'none' }
          : { kind: 'archetype', archetype: 'atlas-concept', key: to.targetResource } },
      })),
    });
  }
  return {
    key: title, title, archetype: 'atlas-concept', archetypeLabel: 'Policy topic', engineGroup: 'legal-policy',
    subtitle: vocabularies === 1 ? entries[0].schemeShortName : vocabularies + ' official vocabularies',
    plainSummary: entries.find(e => e.definition)?.definition ?? '',
    whyItMatters: '', catalogSources: terms.size ? ['refspec','spicygov'] : ['refspec'],
    servingTable: 'atlas-concepts', rollupMode, supportsParentRollup: false, conflictCount: 0,
    identifiersHeading: 'Official classifications',
    identifiers: entries.map(entry => ({ label: entry.schemeShortName, value: entry.codes.join(', ') || entry.label, system: 'plain' })),
    stats, relationships: [], tables, ddkTables: ddkTables.map(ref => ({ ...ref, whereSql: ref.filterHint })),
  };
}
