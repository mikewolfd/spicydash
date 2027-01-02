import type { GraphEdgeRecord } from '../../../types/graph.ts';
import type { LiveArchetypeDossier } from '../../../types/entities.ts';
import { escapeRegExp } from '../../../utils/civicPrimitives.ts';
import { normalizeDisplayName } from '../../../utils/displayNormalization.ts';
import { getAgencyNameVariants } from '../../../utils/federalAgencyMatching.ts';
import {
  cleanTreasuryAccountLabel,
  extractTreasuryAccountSymbol,
  matchesAgencyPrimaryCfr,
} from '../../../utils/federalAgencyProfile.ts';
import { isOpaqueEndpointId, toReaderEdge } from '../../../utils/relationshipPages.ts';
import type {
  RefspecAgencyRow,
  RefspecAliasRow,
  RefspecAtlasConceptRow,
} from '../../graph/graphTypes.ts';

export interface AgencyBudgetAccountItem {
  resource: string;
  symbol: string;
  availability: string;
  name: string;
}

/** The agency's own relationships, named ones first, worded as on the relationships page. */
export function humanizeAgencyRelatedEdges(
  allMatchedEdges: GraphEdgeRecord[]
): GraphEdgeRecord[] {
  const unnamedEnds = (e: GraphEdgeRecord) =>
    Number(isOpaqueEndpointId(e.subjectLabel)) + Number(isOpaqueEndpointId(e.objectLabel));
  return [...allMatchedEdges]
    .sort(
      (a, b) =>
        unnamedEnds(a) - unnamedEnds(b) || Number(!a.roleDetail) - Number(!b.roleDetail)
    )
    .slice(0, 40)
    .map(toReaderEdge);
}

const isTasScheme = (scheme: string): boolean => scheme.includes('treasury-account-symbol');
const isSelfAgencyConcept = (scheme: string): boolean => scheme.includes('us-civic-agencies');

const normalizeAccountName = (raw: string): string =>
  raw
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/\bu\.?s\.?(?=\s|$)|\bunited states\b/g, ' ')
    .replace(/[^a-z0-9,]+/g, ' ')
    .replace(/\s*,\s*(?:the )?/g, ',')
    .trim()
    .replace(/^the /, '');

const treasuryAgencyCode = (resource: string): string =>
  resource.match(/^urn:ref:treasury-account:(\d{3})/i)?.[1] ?? '';

/**
 * Finds an agency's Treasury accounts. Labels read "Owner — Account title, Bureau, Department",
 * so an account belongs to an agency when it carries the three-digit Treasury code the agency
 * owns, or when the agency's whole name is one of the comma-separated parts.
 */
export function matchTreasuryAccounts(
  accounts: RefspecAtlasConceptRow[],
  agencyName: string
): RefspecAtlasConceptRow[] {
  const names = new Set(getAgencyNameVariants(agencyName).map(normalizeAccountName));
  const parsed = accounts.map((account) => {
    const divider = account.pref_label.indexOf(' — ');
    return {
      account,
      code: treasuryAgencyCode(account.resource),
      owner: normalizeAccountName(divider > 0 ? account.pref_label.slice(0, divider) : ''),
      title: normalizeAccountName(
        divider > 0 ? account.pref_label.slice(divider + 3) : account.pref_label
      ),
    };
  });
  const ownCodes = new Set(
    parsed.filter((p) => p.code && names.has(p.owner)).map((p) => p.code)
  );
  return parsed
    .filter(
      (p) => ownCodes.has(p.code) || [...names].some((name) => `,${p.title},`.includes(`,${name},`))
    )
    .map((p) => p.account);
}

/** Whole-name match, so "Labor Department" is not found inside a longer word or phrase part. */
function buildNamePatterns(names: string[]): RegExp[] {
  return names
    .filter((name) => name.length >= 8)
    .map((name) => new RegExp(`(?<![\\w-])${escapeRegExp(name)}(?![\\w-])`, 'i'));
}

