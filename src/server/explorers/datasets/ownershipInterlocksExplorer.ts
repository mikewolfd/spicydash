import type { EntityArchetypeId } from '../../../types/navigation.ts';
import { formatCleanDateToken } from '../../../utils/civicLabelFormatters.ts';
import { cleanRoleDetail, normalizeDisplayName } from '../../../utils/displayNormalization.ts';
import { formatRelationshipLabel } from '../../../utils/formatters.ts';
import { getMultiCatalogData } from '../../graph/graphStore.ts';
import {
  topFilterOptions,
  type ExplorerDataset,
  type ExplorerMultiCatalogData,
  type ExplorerRow,
} from '../explorerCore.ts';
import { NOT_REPORTED } from '../../reportedText.ts';
import { tenPercentStakesFilter } from '../../tableFilterNames.ts';

type Edge = ExplorerMultiCatalogData['edges'][number];

const BOARD_RELATIONSHIPS = new Set(['director_of', 'officer_of']);
const INSIDER_RELATIONSHIPS = new Set([...BOARD_RELATIONSHIPS, 'ten_percent_owner_of']);

/** How many other companies to name beside a person before saying "and N more". */
const OTHER_COMPANIES_NAMED = 3;

function companiesBySubject(edges: Edge[]): Map<string, Map<string, string>> {
  const bySubject = new Map<string, Map<string, string>>();
  for (const e of edges) {
    const companies = bySubject.get(e.subjectId) ?? new Map<string, string>();
    companies.set(e.objectId, normalizeDisplayName(e.objectLabel));
    bySubject.set(e.subjectId, companies);
  }
  return bySubject;
}

function describeOtherCompanies(companies: Map<string, string>, companyId: string): string {
  const others = Array.from(companies)
    .filter(([id]) => id !== companyId)
    .map(([, name]) => name);
  if (others.length === 0) return 'None on file';
  const named = others.slice(0, OTHER_COMPANIES_NAMED).join('; ');
  const extra = others.length - OTHER_COMPANIES_NAMED;
  return extra > 0 ? `${named}; and ${extra.toLocaleString('en-US')} more` : named;
}

/** The people and firms that are a director or officer of two or more companies. */
function sharedBoardMembers(edges: Edge[]): Set<string> {
  const seats = companiesBySubject(edges.filter((e) => BOARD_RELATIONSHIPS.has(e.relationshipType)));
  return new Set(Array.from(seats).filter(([, companies]) => companies.size > 1).map(([id]) => id));
}

/**
 * One row per insider link between a person or firm and a company. Those who hold a
 * seat at several companies come first: they are what connects the boards. Then come other
 * insiders, those tied to the most companies first.
 */
export function transformInsiderLinkRows(edges: Edge[]): ExplorerRow[] {
  const insiderEdges = edges.filter((e) => INSIDER_RELATIONSHIPS.has(e.relationshipType));
  const companies = companiesBySubject(insiderEdges);
  const shared = sharedBoardMembers(insiderEdges);
  const companyCount = (e: Edge) => companies.get(e.subjectId)?.size ?? 0;
  return insiderEdges
    .sort(
      (a, b) =>
        Number(shared.has(b.subjectId)) - Number(shared.has(a.subjectId)) ||
        companyCount(b) - companyCount(a) ||
        a.subjectLabel.localeCompare(b.subjectLabel) ||
        a.objectLabel.localeCompare(b.objectLabel)
    )
    .map((e): ExplorerRow => {
      const subject = normalizeDisplayName(e.subjectLabel);
      const relation = formatRelationshipLabel(e.relationshipType);
      const role = cleanRoleDetail(e.roleDetail, subject);
      return {
        id: `insider-${e.key}`,
        _filterVal: relation,
        ...(e.relationshipType === 'ten_percent_owner_of'
          ? { _extraFilterVals: [tenPercentStakesFilter(e.subjectLabel)] }
          : {}),
        cells: {
          subject,
          relation,
          object: normalizeDisplayName(e.objectLabel),
          others: describeOtherCompanies(companies.get(e.subjectId) ?? new Map(), e.objectId),
          companies: companyCount(e).toLocaleString('en-US'),
          dates: formatCleanDateToken(e.validFrom) || NOT_REPORTED,
        },
        ...(role ? { cellSubtext: { relation: role } } : {}),
        cellDestinations: {
          subject: {
            kind: 'archetype',
            archetype: (e.subjectKind === 'person' ? 'corporate-insider' : 'corporate-family') as EntityArchetypeId,
            key: e.subjectId,
          },
          object: { kind: 'archetype', archetype: 'corporate-family', key: e.objectId },
        },
        sortValues: { companies: companyCount(e), dates: e.validFrom || '' },
      };
    });
}

export async function loadOwnershipInterlocksExplorer(): Promise<ExplorerDataset> {
  const { edges, boardEdges } = await getMultiCatalogData();
  const links = [...edges, ...boardEdges];
  const rows = transformInsiderLinkRows(links);
  const hasPeople = links.some((e) => INSIDER_RELATIONSHIPS.has(e.relationshipType) && e.subjectKind === 'person');
  return {
    title: 'Board seats and large shareholdings',
    subtitle:
      'Directors, officers, and owners of more than 10%, from insider reports to the SEC (Forms 3, 4, and 5). Those with a board seat or office at more than one company come first.',
    searchPlaceholder: hasPeople ? 'Search company, executive, or investor name…' : 'Search company or investment firm name…',
    sourceTable: 'spicyentities.projected_relationships',
    activeTab: 'default',
    filterLabel: 'Relationship type',
    filterOptions: topFilterOptions(rows.map((r) => r._filterVal || '')),
    sourceTotalRows: rows.length,
    scannedRows: rows.length,
    ...(hasPeople
      ? {}
      : { scopeNote: 'The source lists firms and other organizations only. Individual directors and executives are not in it.' }),
    columns: [
      { key: 'subject', label: hasPeople ? 'Person or organization' : 'Insider (organization)' },
      { key: 'relation', label: 'Relationship' },
      { key: 'object', label: 'Company' },
      { key: 'others', label: 'Also tied to' },
      { key: 'companies', label: 'Companies in all', align: 'right', mono: true },
      { key: 'dates', label: 'First reported', mono: true },
    ],
    rows,
  };
}
