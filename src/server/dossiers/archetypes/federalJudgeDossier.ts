import type { CoverageState } from '../../../types/coverage.ts';
import type { ArchetypeSpec } from '../../../data/archetypeRegistry.ts';
import type { RollupMode } from '../../../types/navigation.ts';
import type { DataTableSection } from '../../../types/visualizations.ts';
import type { LiveArchetypeDossier } from '../../../types/entities.ts';
import {
  asNumber as n,
  asString as s,
  truncateText as clip,
} from '../../../utils/civicPrimitives.ts';
import {
  normalizeDisplayName,
  normalizeJudgeLookupName,
} from '../../../utils/displayNormalization.ts';
import {
  formatCleanDateToken,
} from '../../../utils/civicLabelFormatters.ts';
import {
  readCachedDossierSlice,
  type RawDossierRow,
} from '../dossierHelpers.ts';

interface JudgeLookupTokens {
  trimmed: string;
  cleanedKey: string;
  norm: string;
  firstTok: string;
  lastTok: string;
}

function parseJudgeLookupTokens(key: string): JudgeLookupTokens {
  const trimmed = key.trim();
  const cleanedKey = normalizeJudgeLookupName(trimmed);
  const norm = cleanedKey.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  const normTokens = norm.split(' ').filter(Boolean);
  return {
    trimmed,
    cleanedKey,
    norm,
    firstTok: normTokens[0] || '',
    lastTok: normTokens[normTokens.length - 1] || '',
  };
}

export function matchFjcJudgeRow(judges: RawDossierRow[], key: string): RawDossierRow | undefined {
  const { trimmed, norm, firstTok, lastTok } = parseJudgeLookupTokens(key);
  return (
    judges.find((j) => s(j.nid) === trimmed || s(j.jid_raw) === trimmed) ??
    judges.find((j) => {
      const full = `${s(j.first_name)} ${s(j.last_name)}`.trim().toLowerCase().replace(/[^a-z0-9]+/g, ' ');
      const fullMid = `${s(j.first_name)} ${s(j.middle_name_raw)} ${s(j.last_name)}`
        .replace(/[^a-z0-9]+/gi, ' ')
        .trim()
        .toLowerCase();
      return full === norm || fullMid === norm;
    }) ??
    judges.find((j) => {
      const full = `${s(j.first_name)} ${s(j.middle_name_raw)} ${s(j.last_name)}`
        .replace(/[^a-z0-9]+/gi, ' ')
        .trim()
        .toLowerCase();
      return (
        norm.length >= 5 &&
        (full.includes(norm) ||
          (firstTok.length >= 2 &&
            lastTok.length >= 3 &&
            s(j.first_name).toLowerCase() === firstTok &&
            s(j.last_name).toLowerCase() === lastTok))
      );
    })
  );
}

interface JudgeSliceCoverages {
  appts?: CoverageState;
  disc?: CoverageState;
  reimb?: CoverageState;
  gifts?: CoverageState;
}