export function matchAgencyAtlasConcepts(
  atlasConcepts: RefspecAtlasConceptRow[],
  agency: RefspecAgencyRow,
  agencyName: string
): {
  matchedLegalConcepts: RefspecAtlasConceptRow[];
  matchedBudgetAccounts: AgencyBudgetAccountItem[];
} {
  const namePatterns = buildNamePatterns(getAgencyNameVariants(agencyName));
  const legalConcepts = atlasConcepts.filter((c) => {
    if (isTasScheme(c.scheme) || isSelfAgencyConcept(c.scheme)) return false;
    return (
      namePatterns.some((pattern) => pattern.test(c.pref_label)) ||
      (c.scheme.includes('cfr-subject-index') &&
        matchesAgencyPrimaryCfr(c.resource, agency.short_name, agency.regulations_gov_codes))
    );
  });

  const seenLegalKey = new Set<string>();
  const matchedLegalConcepts = legalConcepts
    .sort((a, b) => {
      const rank = (s: string) =>
        s.includes('cfr-subject-index')
          ? 0
          : s.includes('courtlistener')
            ? 1
            : s.includes('crs-legislative')
              ? 2
              : 3;
      const rDiff = rank(a.scheme) - rank(b.scheme);
      if (rDiff !== 0) return rDiff;
      const aPrimary = matchesAgencyPrimaryCfr(
        a.resource,
        agency.short_name,
        agency.regulations_gov_codes
      )
        ? 0
        : 1;
      const bPrimary = matchesAgencyPrimaryCfr(
        b.resource,
        agency.short_name,
        agency.regulations_gov_codes
      )
        ? 0
        : 1;
      if (aPrimary !== bPrimary) return aPrimary - bPrimary;
      return a.resource.localeCompare(b.resource, undefined, { numeric: true });
    })
    .filter((c) => {
      const k = `${c.scheme}::${c.pref_label.trim().toLowerCase()}`;
      if (seenLegalKey.has(k)) return false;
      seenLegalKey.add(k);
      return true;
    });

  const seenTasKey = new Set<string>();
  const matchedBudgetAccounts = matchTreasuryAccounts(
    atlasConcepts.filter((c) => isTasScheme(c.scheme)),
    agencyName
  )
    .map((c) => {
      const parsed = extractTreasuryAccountSymbol(c.resource);
      const cleanName = cleanTreasuryAccountLabel(c.pref_label, agencyName);
      return {
        resource: c.resource,
        symbol: parsed?.symbol || '-',
        availability: parsed?.availability || 'Treasury account',
        name: cleanName,
      };
    })
    .filter((a) => {
      const k = `${a.symbol}::${a.name.toLowerCase()}`;
      if (seenTasKey.has(k)) return false;
      seenTasKey.add(k);
      return true;
    })
    .sort((a, b) => a.name.localeCompare(b.name) || a.symbol.localeCompare(b.symbol));

  return { matchedLegalConcepts, matchedBudgetAccounts };
}

const ALIAS_KINDS: Record<string, string | undefined> = {
  same: 'Alternate name',
  partOf: 'Part of this agency',
};

/** The registry keeps names as lower-case search keys without punctuation. */
function formatAliasName(nameKey: string): string {
  return normalizeDisplayName(
    nameKey.replace(/(\w) s(?=\s|$)/g, "$1's").replace(/\s+of$/i, '')
  );
}

/** True when an agency is abolished / succeeded by another federal entity (e.g., OFHEO -> FHFA in 2008). */
export function isAbolishedAgency(agency: RefspecAgencyRow): boolean {
  return agency.current_successors.length > 0;
}

/** Label abolished sub-agencies explicitly with successor name (and 2008 for OFHEO -> FHFA). */
export function abolishedAgencyNote(
  agency: RefspecAgencyRow,
  allAgencies: readonly RefspecAgencyRow[]
): string {
  const successorNames = agency.current_successors
    .map((iri) => allAgencies.find((a) => a.resource_iri === iri))
    .filter((a): a is RefspecAgencyRow => Boolean(a))
    .map((a) => a.short_name || a.name);
  const year =
    agency.short_name?.toUpperCase() === 'OFHEO' || /ofheo|federal-housing-enterprise-oversight/i.test(agency.slug)
      ? ' 2008'
      : '';
  return successorNames.length > 0
    ? `Abolished${year} (succeeded by ${successorNames.join(', ')})`
    : `Abolished${year}`;
}

