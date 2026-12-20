import type { ArchetypeSpec } from '../../../data/archetypeRegistry.ts';
import type { RollupMode } from '../../../types/navigation.ts';
import type { DataTableSection } from '../../../types/visualizations.ts';
import type { LiveArchetypeDossier } from '../../../types/entities.ts';
import { asString as s } from '../../../utils/civicPrimitives.ts';
import {
  normalizeDisplayName,
} from '../../../utils/displayNormalization.ts';
import {
  formatCleanDateToken,
} from '../../../utils/civicLabelFormatters.ts';
import {
  parseDossierSortableDate,
  readCachedDossierSlice,
  type RawDossierRow,
} from '../dossierHelpers.ts';

export function transformForeignPrincipalDossier(
  spec: ArchetypeSpec,
  key: string,
  rollupMode: RollupMode,
  principalRows: RawDossierRow[],
  registrantRows: RawDossierRow[],
  filingRows: RawDossierRow[]
): LiveArchetypeDossier | null {
  const trimmed = key.trim();
  const lower = trimmed.toLowerCase();
  const regNum = /^\d{1,6}$/.test(trimmed) ? trimmed : '';

  const matchedPrincipals = principalRows
    .filter((p) => {
      if (regNum && s(p.registration_number) === regNum) return true;
      const pname = s(p.principal_name).toLowerCase();
      const country = s(p.country).toLowerCase();
      return pname === lower || country === lower || (lower.length >= 5 && pname.includes(lower));
    })
    .sort((a, b) => {
      const aActive = !s(a.termination_date) && !/terminated/i.test(s(a.relationship_status)) ? 1 : 0;
      const bActive = !s(b.termination_date) && !/terminated/i.test(s(b.relationship_status)) ? 1 : 0;
      if (aActive !== bActive) return bActive - aActive;
      return parseDossierSortableDate(s(b.registration_date)) - parseDossierSortableDate(s(a.registration_date));
    });

  if (!matchedPrincipals.length) return null;

  const regByNum = new Map<string, RawDossierRow>();
  for (const r of registrantRows) {
    regByNum.set(s(r.registration_number), r);
  }

  const isCountryMatch = matchedPrincipals.every((p) => s(p.country).toLowerCase() === lower);
  const primary = matchedPrincipals[0];
  const displayTitle = isCountryMatch
    ? normalizeDisplayName(s(primary.country))
    : normalizeDisplayName(s(primary.principal_name));
  const matchedRegNums = new Set(matchedPrincipals.map((p) => s(p.registration_number)));

  const matchedFilings = filingRows
    .filter((f) => matchedRegNums.has(s(f.registration_number)))
    .sort((a, b) => parseDossierSortableDate(s(b.stamped_date)) - parseDossierSortableDate(s(a.stamped_date)));

  const tables: DataTableSection[] = [
    {
      id: 'fara-registrations',
      title: 'Registered U.S. Agents & Lobbying Firms',
      subtitle: 'Firms and individuals registered under the Foreign Agents Registration Act (FARA) representing this foreign principal.',
      sourceTable: 'fara_foreign_principals',
      columns: [
        { key: 'registrant', label: 'U.S. Registrant' },
        { key: 'principal', label: 'Foreign Principal' },
        { key: 'regNo', label: 'Reg. No.', mono: true },
        { key: 'registered', label: 'Registered', mono: true },
        { key: 'status', label: 'Status' },
      ],
      rows: matchedPrincipals.slice(0, 80).map((p, idx) => {
        const rn = s(p.registration_number);
        const reg = regByNum.get(rn);
        return {
          id: `fp-${rn}-${idx}`,
          cells: {
            registrant: normalizeDisplayName(s(reg?.registrant_name)) || `Registrant #${rn}`,
            principal: normalizeDisplayName(s(p.principal_name)),
            regNo: rn,
            registered: formatCleanDateToken(s(p.registration_date)) || '—',
            status: s(p.relationship_status) || (s(p.termination_date) ? 'Terminated' : 'Active'),
          },
        };
      }),
    },
  ];

  if (matchedFilings.length > 0) {
    tables.push({
      id: 'fara-filings',
      title: 'Recent DOJ FARA Filings & Disclosures',
      subtitle: 'Supplemental statements, short forms, and informational materials filed with the Department of Justice.',
      sourceTable: 'fara_filings',
      columns: [
        { key: 'date', label: 'Stamped Date', mono: true },
        { key: 'type', label: 'Filing Type' },
        { key: 'regNo', label: 'Reg. No.', mono: true },
        { key: 'document', label: 'Official PDF' },
      ],
      rows: matchedFilings.slice(0, 60).map((f, idx) => {
        const docUrl = s(f.document_url);
        return {
          id: `ff-${idx}`,
          cells: {
            date: formatCleanDateToken(s(f.stamped_date)) || '—',
            type: s(f.document_type) || 'FARA Filing',
            regNo: s(f.registration_number),
            document: docUrl ? 'Open DOJ Filing' : s(f.document_id) || '—',
          },
          cellHrefs: docUrl
            ? {
                document: {
                  url: docUrl,
                  sourceName: 'DOJ FARA',
                  label: `Open DOJ FARA document ${s(f.document_id)}`,
                },
              }
            : undefined,
        };
      }),
    });
  }

  return {
    key: isCountryMatch ? s(primary.country) : s(primary.principal_name),
    archetype: 'foreign-principal',
    archetypeLabel: spec.label,
    engineGroup: spec.engineGroup,
    title: displayTitle,
    subtitle: [
      isCountryMatch ? 'Foreign Country FARA Portfolio' : 'FARA Foreign Principal',
      !isCountryMatch && s(primary.country) ? normalizeDisplayName(s(primary.country)) : '',
    ]
      .filter(Boolean)
      .join(' · '),
    catalogSources: ['spicygov'],
    servingTable: 'fara_foreign_principals',
    rollupMode,
    supportsParentRollup: false,
    inConnectionGraph: false,
    notableTwoHopPaths: [],
    precomputedTrails: [],
    conflictCount: 0,
    plainSummary: `${displayTitle} appears across ${matchedPrincipals.length.toLocaleString('en-US')} Department of Justice FARA foreign principal ${matchedPrincipals.length === 1 ? 'registration' : 'registrations'} involving ${matchedRegNums.size.toLocaleString('en-US')} U.S. ${matchedRegNums.size === 1 ? 'registrant' : 'registrants'} and ${matchedFilings.length.toLocaleString('en-US')} recent FARA filings.`,
    whyItMatters:
      'The Foreign Agents Registration Act requires U.S. agents representing foreign governments, parties, or entities to disclose contracts, spending, and political contacts to DOJ.',
    externalLinks: [
      { label: 'DOJ FARA eFile Search', url: 'https://efile.fara.gov/ords/fara/f?p=1381:1' },
    ],
    identifiersHeading: 'FARA Record',
    identifiers: [
      ...(s(primary.country)
        ? [{ label: 'Country', value: normalizeDisplayName(s(primary.country)), system: 'plain' }]
        : []),
      { label: 'Registrations', value: matchedPrincipals.length.toLocaleString('en-US'), system: 'plain' },
    ],
    stats: [
      {
        label: 'FARA registrations',
        value: matchedPrincipals.length.toLocaleString('en-US'),
        targetSectionId: 'fara-registrations',
        plainNote: 'Foreign principal-to-agent registrations on file with DOJ.',
        stafferNote: 'fara_foreign_principals.',
      },
      {
        label: 'U.S. registrants',
        value: matchedRegNums.size.toLocaleString('en-US'),
        plainNote: 'Distinct registered firms or agents.',
        stafferNote: 'Distinct registration_number.',
      },
      {
        label: 'Recent DOJ filings',
        value: matchedFilings.length.toLocaleString('en-US'),
        targetSectionId: matchedFilings.length > 0 ? 'fara-filings' : undefined,
        plainNote: 'Supplemental statements and documents in recent slice.',
        stafferNote: 'fara_filings.',
      },
    ],
    relationships: [],
    tables,
    ddkTables: [
      { tableName: 'fara_foreign_principals', plainRole: 'DOJ FARA foreign principal relationships' },
      { tableName: 'fara_registrants', plainRole: 'Registered U.S. foreign agents and firms' },
      { tableName: 'fara_filings', plainRole: 'DOJ FARA stamped disclosure documents' },
    ],
  };
}

export async function buildForeignPrincipalDossier(
  spec: ArchetypeSpec,
  key: string,
  rollupMode: RollupMode
): Promise<LiveArchetypeDossier | null> {
  const [principalsSlice, registrantsSlice, filingsSlice] = await Promise.all([
    readCachedDossierSlice(
      'fara_foreign_principals',
      ['registration_number', 'principal_name', 'country', 'registration_date', 'termination_date', 'relationship_status'],
      18500
    ),
    readCachedDossierSlice(
      'fara_registrants',
      ['registration_number', 'registrant_name', 'registration_date', 'termination_date', 'registration_status'],
      7500
    ),
    readCachedDossierSlice(
      'fara_filings',
      ['registration_number', 'document_id', 'document_url', 'document_type', 'stamped_date', 'principal_name', 'principal_country'],
      25000,
      true
    ),
  ]);

  return transformForeignPrincipalDossier(
    spec,
    key,
    rollupMode,
    principalsSlice.rows,
    registrantsSlice.rows,
    filingsSlice.rows
  );
}
