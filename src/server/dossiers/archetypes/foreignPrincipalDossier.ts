import { countOf, joinNamesUpTo } from '../../../utils/joinNames.ts';
import type { ArchetypeSpec } from '../../../data/archetypeRegistry.ts';
import type { CoverageState } from '../../../types/coverage.ts';
import type { RollupMode } from '../../../types/navigation.ts';
import type { DataTableSection } from '../../../types/visualizations.ts';
import type { LiveArchetypeDossier } from '../../../types/entities.ts';
import { asString as s } from '../../../utils/civicPrimitives.ts';
import { formatCleanDateToken } from '../../../utils/civicLabelFormatters.ts';
import { formatCoverageStatDisplay } from '../../../utils/coverageDisplay.ts';
import { normalizeDisplayName } from '../../../utils/displayNormalization.ts';
import { kindKey, type FiledTable, type LookupTable } from '../../core/lookupFiles.ts';
import { titleCaseOrg } from '../../insights/core/coreTypes.ts';
import { readFiledRows, readKeyedRows } from '../keyedReads.ts';
import { buildCandidateMatchesDossier } from '../dossierContext.ts';
import {
  parseDossierSortableDate,
  requireReadableSource,
  type RawDossierRow,
} from '../dossierHelpers.ts';

const MAX_REGISTRATIONS_SHOWN = 80;
const MAX_FILINGS_SHOWN = 60;

/**
 * What a key stands for: one foreign client, every client from a country, or every
 * client of one U.S. firm. A firm's registration number never identifies one client.
 */
export interface ForeignPrincipalScope {
  kind: 'principal' | 'country' | 'registrant';
  rows: RawDossierRow[];
}

const lowerText = (value: unknown): string => s(value).toLowerCase();

const clientKey = (registration: unknown, principal: unknown): string =>
  `${s(registration)}::${lowerText(principal)}`;

const principalKeyOf = (row: RawDossierRow): string =>
  `client:${lowerText(row.principal_name)}|${lowerText(row.country)}`;

export const FOREIGN_PRINCIPALS: FiledTable = {
  table: 'fara_foreign_principals',
  keyColumn: 'client',
  columns: [
    'source_record_id', 'registration_number', 'principal_name', 'country', 'registration_date',
    'termination_date', 'relationship_status',
  ],
  keysOf: (row) => [
    s(row.registration_number),
    kindKey('country', lowerText(row.country)),
    kindKey('name', lowerText(row.principal_name)),
    principalKeyOf(row),
  ],
  rowsPerFile: 100,
};

export const FARA_REGISTRANTS: FiledTable = {
  table: 'fara_registrants',
  keyColumn: 'registration_number',
  columns: ['registration_number', 'registrant_name'],
  keysOf: (row) => [s(row.registration_number)],
};

export const FARA_FILINGS: LookupTable = {
  table: 'fara_filings',
  keyColumn: 'registration_number',
  columns: [
    'registration_number', 'document_url', 'document_type', 'stamped_date', 'principal_name',
    'foreign_principal_observation_id',
  ],
};

const isTerminated = (row: RawDossierRow): boolean =>
  Boolean(s(row.termination_date)) || lowerText(row.relationship_status) === 'terminated';

export function resolveForeignPrincipalScope(
  principalRows: RawDossierRow[],
  key: string
): ForeignPrincipalScope | null {
  const wanted = key.trim().toLowerCase();
  if (!wanted) return null;
  const separator = wanted.indexOf('::');
  if (separator > 0) {
    const client = clientKey(wanted.slice(0, separator), wanted.slice(separator + 2));
    const named = principalRows.find((p) => clientKey(p.registration_number, p.principal_name) === client);
    if (!named) return null;
    // One client often hires several U.S. firms, each under its own registration number
    const rows = principalRows.filter(
      (p) =>
        lowerText(p.principal_name) === lowerText(named.principal_name) &&
        lowerText(p.country) === lowerText(named.country)
    );
    return { kind: 'principal', rows };
  }
  if (/^\d{1,6}$/.test(wanted)) {
    const rows = principalRows.filter((p) => s(p.registration_number) === wanted);
    if (rows.length === 0) return null;
    const names = new Set(rows.map((p) => lowerText(p.principal_name)));
    return { kind: names.size === 1 ? 'principal' : 'registrant', rows };
  }
  const countryRows = principalRows.filter((p) => lowerText(p.country) === wanted);
  if (countryRows.length > 0) return { kind: 'country', rows: countryRows };
  const rows = principalRows.filter((p) => lowerText(p.principal_name) === wanted);
  return rows.length > 0 ? { kind: 'principal', rows } : null;
}