function buildJudicialDisclosureTables(
  reimb: RawDossierRow[],
  gifts: RawDossierRow[],
  discYearById: Map<string, string>,
  discRows?: RawDossierRow[],
  coverages?: JudgeSliceCoverages
): DataTableSection[] {
  const tables: DataTableSection[] = [];
  if (reimb.length > 0) {
    tables.push({
      id: 'judge-reimbursements',
      title: 'Privately funded travel reimbursements',
      subtitle: 'Travel, speaking, and seminar reimbursements disclosed on annual judicial financial reports.',
      sourceTable: 'court_financial_disclosure_reimbursements',
      ...(coverages?.reimb ? { coverage: coverages.reimb } : {}),
      columns: [
        { key: 'year', label: 'Year', mono: true },
        { key: 'source', label: 'Sponsoring organization' },
        { key: 'location', label: 'Location' },
        { key: 'purpose', label: 'Purpose or event' },
      ],
      rows: reimb.slice(0, 60).map((r, idx) => ({
        id: `reimb-${idx}`,
        cells: {
          year: discYearById.get(s(r.financial_disclosure_id)) || formatCleanDateToken(s(r.date_raw)) || '—',
          source: normalizeDisplayName(s(r.source)) || '—',
          location: s(r.location) || '—',
          purpose: clip(s(r.purpose) || '—', 140),
        },
      })),
    });
  }
  if (gifts.length > 0) {
    tables.push({
      id: 'judge-gifts',
      title: 'Disclosed judicial gifts',
      subtitle: 'Reportable gifts recorded in judicial financial disclosure filings.',
      sourceTable: 'court_financial_disclosure_gifts',
      ...(coverages?.gifts ? { coverage: coverages.gifts } : {}),
      columns: [
        { key: 'year', label: 'Year', mono: true },
        { key: 'source', label: 'Gift source' },
        { key: 'description', label: 'Description' },
        { key: 'value', label: 'Reported value', align: 'right', mono: true },
      ],
      rows: gifts.slice(0, 40).map((g, idx) => ({
        id: `gift-${idx}`,
        cells: {
          year: discYearById.get(s(g.financial_disclosure_id)) || '—',
          source: normalizeDisplayName(s(g.source)) || '—',
          description: clip(s(g.description) || '—', 120),
          value: s(g.value) || '—',
        },
      })),
    });
  }
  if (discRows && discRows.length > 0) {
    tables.push({
      id: 'judge-disclosures',
      title: 'Annual judicial financial disclosures',
      subtitle: 'Financial disclosure filings archived in CourtListener.',
      sourceTable: 'court_financial_disclosures',
      ...(coverages?.disc ? { coverage: coverages.disc } : {}),
      columns: [
        { key: 'year', label: 'Year', mono: true },
        { key: 'reportType', label: 'Report type' },
        { key: 'id', label: 'Disclosure ID', mono: true },
      ],
      rows: [...discRows]
        .sort((a, b) => s(b.year).localeCompare(s(a.year)))
        .slice(0, 40)
        .map((d, idx) => ({
          id: `disc-${idx}`,
          cells: {
            year: s(d.year) || '—',
            reportType: s(d.report_type) || 'Annual financial disclosure',
            id: s(d.financial_disclosure_id) || '—',
          },
        })),
    });
  }
  return tables;
}

