import type { GraphEdgeRecord } from '../../../types/graph.ts';
import type { LiveArchetypeDossier } from '../../../types/entities.ts';
import {
  cleanTreasuryAccountLabel,
  extractTreasuryAccountSymbol,
  matchesAgencyPrimaryCfr,
} from '../../../utils/federalAgencyProfile.ts';
import { countUnnamedEndpoints, formatEdgeForReader } from '../../graph/edgeLabels.ts';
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

const MAX_AGENCY_RELATED_EDGES = 40;

/** Picks an agency's relationships to show: named records first, then those with a stated role. */
export function humanizeAgencyRelatedEdges(
  allMatchedEdges: GraphEdgeRecord[]
): GraphEdgeRecord[] {
  return [...allMatchedEdges]
    .sort(
      (a, b) =>
        countUnnamedEndpoints(a) - countUnnamedEndpoints(b) ||
        Number(!a.roleDetail) - Number(!b.roleDetail)
    )
    .slice(0, MAX_AGENCY_RELATED_EDGES)
    .map(formatEdgeForReader);
}

export function matchAgencyAtlasConcepts(
  atlasConcepts: RefspecAtlasConceptRow[],
  agency: RefspecAgencyRow,
  agencyName: string,
  lowerVariants: string[]
): {
  matchedLegalConcepts: RefspecAtlasConceptRow[];
  matchedBudgetAccounts: AgencyBudgetAccountItem[];
} {
  const rawMatchedConcepts = atlasConcepts.filter((c) => {
    const lbl = c.pref_label.toLowerCase();
    const nameHit = lowerVariants.some((v) => v.length >= 8 && lbl.includes(v));
    const cfrHit =
      c.scheme.includes('cfr-subject-index') &&
      matchesAgencyPrimaryCfr(c.resource, agency.short_name, agency.regulations_gov_codes);
    return nameHit || cfrHit;
  });

  const isTasScheme = (scheme: string) => scheme.includes('treasury-account-symbol');
  const isSelfAgencyConcept = (scheme: string) => scheme.includes('us-civic-agencies');

  const seenLegalKey = new Set<string>();
  const matchedLegalConcepts = rawMatchedConcepts
    .filter((c) => !isTasScheme(c.scheme) && !isSelfAgencyConcept(c.scheme))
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
  const matchedBudgetAccounts = rawMatchedConcepts
    .filter((c) => isTasScheme(c.scheme))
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

export function buildAgencyHierarchyTable(
  agencies: RefspecAgencyRow[],
  agency: RefspecAgencyRow,
  registryNames: RefspecAliasRow[]
): LiveArchetypeDossier['tables'][number] | null {
  const links = agencies.flatMap((other) => {
    const id = other.resource_iri;
    const kind =
      id === agency.parent
        ? 'Parent agency'
        : other.parent === agency.resource_iri
          ? 'Component'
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
  const labels = registryNames.map((al) => ({
    id: al.alias_id,
    cells: {
      name: al.name_key,
      kind: al.fr_relation === 'same' ? 'Alternate name' : 'Part of this agency',
      code: '—',
    },
  }));
  if (!links.length && !labels.length) return null;
  return {
    id: 'agency-subagencies',
    title: 'Agency history and organization',
    subtitle:
      'Official federal agency records distinguishing alternate names, organizational units, and transfers of responsibility.',
    sourceTable: 'refspec.agency-registry-organizations',
    columns: [
      { key: 'name', label: 'Agency or name' },
      { key: 'kind', label: 'Relationship' },
      { key: 'code', label: 'Short name' },
    ],
    rows: [...links, ...labels],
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