/** Filings that name the client, apart from the firm's general filings that name nobody. */
function splitFilings(
  scope: ForeignPrincipalScope,
  filingRows: RawDossierRow[]
): { filings: RawDossierRow[]; unnamedCount: number } {
  const registrations = new Set(scope.rows.map((p) => s(p.registration_number)));
  const byNewest = (a: RawDossierRow, b: RawDossierRow) =>
    parseDossierSortableDate(s(b.stamped_date)) - parseDossierSortableDate(s(a.stamped_date));
  const firmFilings = filingRows.filter((f) => registrations.has(s(f.registration_number)));
  if (scope.kind === 'registrant') {
    return { filings: firmFilings.sort(byNewest), unnamedCount: 0 };
  }
  const recordIds = new Set(scope.rows.map((p) => s(p.source_record_id)).filter(Boolean));
  const clients = new Set(
    scope.rows.map((p) => clientKey(p.registration_number, p.principal_name))
  );
  const filings = firmFilings.filter(
    (f) =>
      recordIds.has(s(f.foreign_principal_observation_id)) ||
      (Boolean(s(f.principal_name)) &&
        clients.has(clientKey(f.registration_number, f.principal_name)))
  );
  return {
    filings: filings.sort(byNewest),
    unnamedCount: firmFilings.filter((f) => !s(f.principal_name)).length,
  };
}

function buildRegistrationsTable(
  scope: ForeignPrincipalScope,
  registrantName: (registration: string) => string
): DataTableSection {
  const total = scope.rows.length;
  const showsSeveralClients = scope.kind !== 'principal';
  // On the page of one firm, naming that firm on every row says nothing.
  const isOneFirm = scope.kind === 'registrant';
  return {
    id: isOneFirm ? 'fara-clients' : 'fara-registrations',
    title: {
      registrant: 'Foreign clients',
      country: 'Foreign clients and their U.S. agents',
      principal: 'Registered U.S. agents and lobbying firms',
    }[scope.kind],
    subtitle:
      'Relationships registered with the Justice Department under the Foreign Agents Registration Act (FARA).',
    sourceTable: 'fara_foreign_principals',
    totalMatches: total,
    scopeNote:
      total > MAX_REGISTRATIONS_SHOWN
        ? `Showing ${MAX_REGISTRATIONS_SHOWN} of ${total.toLocaleString('en-US')} registrations, those not yet terminated first.`
        : undefined,
    coverage: { state: 'complete', count: total },
    columns: [
      ...(isOneFirm
        ? [{ key: 'principal', label: 'Foreign client' }, { key: 'country', label: 'Country' }]
        : [
            { key: 'registrant', label: 'U.S. registrant' },
            { key: 'principal', label: 'Foreign client' },
            { key: 'regNo', label: 'Registration number', mono: true },
          ]),
      { key: 'registered', label: 'Registered', mono: true },
      { key: 'status', label: 'Status' },
    ],
    rows: scope.rows.slice(0, MAX_REGISTRATIONS_SHOWN).map((p, idx) => {
      const registration = s(p.registration_number);
      const principal = s(p.principal_name);
      return {
        id: `fp-${registration}-${idx}`,
        cells: {
          registrant: registrantName(registration) || 'Name not reported',
          principal: titleCaseOrg(principal),
          country: normalizeDisplayName(s(p.country)) || 'Not reported',
          regNo: registration,
          registered: formatCleanDateToken(s(p.registration_date)) || '—',
          status: isTerminated(p) ? 'Terminated' : 'No termination reported',
        },
        cellDestinations:
          showsSeveralClients && principal
            ? {
                principal: {
                  kind: 'archetype',
                  archetype: 'foreign-principal',
                  key: `${registration}::${principal}`,
                },
              }
            : undefined,
      };
    }),
  };
}

