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
import type { CoverageState } from '../../../types/coverage.ts';
import { formatCoverageStatDisplay } from '../../../utils/coverageDisplay.ts';
import { readRowsByRowGroupKey } from '../../core/parquetSlice.ts';
import { logDegradedRead } from '../../logger.ts';
import { getLiveManifest } from '../../manifestService.ts';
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
  filingRows: RawDossierRow[],
  filingsCoverage?: CoverageState
): LiveArchetypeDossier | null {
  const trimmed = key.trim();
  const sepIdx = trimmed.indexOf('::');
  const compoundReg = sepIdx > 0 ? trimmed.slice(0, sepIdx).trim() : '';
  const compoundPrincipal = sepIdx > 0 ? trimmed.slice(sepIdx + 2).trim().toLowerCase() : '';
  const lower = trimmed.toLowerCase();
  const regNum = !compoundReg && /^\d{1,6}$/.test(trimmed) ? trimmed : '';

  const matchedPrincipals = principalRows
    .filter((p) => {
      const prn = s(p.registration_number);
      const pname = s(p.principal_name).toLowerCase();
      const country = s(p.country).toLowerCase();
      if (compoundReg && compoundPrincipal) {
        return prn === compoundReg && pname === compoundPrincipal;
      }
      if (regNum && prn === regNum) return true;
      return pname === lower || country === lower;
    })
    .sort((a, b) => {
      const aTerm = s(a.termination_date) || /terminated/i.test(s(a.relationship_status)) ? 0 : 1;
      const bTerm = s(b.termination_date) || /terminated/i.test(s(b.relationship_status)) ? 0 : 1;
      if (aTerm !== bTerm) return bTerm - aTerm;
      return parseDossierSortableDate(s(b.registration_date)) - parseDossierSortableDate(s(a.registration_date));
    });

  if (!matchedPrincipals.length) return null;

  const regByNum = new Map<string, RawDossierRow>();
  for (const r of registrantRows) {
    regByNum.set(s(r.registration_number), r);
  }

  const isCountryMatch =
    !compoundReg &&
    !regNum &&
    matchedPrincipals.every((p) => s(p.country).toLowerCase() === lower);
  const distinctPrincipalNames = new Set(
    matchedPrincipals.map((p) => s(p.principal_name).toLowerCase()).filter(Boolean)
  );
  const primary = matchedPrincipals[0];
  const displayTitle = isCountryMatch
    ? normalizeDisplayName(s(primary.country))
    : regNum && distinctPrincipalNames.size > 1
      ? normalizeDisplayName(s(regByNum.get(regNum)?.registrant_name)) || `FARA Registration #${regNum}`
      : normalizeDisplayName(s(primary.principal_name));
  const matchedRegNums = new Set(matchedPrincipals.map((p) => s(p.registration_number)));

  const matchedFilings = filingRows
    .filter((f) => {
      if (!matchedRegNums.has(s(f.registration_number))) return false;
      const fp = s(f.principal_name).toLowerCase();
      if (fp && !isCountryMatch && !(regNum && distinctPrincipalNames.size > 1)) {
        return distinctPrincipalNames.has(fp);
      }
      if (isCountryMatch) {
        const fc = s(f.principal_country).toLowerCase();
        if (fc) return fc === lower;
        if (fp) return distinctPrincipalNames.has(fp);
      }
      return true;
    })
    .sort((a, b) => parseDossierSortableDate(s(b.stamped_date)) - parseDossierSortableDate(s(a.stamped_date)));

  const effFilingsCoverage: CoverageState =
    filingsCoverage?.state === 'partial_sample' || filingsCoverage?.state === 'failed' || filingsCoverage?.state === 'not_loaded'
      ? filingsCoverage
      : matchedFilings.length > 0
        ? { state: 'complete', count: matchedFilings.length }
        : { state: 'confirmed_empty' };
  const filingsFmt = formatCoverageStatDisplay(effFilingsCoverage);

  const tables: DataTableSection[] = [
    {
      id: 'fara-registrations',
      title: 'Registered U.S. agents and lobbying firms',
      subtitle: 'Firms and individuals registered under the Foreign Agents Registration Act (FARA) representing this foreign principal.',
      sourceTable: 'fara_foreign_principals',
      coverage: { state: 'complete', count: matchedPrincipals.length },
      columns: [
        { key: 'registrant', label: 'U.S. registrant' },
        { key: 'principal', label: 'Foreign principal' },
        { key: 'regNo', label: 'Registration number', mono: true },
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
            status: s(p.termination_date) || /terminated/i.test(s(p.relationship_status))
              ? 'Terminated'
              : 'No termination reported',
          },
        };
      }),
    },
  ];

  if (matchedFilings.length > 0) {
    tables.push({
      id: 'fara-filings',
      title: 'DOJ FARA filings and disclosures',
      subtitle: 'Supplemental statements, short forms, and informational materials filed with the Department of Justice.',
      sourceTable: 'fara_filings',
      totalMatches: matchedFilings.length,
      scopeNote:
        matchedFilings.length > 60
          ? `Showing the 60 most recent of ${matchedFilings.length.toLocaleString('en-US')} DOJ filings.`
          : undefined,
      coverage: effFilingsCoverage,
      columns: [
        { key: 'date', label: 'Stamped date', mono: true },
        { key: 'type', label: 'Filing type' },
        { key: 'regNo', label: 'Registration number', mono: true },
        { key: 'document', label: 'Official PDF' },
      ],
      rows: matchedFilings.slice(0, 60).map((f, idx) => {
        const docUrl = s(f.document_url);
        return {
          id: `ff-${idx}`,
          cells: {
            date: formatCleanDateToken(s(f.stamped_date)) || '—',
            type: s(f.document_type) || 'FARA filing',
            regNo: s(f.registration_number),
            document: docUrl ? 'Open DOJ filing' : s(f.document_id) || '—',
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
      isCountryMatch ? 'Foreign country FARA portfolio' : 'FARA foreign principal',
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
    plainSummary: `${displayTitle} appears across ${matchedPrincipals.length.toLocaleString('en-US')} Department of Justice FARA foreign principal ${matchedPrincipals.length === 1 ? 'registration' : 'registrations'} involving ${matchedRegNums.size.toLocaleString('en-US')} U.S. ${matchedRegNums.size === 1 ? 'registrant' : 'registrants'} and ${matchedFilings.length.toLocaleString('en-US')} DOJ FARA filings.`,
    whyItMatters:
      'The Foreign Agents Registration Act requires U.S. agents representing foreign governments, parties, or entities to disclose contracts, spending, and political contacts to DOJ.',
    externalLinks: [
      { label: 'DOJ FARA eFile search', url: 'https://efile.fara.gov/ords/fara/f?p=1381:1' },
    ],
    identifiersHeading: 'FARA record',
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
        coverage: { state: 'complete', count: matchedPrincipals.length },
        targetSectionId: 'fara-registrations',
        plainNote: 'Foreign principal-to-agent registrations on file with DOJ.',
        stafferNote: 'fara_foreign_principals (full table read).',
      },
      {
        label: 'U.S. registrants',
        value: matchedRegNums.size.toLocaleString('en-US'),
        coverage: { state: 'complete', count: matchedRegNums.size },
        plainNote: 'Distinct registered firms or agents.',
        stafferNote: 'Distinct registration_number.',
      },
      {
        label: 'DOJ filings',
        value: filingsFmt.displayValue,
        scopeNote: filingsFmt.scopeNote,
        coverage: effFilingsCoverage,
        targetSectionId: matchedFilings.length > 0 ? 'fara-filings' : undefined,
        plainNote: 'Supplemental statements and documents matched across all FARA filings.',
        stafferNote: 'fara_filings by registration_number (row-group filtered full read).',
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
  const [principalsSlice, registrantsSlice] = await Promise.all([
    readCachedDossierSlice(
      'fara_foreign_principals',
      ['registration_number', 'principal_name', 'country', 'registration_date', 'termination_date', 'relationship_status'],
      25000
    ),
    readCachedDossierSlice(
      'fara_registrants',
      ['registration_number', 'registrant_name', 'registration_date', 'termination_date', 'registration_status'],
      10000
    ),
  ]);

  const trimmed = key.trim();
  const sepIdx = trimmed.indexOf('::');
  const compoundReg = sepIdx > 0 ? trimmed.slice(0, sepIdx).trim() : '';
  const compoundPrincipal = sepIdx > 0 ? trimmed.slice(sepIdx + 2).trim().toLowerCase() : '';
  const lower = trimmed.toLowerCase();
  const regNum = !compoundReg && /^\d{1,6}$/.test(trimmed) ? trimmed : '';
  const matchedRegNums = Array.from(
    new Set(
      principalsSlice.rows
        .filter((p) => {
          const prn = s(p.registration_number);
          const pname = s(p.principal_name).toLowerCase();
          const country = s(p.country).toLowerCase();
          if (compoundReg && compoundPrincipal) {
            return prn === compoundReg && pname === compoundPrincipal;
          }
          if (regNum && prn === regNum) return true;
          return pname === lower || country === lower;
        })
        .map((p) => s(p.registration_number))
        .filter(Boolean)
    )
  );

  if (!matchedRegNums.length) return null;

  let filingRows: RawDossierRow[] = [];
  let filingsCoverage: CoverageState = { state: 'confirmed_empty' };
  try {
    const manifest = await getLiveManifest();
    const res = await readRowsByRowGroupKey<RawDossierRow>(
      manifest,
      'fara_filings',
      'registration_number',
      matchedRegNums,
      ['registration_number', 'document_id', 'document_url', 'document_type', 'stamped_date', 'principal_name', 'principal_country']
    );
    filingRows = res.rows;
    filingsCoverage = res.coverage;
  } catch (err) {
    logDegradedRead('foreignPrincipalDossier', 'fara_filings', err);
    filingsCoverage = { state: 'failed', reason: 'Could not read fara_filings from the live catalog.' };
  }

  return transformForeignPrincipalDossier(
    spec,
    key,
    rollupMode,
    principalsSlice.rows,
    registrantsSlice.rows,
    filingRows,
    filingsCoverage
  );
}