export function transformCourtPeopleFallbackDossier(
  spec: ArchetypeSpec,
  key: string,
  rollupMode: RollupMode,
  peopleRows: RawDossierRow[],
  discRowsAll: RawDossierRow[],
  reimbRows: RawDossierRow[],
  giftRows: RawDossierRow[],
  coverages?: JudgeSliceCoverages
): LiveArchetypeDossier | null {
  const { trimmed, cleanedKey, norm, firstTok, lastTok } = parseJudgeLookupTokens(key);
  const cp =
    peopleRows.find((p) => s(p.person_id) === trimmed || s(p.slug).toLowerCase() === trimmed.toLowerCase()) ??
    peopleRows.find((p) => {
      const full = `${s(p.name_first)} ${s(p.name_last)}`.replace(/[^a-z0-9]+/gi, ' ').trim().toLowerCase();
      const fullMid = `${s(p.name_first)} ${s(p.name_middle)} ${s(p.name_last)}`.replace(/[^a-z0-9]+/gi, ' ').trim().toLowerCase();
      return (
        full === norm ||
        fullMid === norm ||
        (firstTok.length >= 2 &&
          lastTok.length >= 3 &&
          s(p.name_first).toLowerCase() === firstTok &&
          s(p.name_last).toLowerCase() === lastTok)
      );
    });
  if (!cp) return null;

  const pid = s(cp.person_id);
  const cpName =
    normalizeDisplayName(
      [s(cp.name_first), s(cp.name_middle), s(cp.name_last), s(cp.name_suffix)].filter(Boolean).join(' ')
    ) || cleanedKey;
  const discIds = new Set<string>();
  const discYearById = new Map<string, string>();
  const discRows: RawDossierRow[] = [];
  for (const d of discRowsAll) {
    if (s(d.person_id) === pid) {
      const did = s(d.financial_disclosure_id);
      discIds.add(did);
      discYearById.set(did, s(d.year));
      discRows.push(d);
    }
  }
  const reimb = reimbRows
    .filter((r) => discIds.has(s(r.financial_disclosure_id)))
    .sort((a, b) =>
      (discYearById.get(s(b.financial_disclosure_id)) || '').localeCompare(
        discYearById.get(s(a.financial_disclosure_id)) || ''
      )
    );
  const gifts = giftRows
    .filter((g) => discIds.has(s(g.financial_disclosure_id)))
    .sort((a, b) =>
      (discYearById.get(s(b.financial_disclosure_id)) || '').localeCompare(
        discYearById.get(s(a.financial_disclosure_id)) || ''
      )
    );

  const cpTables = buildJudicialDisclosureTables(reimb, gifts, discYearById, discRows, coverages);
  const clUrl = s(cp.slug)
    ? `https://www.courtlistener.com/person/${encodeURIComponent(pid)}/${encodeURIComponent(s(cp.slug))}/`
    : `https://www.courtlistener.com/person/${encodeURIComponent(pid)}/`;

  const cleanCpTitle = normalizeJudgeLookupName(cpName) || cpName;
  return {
    key: cleanCpTitle,
    archetype: 'federal-judge',
    archetypeLabel: 'Federal judicial officer',
    engineGroup: spec.engineGroup,
    title: cleanCpTitle,
    subtitle: 'Federal judge or judicial officer · CourtListener disclosure profile',
    catalogSources: ['spicygov'],
    servingTable: 'court_people',
    rollupMode,
    supportsParentRollup: false,
    inConnectionGraph: false,
    notableTwoHopPaths: [],
    precomputedTrails: [],
    conflictCount: 0,
    plainSummary: `${cleanCpTitle} is indexed in the CourtListener judicial directory with ${discIds.size} financial disclosure ${discIds.size === 1 ? 'filing' : 'filings'}, ${reimb.length} travel ${reimb.length === 1 ? 'reimbursement' : 'reimbursements'}, and ${gifts.length} disclosed ${gifts.length === 1 ? 'gift' : 'gifts'}.`,
    whyItMatters:
      'Tracks financial disclosures, travel reimbursements, and gifts for bankruptcy, magistrate, and federal judicial officers alongside Article III judges.',
    externalLinks: [{ label: 'CourtListener judge profile', url: clUrl }],
    identifiersHeading: 'Judicial record',
    identifiers: [
      { label: 'CourtListener ID', value: pid, system: 'plain', href: clUrl },
      ...(s(cp.dob_city) || s(cp.dob_state)
        ? [{ label: 'Birthplace', value: [s(cp.dob_city), s(cp.dob_state)].filter(Boolean).join(', '), system: 'plain' }]
        : []),
    ],
    stats: buildJudicialDisclosureStats({
      disclosureCount: discIds.size,
      reimbCount: reimb.length,
      giftCount: gifts.length,
      disclosureTargetSectionId: discRows.length > 0 ? 'judge-disclosures' : undefined,
      disclosureStafferNote: 'court_financial_disclosures by person_id.',
    }),
    relationships: [],
    tables: cpTables,
    ddkTables: [
      {
        tableName: 'court_people',
        plainRole: 'CourtListener judicial directory (Article III, Bankruptcy, and Magistrate judges)',
        filterHint: `person_id = ${pid}`,
      },
      {
        tableName: 'court_financial_disclosures',
        plainRole: 'Annual judicial financial disclosure filings',
        filterHint: `person_id = ${pid}`,
      },
      {
        tableName: 'court_financial_disclosure_reimbursements',
        plainRole: 'Disclosed judicial travel reimbursements',
      },
    ],
  };
}

function buildJudicialDisclosureStats(params: {
  disclosureCount: number;
  reimbCount: number;
  giftCount: number;
  disclosureTargetSectionId?: string;
  disclosureStafferNote: string;
}): LiveArchetypeDossier['stats'] {
  return [
    {
      label: 'Financial disclosures',
      value: params.disclosureCount.toLocaleString('en-US'),
      unit: 'filings',
      ...(params.disclosureTargetSectionId
        ? { targetSectionId: params.disclosureTargetSectionId }
        : {}),
      plainNote: 'Annual judicial financial disclosure filings indexed.',
      stafferNote: params.disclosureStafferNote,
    },
    {
      label: 'Travel reimbursements',
      value: params.reimbCount.toLocaleString('en-US'),
      unit: 'trips',
      targetSectionId: params.reimbCount > 0 ? 'judge-reimbursements' : undefined,
      plainNote: 'Privately funded trips reported in financial disclosures.',
      stafferNote: 'court_financial_disclosure_reimbursements.',
    },
    {
      label: 'Disclosed gifts',
      value: params.giftCount.toLocaleString('en-US'),
      unit: 'entries',
      targetSectionId: params.giftCount > 0 ? 'judge-gifts' : undefined,
      plainNote: 'Reportable gifts recorded across disclosure filings.',
      stafferNote: 'court_financial_disclosure_gifts.',
    },
  ];
}