function buildFilingsTable(filings: RawDossierRow[], coverage: CoverageState): DataTableSection {
  return {
    id: 'fara-filings',
    title: 'DOJ FARA filings and disclosures',
    subtitle: 'Exhibits, statements, and informational materials filed with the Department of Justice.',
    sourceTable: 'fara_filings',
    totalMatches: filings.length,
    scopeNote:
      filings.length > MAX_FILINGS_SHOWN
        ? `Showing the ${MAX_FILINGS_SHOWN} most recent of ${filings.length.toLocaleString('en-US')} DOJ filings.`
        : undefined,
    coverage,
    columns: [
      { key: 'date', label: 'Stamped date', mono: true },
      { key: 'type', label: 'Filing type' },
      { key: 'regNo', label: 'Registration number', mono: true },
      { key: 'document', label: 'Official PDF' },
    ],
    rows: filings.slice(0, MAX_FILINGS_SHOWN).map((f, idx) => {
      const docUrl = s(f.document_url);
      return {
        id: `ff-${idx}`,
        cells: {
          date: formatCleanDateToken(s(f.stamped_date)) || '—',
          type: s(f.document_type) || 'FARA filing',
          regNo: s(f.registration_number),
          document: docUrl ? 'Open DOJ filing' : 'Not available',
        },
        cellHrefs: docUrl
          ? { document: { url: docUrl, label: 'Open DOJ FARA filing', external: true } }
          : undefined,
      };
    }),
  };
}

const countClients = (scope: ForeignPrincipalScope): number =>
  new Set(scope.rows.map((p) => `${lowerText(p.principal_name)}|${lowerText(p.country)}`)).size;

function describeClients(params: {
  scope: ForeignPrincipalScope;
  title: string;
  agentCount: number;
  /** Firms of this client, those still registered first. */
  agentNames: string[];
  filings: string;
}): { subtitle: string; summary: string } {
  const { scope, title, agentCount, agentNames, filings } = params;
  const country = normalizeDisplayName(s(scope.rows[0].country));
  const clientCount = countClients(scope);
  const agents = countOf(agentCount, 'registered U.S. agent', 'registered U.S. agents');
  if (scope.kind === 'country') {
    return {
      subtitle: 'Foreign clients by country',
      summary: `${countOf(clientCount, 'foreign client', 'foreign clients')} from ${title} worked with ${agents}.${filings}`,
    };
  }
  if (scope.kind === 'registrant') {
    return {
      subtitle: 'U.S. agent registered under FARA',
      summary: `${title} registered as the U.S. agent of ${countOf(clientCount, 'foreign client', 'foreign clients')}.${filings}`,
    };
  }
  const firms = agentNames.length === agentCount ? joinNamesUpTo(agentNames, 3, 'agents') : '';
  const where = country && lowerText(country) !== lowerText(title) ? `, based in ${country}` : '';
  const article = /^(?:embassy|consulate|ministry|government|republic|kingdom)\b/i.test(title) ? 'the ' : '';
  const ended = scope.rows.every(isTerminated) ? ' All of those registrations have ended.' : '';
  return {
    subtitle: ['Foreign client (FARA registry)', country].filter(Boolean).join(' · '),
    summary: `${firms || agents} registered with the Justice Department as ${agentCount === 1 ? 'the U.S. agent' : 'U.S. agents'} of ${article}${title}${where}.${ended}${filings}`,
  };
}

/** The same name in two countries is two organizations, so the reader chooses. */
function buildSameNameChoice(
  spec: ArchetypeSpec,
  key: string,
  rollupMode: RollupMode,
  scope: ForeignPrincipalScope
): LiveArchetypeDossier | null {
  const countries = new Set(scope.rows.map((p) => lowerText(p.country)).filter(Boolean));
  if (scope.kind !== 'principal' || countries.size < 2) return null;
  const byClient = new Map(
    scope.rows.map((p) => [clientKey(p.registration_number, p.principal_name), p])
  );
  if (byClient.size < 2) return null;
  return buildCandidateMatchesDossier(
    spec,
    key.trim(),
    rollupMode,
    [...byClient.values()].map((p) => ({
      key: `${s(p.registration_number)}::${s(p.principal_name)}`,
      name: titleCaseOrg(s(p.principal_name)),
      detail: [
        normalizeDisplayName(s(p.country)),
        s(p.registration_date) ? `Registered ${formatCleanDateToken(s(p.registration_date))}` : '',
      ]
        .filter(Boolean)
        .join(' · '),
    })),
    'Country and registration'
  );
}

