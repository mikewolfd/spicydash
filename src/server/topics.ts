import type { AtlasConceptHit, DataTableSection, LiveArchetypeDossier, RollupMode } from '../types/civic.ts';
import { composeCongressBillUrl } from '../utils/officialUrlComposer.ts';

export type Bill = { bill_id: string; subjects: string[] };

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

export async function topicProfile(entries: AtlasConceptHit[], rollupMode: RollupMode,
  getBills: () => Promise<Bill[]>): Promise<LiveArchetypeDossier> {
  const title = entries.find(entry => /[a-z]/.test(entry.label))?.label ?? entries[0].label;
  const vocabularies = new Set(entries.map(entry => entry.scheme)).size;
  const terms = new Set(entries.filter(e => e.scheme.endsWith(':crs-legislative-subject-terms')).map(e => e.label));
  const links = entries.flatMap(from => from.related.map(to => ({ from, to })));
  const cross = links.filter(({ to }) => to.crossVocabulary).length;
  const codes = (entry: AtlasConceptHit) => entry.codes.join(', ') || '—';
  const tables: DataTableSection[] = [{
    id: 'topic-classifications', title: 'How agencies use this term',
    subtitle: 'Each row is a separate RefSpec entry. A shared label can have different meanings in different sources.',
    sourceTable: 'refspec.atlas-concepts',
    columns: [{ key: 'source', label: 'Vocabulary' }, { key: 'code', label: 'Code' },
      { key: 'meaning', label: 'Published definition' }],
    rows: entries.map(entry => ({
      id: entry.resource,
      cells: { source: entry.schemeShortName, code: codes(entry), meaning: entry.definition || '—' },
      cellSubtext: { source: entry.resource },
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
      tables.push({
        id: 'topic-bills', title: 'Legislation by Congress', sourceTable: 'bill_subjects',
        subtitle: 'Counts include each bill or resolution once when its subject list contains the exact legislative term. The archive covers part of Congress.gov. Examples open the official bill page.',
        columns: [{ key: 'congress', label: 'Congress' }, { key: 'count', label: 'Bills and resolutions' },
          { key: 'example', label: 'Example on Congress.gov' }],
        rows: groups.map(([congress, ids]) => {
          const id = ids.values().next().value!;
          const link = composeCongressBillUrl(id);
          return {
            id: String(congress),
            cells: { congress: String(congress), count: ids.size.toLocaleString('en-US'), example: id },
            cellHrefs: link ? { example: { url: link.url, label: link.label } } : undefined,
          };
        }),
      });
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
      subtitle: 'These relationships come from RefSpec. The direction runs from the classification on the left to the term on the right.',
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
    identifiersHeading: 'RefSpec classifications',
    identifiers: entries.map(entry => ({ label: entry.schemeShortName, value: entry.codes.join(', ') || entry.label, system: 'plain' })),
    stats, relationships: [], tables, ddkTables: ddkTables.map(ref => ({ ...ref, whereSql: ref.filterHint })),
  };
}