export function transformFjcJudgeDossier(
  spec: ArchetypeSpec,
  rollupMode: RollupMode,
  matched: RawDossierRow,
  apptRows: RawDossierRow[],
  termRows: RawDossierRow[],
  peopleRows: RawDossierRow[],
  discRows: RawDossierRow[],
  reimbRows: RawDossierRow[],
  giftRows: RawDossierRow[],
  coverages?: JudgeSliceCoverages
): LiveArchetypeDossier {
  const nid = s(matched.nid);
  const fullName = normalizeDisplayName(
    [s(matched.first_name), s(matched.middle_name_raw), s(matched.last_name), s(matched.suffix_raw)]
      .filter(Boolean)
      .join(' ')
  );

  const appts = apptRows
    .filter((a) => s(a.nid) === nid)
    .sort((a, b) => n(b.service_ordinal) - n(a.service_ordinal));
  const termByOrd = new Map<string, RawDossierRow>();
  for (const t of termRows) {
    if (s(t.nid) === nid) termByOrd.set(s(t.service_ordinal), t);
  }

  const fjcIdRaw = s(matched.jid_raw) || nid;
  const fjcBirthYear = s(matched.birth_year_raw).slice(0, 4);
  const fjcFirst = s(matched.first_name).toLowerCase().trim();
  const fjcMiddle = s(matched.middle_name_raw).toLowerCase().replace(/[^a-z]/g, '');
  const fjcLast = s(matched.last_name).toLowerCase().trim();
  const fjcSuffix = s(matched.suffix_raw).toLowerCase().replace(/[^a-z]/g, '');

  const matchedCourtPerson =
    peopleRows.find(
      (p) => s(p.fjc_id) && (s(p.fjc_id) === nid || s(p.fjc_id) === fjcIdRaw)
    ) ??
    peopleRows.find((p) => {
      if (s(p.fjc_id)) return false;
      const pFirst = s(p.name_first).toLowerCase().trim();
      const pLast = s(p.name_last).toLowerCase().trim();
      const pMiddle = s(p.name_middle).toLowerCase().replace(/[^a-z]/g, '');
      const pSuffix = s(p.name_suffix).toLowerCase().replace(/[^a-z]/g, '');
      const pDobYear = s(p.date_dob).slice(0, 4);
      if (!pFirst || !pLast || pFirst !== fjcFirst || pLast !== fjcLast) return false;
      if (fjcMiddle && pMiddle) {
        const sameMid = pMiddle === fjcMiddle || (pMiddle.length === 1 && fjcMiddle.startsWith(pMiddle)) || (fjcMiddle.length === 1 && pMiddle.startsWith(fjcMiddle));
        if (!sameMid) return false;
      } else if (fjcMiddle !== pMiddle) {
        return false;
      }
      if (fjcSuffix !== pSuffix) return false;
      if (fjcBirthYear && pDobYear && fjcBirthYear !== pDobYear) return false;
      return Boolean(fjcBirthYear && pDobYear && fjcBirthYear === pDobYear);
    });

  const discIds = new Set<string>();
  const discYearById = new Map<string, string>();
  if (matchedCourtPerson) {
    const pid = s(matchedCourtPerson.person_id);
    for (const d of discRows) {
      if (s(d.person_id) === pid) {
        const did = s(d.financial_disclosure_id);
        discIds.add(did);
        discYearById.set(did, s(d.year));
      }
    }
  }

  const reimb = reimbRows.filter((r) => discIds.has(s(r.financial_disclosure_id)));
  const gifts = giftRows.filter((g) => discIds.has(s(g.financial_disclosure_id)));

  const tables: DataTableSection[] = [];
  if (appts.length > 0) {
    tables.push({
      id: 'judge-appointments',
      title: 'Federal judicial appointments',
      subtitle: 'Article III court seats, nominating presidents, ABA ratings, and Senate confirmation records.',
      sourceTable: 'fjc_appointments',
      ...(coverages?.appts ? { coverage: coverages.appts } : {}),
      columns: [
        { key: 'title', label: 'Judicial seat and court' },
        { key: 'president', label: 'Appointing president' },
        { key: 'nominated', label: 'Nominated', mono: true },
        { key: 'vote', label: 'Senate vote or ABA' },
        { key: 'status', label: 'Service status' },
      ],
      rows: appts.map((a, idx) => {
        const term = termByOrd.get(s(a.service_ordinal));
        const statusBits = [
          s(term?.senior_status_date)
            ? `Senior status ${formatCleanDateToken(s(term?.senior_status_date))}`
            : '',
          s(term?.termination_date)
            ? `Ended ${formatCleanDateToken(s(term?.termination_date))}${s(term?.termination_reason_raw) ? ` (${s(term?.termination_reason_raw)})` : ''}`
            : 'Active or ongoing',
        ].filter(Boolean);
        return {
          id: `appt-${idx}`,
          cells: {
            title: s(a.appointment_title_raw) || s(a.court_label_id) || 'Federal judge',
            president: `${s(a.appointing_president_raw) || '—'}${s(a.appointing_president_party_raw) ? ` (${s(a.appointing_president_party_raw)})` : ''}`,
            nominated: formatCleanDateToken(s(a.nomination_date)) || '—',
            vote:
              [s(a.ayes_nays_raw) || s(a.senate_vote_type_raw), s(a.aba_rating_raw)]
                .filter(Boolean)
                .join(' · ') || '—',
            status: statusBits.join(' · '),
          },
        };
      }),
    });
  }
  tables.push(...buildJudicialDisclosureTables(reimb, gifts, discYearById, undefined, coverages));

  const latestAppt = appts[0];
  const bioUrl = s(matched.biography_url);

  return {
    key: nid,
    archetype: 'federal-judge',
    archetypeLabel: spec.label,
    engineGroup: spec.engineGroup,
    title: fullName,
    subtitle: [
      s(latestAppt?.appointment_title_raw) || 'Article III federal judge',
      s(latestAppt?.appointing_president_raw)
        ? `Appointed by ${s(latestAppt?.appointing_president_raw)}`
        : '',
    ]
      .filter(Boolean)
      .join(' · '),
    catalogSources: ['spicygov'],
    servingTable: 'fjc_judges',
    rollupMode,
    supportsParentRollup: false,
    inConnectionGraph: false,
    notableTwoHopPaths: [],
    precomputedTrails: [],
    conflictCount: 0,
    plainSummary: `${fullName} has ${appts.length} federal judicial ${appts.length === 1 ? 'appointment' : 'appointments'} in the Federal Judicial Center biography database${discIds.size > 0 ? `, with ${discIds.size} financial disclosure filings (${reimb.length} travel reimbursements, ${gifts.length} gift entries)` : ''}.`,
    whyItMatters:
      'Unifies Federal Judicial Center appointment history with CourtListener judicial financial disclosure filings.',
    externalLinks: bioUrl ? [{ label: 'Federal Judicial Center bio', url: bioUrl }] : [],
    identifiersHeading: 'Judicial record',
    identifiers: [
      { label: 'FJC judge ID', value: nid, system: 'plain' },
      ...(s(matched.birth_year_raw) ? [{ label: 'Born', value: s(matched.birth_year_raw), system: 'plain' }] : []),
      ...(s(matched.death_year_raw) ? [{ label: 'Died', value: s(matched.death_year_raw), system: 'plain' }] : []),
    ],
    stats: [
      {
        label: 'Judicial appointments',
        value: appts.length.toLocaleString('en-US'),
        unit: appts.length === 1 ? 'seat' : 'seats',
        targetSectionId: appts.length > 0 ? 'judge-appointments' : undefined,
        plainNote: 'Article III appointments recorded by the Federal Judicial Center.',
        stafferNote: 'fjc_appointments by nid.',
      },
      ...buildJudicialDisclosureStats({
        disclosureCount: discIds.size,
        reimbCount: reimb.length,
        giftCount: gifts.length,
        disclosureStafferNote: 'court_financial_disclosures joined via court_people.',
      }),
    ],
    relationships: [],
    tables,
    ddkTables: [
      { tableName: 'fjc_judges', plainRole: 'Federal Judicial Center judge biographical directory', filterHint: `nid = ${nid}` },
      { tableName: 'fjc_appointments', plainRole: 'Nominations, confirmation votes, and court seats', filterHint: `nid = ${nid}` },
      { tableName: 'court_financial_disclosure_reimbursements', plainRole: 'Disclosed judicial travel reimbursements' },
    ],
  };
}