export function transformForeignPrincipalDossier(
  spec: ArchetypeSpec,
  key: string,
  rollupMode: RollupMode,
  principalRows: RawDossierRow[],
  registrantRows: RawDossierRow[],
  filingRows: RawDossierRow[],
  filingsCoverage?: CoverageState
): LiveArchetypeDossier | null {
  const resolved = resolveForeignPrincipalScope(principalRows, key);
  if (!resolved) return null;
  const choice = buildSameNameChoice(spec, key, rollupMode, resolved);
  if (choice) return choice;

  const scope: ForeignPrincipalScope = {
    kind: resolved.kind,
    rows: [...resolved.rows].sort(
      (a, b) =>
        Number(isTerminated(a)) - Number(isTerminated(b)) ||
        parseDossierSortableDate(s(b.registration_date)) -
          parseDossierSortableDate(s(a.registration_date))
    ),
  };
  const registrantByNumber = new Map(
    registrantRows.filter((r) => s(r.registrant_name)).map((r) => [s(r.registration_number), titleCaseOrg(s(r.registrant_name))])
  );
  const registrantName = (registration: string) => registrantByNumber.get(registration) ?? '';
  const registrations = new Set(scope.rows.map((p) => s(p.registration_number)));
  const first = scope.rows[0];
  const firstRegistration = s(first.registration_number);
  const { filings, unnamedCount } = splitFilings(scope, filingRows);

  const filingsKnown = !['partial_sample', 'failed', 'not_loaded'].includes(
    filingsCoverage?.state ?? 'complete'
  );
  const effFilingsCoverage: CoverageState =
    !filingsKnown && filingsCoverage
      ? filingsCoverage
      : filings.length > 0
        ? { state: 'complete', count: filings.length }
        : { state: 'confirmed_empty' };
  const filingsFmt = formatCoverageStatDisplay(effFilingsCoverage);
  const unnamedNote =
    filingsKnown && unnamedCount > 0
      ? `The same U.S. ${registrations.size === 1 ? 'agent' : 'agents'} also filed ${countOf(unnamedCount, 'document that names', 'documents that name')} no client. Those are not counted here.`
      : undefined;

  const title = {
    country: normalizeDisplayName(s(first.country)),
    registrant: registrantName(firstRegistration) || `FARA registration ${firstRegistration}`,
    principal: titleCaseOrg(s(first.principal_name)),
  }[scope.kind];
  const filingsSentence = !filingsKnown || filings.length === 0
    ? ''
    : scope.kind === 'registrant'
      ? ` The firm has ${countOf(filings.length, 'filing', 'filings')} at the Justice Department.`
      : ` ${countOf(filings.length, 'Justice Department filing names', 'Justice Department filings name')} ${scope.kind === 'country' ? 'these clients' : 'this client'} directly.`;
  const { subtitle, summary } = describeClients({
    scope,
    title,
    agentCount: registrations.size,
    agentNames: [...registrations].map(registrantName).filter(Boolean),
    filings: filingsSentence,
  });

  const tables = [buildRegistrationsTable(scope, registrantName)];
  if (filings.length > 0) tables.push(buildFilingsTable(filings, effFilingsCoverage));

  return {
    key: {
      country: s(first.country),
      registrant: firstRegistration,
      principal: `${firstRegistration}::${s(first.principal_name)}`,
    }[scope.kind],
    archetype: 'foreign-principal',
    archetypeLabel: spec.label,
    engineGroup: spec.engineGroup,
    title,
    subtitle,
    catalogSources: ['spicygov'],
    servingTable: 'fara_foreign_principals',
    rollupMode,
    supportsParentRollup: false,
    inConnectionGraph: false,
    notableTwoHopPaths: [],
    precomputedTrails: [],
    conflictCount: 0,
    plainSummary: summary,
    whyItMatters:
      'The Foreign Agents Registration Act requires U.S. agents representing foreign governments, parties, or entities to disclose contracts, spending, and political contacts to DOJ.',
    externalLinks: [
      { label: 'DOJ FARA eFile search', url: 'https://efile.fara.gov/ords/fara/f?p=1381:1' },
    ],
    identifiersHeading: 'FARA record',
    identifiers: [
      ...(scope.kind !== 'registrant' && s(first.country)
        ? [{ label: 'Country', value: normalizeDisplayName(s(first.country)), system: 'plain' }]
        : []),
      ...(registrations.size === 1 ? [{ label: 'Registration number', value: firstRegistration, system: 'plain' }] : []),
    ],
    stats: [
      {
        label: 'FARA registrations',
        value: scope.rows.length.toLocaleString('en-US'),
        coverage: { state: 'complete', count: scope.rows.length },
        targetSectionId: tables[0].id,
        plainNote: {
          registrant: 'Times this firm registered to work for a foreign client.',
          country: 'Times a U.S. agent registered to work for a client from this country.',
          principal: 'Times a U.S. agent registered to work for this client.',
        }[scope.kind],
        stafferNote: 'fara_foreign_principals (full table read).',
      },
      scope.kind === 'registrant'
        ? {
            label: 'Foreign clients',
            value: countClients(scope).toLocaleString('en-US'),
            coverage: { state: 'complete', count: countClients(scope) },
            targetSectionId: tables[0].id,
            plainNote: 'Different clients this firm has registered to represent, past and present.',
            stafferNote: 'Distinct principal_name and country.',
          }
        : {
            label: 'Registered U.S. agents',
            value: registrations.size.toLocaleString('en-US'),
            coverage: { state: 'complete', count: registrations.size },
            plainNote: 'Different firms or people registered as agents.',
            stafferNote: 'Distinct registration_number.',
          },
      {
        label: 'DOJ filings',
        value: filingsFmt.displayValue,
        scopeNote: unnamedNote ?? filingsFmt.scopeNote,
        coverage: effFilingsCoverage,
        targetSectionId: filings.length > 0 ? 'fara-filings' : undefined,
        plainNote:
          scope.kind === 'registrant'
            ? 'Every statement and exhibit this firm filed, for all its clients.'
            : 'Statements and exhibits that name this foreign client.',
        stafferNote:
          'fara_filings by foreign_principal_observation_id, or registration_number plus principal_name.',
      },
    ],
    relationships: [],
    tables,
    ddkTables: [
      { tableName: 'fara_foreign_principals', plainRole: 'Foreign clients and the U.S. agents who registered for them' },
      { tableName: 'fara_registrants', plainRole: 'Registered U.S. foreign agents and firms' },
      { tableName: 'fara_filings', plainRole: 'DOJ FARA stamped disclosure documents' },
    ],
  };
}