export function buildAgencyHierarchyTable(
  agencies: RefspecAgencyRow[],
  agency: RefspecAgencyRow,
  registryNames: RefspecAliasRow[]
): LiveArchetypeDossier['tables'][number] | null {
  const links = agencies.flatMap((other) => {
    const id = other.resource_iri;
    const isChild = other.parent === agency.resource_iri;
    const childAbolished = isChild && isAbolishedAgency(other);
    const kind =
      id === agency.parent
        ? 'Parent agency'
        : isChild
          ? childAbolished
            ? `Former component — ${abolishedAgencyNote(other, agencies)}`
            : 'Component'
          : agency.current_successors.includes(id)
            ? 'Successor'
            : other.current_successors.includes(agency.resource_iri)
              ? 'Predecessor'
              : '';
    if (!kind) return [];
    return [
      {
        id,
        cells: { name: other.name, kind, code: other.short_name || '—' },
        cellDestinations: {
          name: {
            kind: 'archetype' as const,
            archetype: 'federal-agency' as const,
            key: id,
          },
        },
      },
    ];
  });
  const activeFirst = [...links].sort((a, b) => {
    const aFormer = a.cells.kind.startsWith('Former component') ? 1 : 0;
    const bFormer = b.cells.kind.startsWith('Former component') ? 1 : 0;
    return aFormer - bFormer;
  });
  const labels = registryNames.map((al) => ({
    id: al.alias_id,
    cells: {
      name: formatAliasName(al.name_key),
      kind: ALIAS_KINDS[al.fr_relation] ?? 'Related name',
      code: '—',
    },
  }));
  if (!activeFirst.length && !labels.length) return null;
  return {
    id: 'agency-subagencies',
    title: 'Agency history and organization',
    subtitle:
      'Official federal agency records distinguishing active components, former/abolished agencies, alternate names, and transfers of responsibility.',
    sourceTable: 'refspec.agency-registry-organizations',
    columns: [
      { key: 'name', label: 'Agency or name' },
      { key: 'kind', label: 'Relationship' },
      { key: 'code', label: 'Short name' },
    ],
    rows: [...activeFirst, ...labels],
  };
}

export function buildAgencyDdkTables(params: {
  agency: RefspecAgencyRow;
  key: string;
  agencyName: string;
  orgId: string | undefined;
  registryNamesCount: number;
  otherNamesCount: number;
  matchedConceptsCount: number;
  matchedOiraCount: number;
  matchedGaoCount: number;
  matchedFccCount: number;
}): LiveArchetypeDossier['ddkTables'] {
  const ddkTables: LiveArchetypeDossier['ddkTables'] = [
    {
      tableName: 'refspec.agency-registry-organizations',
      plainRole: 'Federal agencies, sub-agencies, and official codes',
      filterHint: `resource_iri = '${params.agency.resource_iri ?? params.key}'`,
    },
  ];
  if (params.registryNamesCount) {
    ddkTables.push({
      tableName: 'refspec.agency-registry-aliases',
      plainRole: 'Alternate names and component mappings',
      filterHint: "fr_resource = '" + params.agency.resource_iri + "'",
    });
  }
  if (params.otherNamesCount) {
    ddkTables.push({
      tableName: 'spicyentities.entity_labels',
      plainRole: 'Names attached to the agency identifier',
      filterHint: "entity_id = '" + params.orgId + "'",
    });
  }
  if (params.matchedConceptsCount > 0) {
    ddkTables.push({
      tableName: 'atlas-concepts',
      plainRole: 'CFR parts and legal subject terms mapped to federal agencies',
      filterHint: `pref_label ILIKE '%${params.agencyName.replace(/'/g, '')}%'`,
    });
  }
  if (params.matchedOiraCount > 0) {
    ddkTables.push({
      tableName: 'oira_reviews',
      plainRole: 'White House OIRA rulemaking reviews and RIN dockets',
      filterHint: `agency_name ILIKE '%${params.agencyName.replace(/'/g, '')}%'`,
    });
  }
  if (params.matchedGaoCount > 0) {
    ddkTables.push({
      tableName: 'gao_recommendations',
      plainRole: 'GAO audit recommendations by federal agency',
      filterHint: `agency ILIKE '%${params.agencyName.replace(/'/g, '')}%'`,
    });
  }
  if (params.matchedFccCount > 0) {
    ddkTables.push({
      tableName: 'fcc_filings',
      plainRole: 'FCC Electronic Comment Filing System (ECFS) public submissions',
      filterHint: `ORDER BY date_received DESC`,
    });
  }
  return ddkTables;
}