export async function buildFederalJudgeDossier(
  spec: ArchetypeSpec,
  key: string,
  rollupMode: RollupMode
): Promise<LiveArchetypeDossier | null> {
  const judgesSlice = await readCachedDossierSlice(
    'fjc_judges',
    [
      'nid',
      'jid_raw',
      'last_name',
      'first_name',
      'middle_name_raw',
      'suffix_raw',
      'gender_raw',
      'birth_year_raw',
      'death_year_raw',
      'biography_url',
    ],
    5000
  );
  const judges = judgesSlice.rows;
  if (!judges.length) return null;

  const matched = matchFjcJudgeRow(judges, key);
  if (!matched) {
    const [peopleSlice, discSlice, reimbSlice, giftsSlice] = await Promise.all([
      readCachedDossierSlice(
        'court_people',
        ['person_id', 'fjc_id', 'slug', 'name_first', 'name_middle', 'name_last', 'name_suffix', 'dob_city', 'dob_state'],
        17000
      ),
      readCachedDossierSlice('court_financial_disclosures', ['financial_disclosure_id', 'year', 'person_id', 'report_type'], 33000),
      readCachedDossierSlice('court_financial_disclosure_reimbursements', ['financial_disclosure_id', 'source', 'date_raw', 'location', 'purpose'], 34000),
      readCachedDossierSlice('court_financial_disclosure_gifts', ['financial_disclosure_id', 'source', 'description', 'value'], 2500),
    ]);
    return transformCourtPeopleFallbackDossier(
      spec,
      key,
      rollupMode,
      peopleSlice.rows,
      discSlice.rows,
      reimbSlice.rows,
      giftsSlice.rows,
      {
        disc: discSlice.coverage,
        reimb: reimbSlice.coverage,
        gifts: giftsSlice.coverage,
      }
    );
  }

  const [apptsSlice, termsSlice, peopleSlice, discSlice, reimbSlice, giftsSlice] = await Promise.all([
    readCachedDossierSlice(
      'fjc_appointments',
      [
        'nid',
        'service_ordinal',
        'appointment_kind',
        'court_label_id',
        'appointment_title_raw',
        'appointing_president_raw',
        'appointing_president_party_raw',
        'aba_rating_raw',
        'senate_vote_type_raw',
        'ayes_nays_raw',
        'nomination_date',
      ],
      5500
    ),
    readCachedDossierSlice(
      'fjc_service_terms',
      ['nid', 'service_ordinal', 'court_label_id', 'senior_status_date', 'termination_date', 'termination_reason_raw'],
      5500
    ),
    readCachedDossierSlice('court_people', ['person_id', 'fjc_id', 'name_first', 'name_middle', 'name_last', 'name_suffix', 'date_dob'], 17000),
    readCachedDossierSlice('court_financial_disclosures', ['financial_disclosure_id', 'year', 'person_id', 'report_type'], 33000),
    readCachedDossierSlice('court_financial_disclosure_reimbursements', ['financial_disclosure_id', 'source', 'date_raw', 'location', 'purpose'], 34000),
    readCachedDossierSlice('court_financial_disclosure_gifts', ['financial_disclosure_id', 'source', 'description', 'value'], 2500),
  ]);

  return transformFjcJudgeDossier(
    spec,
    rollupMode,
    matched,
    apptsSlice.rows,
    termsSlice.rows,
    peopleSlice.rows,
    discSlice.rows,
    reimbSlice.rows,
    giftsSlice.rows,
    {
      appts: apptsSlice.coverage,
      disc: discSlice.coverage,
      reimb: reimbSlice.coverage,
      gifts: giftsSlice.coverage,
    }
  );
}