/** The rows that decide what a key stands for (see `resolveForeignPrincipalScope`). */
async function readPrincipals(key: string): Promise<RawDossierRow[]> {
  const read = async (principalKey: string) => {
    const slice = await readFiledRows(FOREIGN_PRINCIPALS, [principalKey]);
    requireReadableSource(slice, 'Foreign agent registrations');
    return slice.rows;
  };
  const wanted = key.trim().toLowerCase();
  const [registration, client] = wanted.split(/::(.*)/s);
  if (registration && client !== undefined) {
    const named = (await read(registration)).find(
      (p) => clientKey(p.registration_number, p.principal_name) === clientKey(registration, client)
    );
    return named ? read(principalKeyOf(named)) : [];
  }
  if (/^\d{1,6}$/.test(wanted)) return read(wanted);
  const ofCountry = await read(`country:${wanted}`);
  return ofCountry.length > 0 ? ofCountry : read(`name:${wanted}`);
}

export async function buildForeignPrincipalDossier(
  spec: ArchetypeSpec,
  key: string,
  rollupMode: RollupMode
): Promise<LiveArchetypeDossier | null> {
  const principals = await readPrincipals(key);
  const scope = resolveForeignPrincipalScope(principals, key);
  if (!scope) return null;
  const registrations = Array.from(
    new Set(scope.rows.map((p) => s(p.registration_number)).filter(Boolean))
  );
  const [registrants, filings] = await Promise.all([
    readFiledRows(FARA_REGISTRANTS, registrations),
    readKeyedRows(FARA_FILINGS, registrations),
  ]);
  return transformForeignPrincipalDossier(
    spec,
    key,
    rollupMode,
    principals,
    registrants.rows,
    filings.rows,
    filings.coverage
  );
}
