import type { ArchetypeSpec } from '../data/archetypeRegistry.ts';
import type {
  DataTableSection,
  DdkTableRef,
  KeyStat,
  LiveArchetypeDossier,
  RollupMode,
} from '../types/civic.ts';
import {
  formatBillVersionCode,
  formatCleanDateToken,
  normalizeCaseName,
  normalizeDisplayName,
  normalizeHearingTitle,
  normalizeJudgeLookupName,
  parseDistrictCode,
  US_STATE_BY_ABBR,
} from '../utils/displayNormalization.ts';
import { formatCongressFilter, formatCongressSession } from './topics.ts';
import {
  asNumber as n,
  asString as s,
  BILL_TYPE_LABELS,
  formatBillCode,
  truncateText as clip,
} from '../utils/civicPrimitives.ts';
import { formatUsdCompact } from '../utils/formatters.ts';
import { readBoundedParquetSlice } from './extendedLiveInsights.ts';
import { getLiveManifest } from './manifestService.ts';
import { logDegradedRead } from './logger.ts';
import { TtlCache } from './ttlCache.ts';

type RawRow = Record<string, unknown>;

const SLICE_CACHE = new TtlCache<{ rows: RawRow[]; totalRows: number }>({
  ttlMs: 10 * 60 * 1000,
  maxEntries: 80,
});

function parseSortableDate(raw: string): number {
  const clean = raw.trim();
  if (!clean) return 0;
  const iso = clean.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (iso) return Date.UTC(Number(iso[1]), Number(iso[2]) - 1, Number(iso[3]));
  const us = clean.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/);
  if (us) return Date.UTC(Number(us[3]), Number(us[1]) - 1, Number(us[2]));
  const compact = clean.match(/^(\d{4})(\d{2})(\d{2})$/);
  if (compact) return Date.UTC(Number(compact[1]), Number(compact[2]) - 1, Number(compact[3]));
  const parsed = Date.parse(clean);
  return Number.isNaN(parsed) ? 0 : parsed;
}

function stripHtml(html: string): string {
  return html
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

async function readCachedSlice(
  tableName: string,
  columns: string[],
  maxRows: number,
  fromTail = false
): Promise<{ rows: RawRow[]; totalRows: number }> {
  const cacheKey = `${tableName}:${columns.join(',')}:${maxRows}:${fromTail ? 'tail' : 'head'}`;
  const cached = SLICE_CACHE.get(cacheKey);
  if (cached) {
    return cached;
  }
  const manifest = await getLiveManifest();
  const entry = manifest.byTableName[tableName];
  if (!entry?.url) {
    return { rows: [], totalRows: 0 };
  }
  const totalRows = entry.rowCount ?? 0;
  try {
    const slice = await readBoundedParquetSlice(
      manifest,
      tableName,
      columns,
      maxRows,
      Math.max(1500, maxRows),
      { fromHead: !fromTail }
    );
    const result = { rows: slice.rows, totalRows };
    SLICE_CACHE.set(cacheKey, result);
    return result;
  } catch (err) {
    logDegradedRead('entityDossier', tableName, err);
    return { rows: [], totalRows };
  }
}

function emptyDossier(
  spec: ArchetypeSpec,
  key: string,
  rollupMode: RollupMode,
  ddkTables: DdkTableRef[] = []
): LiveArchetypeDossier {
  return {
    key,
    archetype: spec.id,
    archetypeLabel: spec.label,
    engineGroup: spec.engineGroup,
    title: key || spec.label,
    subtitle: 'No matching record found in this release',
    catalogSources: ['spicygov'],
    servingTable: spec.servingTable,
    rollupMode,
    supportsParentRollup: spec.supportsParentRollup,
    inConnectionGraph: false,
    notableTwoHopPaths: [],
    precomputedTrails: [],
    conflictCount: 0,
    notFound: true,
    suggestedSearchQuery: key,
    plainSummary: `No exact ${spec.label.toLowerCase()} record matched “${key}” in the indexed federal datasets.`,
    whyItMatters: '',
    identifiers: [{ label: 'Lookup query', value: key, system: 'plain' }],
    stats: [],
    relationships: [],
    tables: [],
    ddkTables,
  };
}

// ============================================================================
// 1. MEMBER OF CONGRESS (bioguide_id or full name)
// ============================================================================
export async function buildMemberOfCongressDossier(
  spec: ArchetypeSpec,
  key: string,
  rollupMode: RollupMode
): Promise<LiveArchetypeDossier | null> {
  const { rows: members } = await readCachedSlice(
    'members',
    [
      'bioguide_id',
      'name_official_full',
      'name_first',
      'name_last',
      'current_term_type',
      'current_term_state',
      'current_term_party',
      'current_term_district',
    ],
    13000
  );
  if (!members.length) return null;

  const trimmed = key.trim();
  const lower = trimmed.toLowerCase();
  const normalizedQuery = lower.replace(/[^a-z0-9]+/g, ' ').trim();

  const matched =
    members.find((m) => s(m.bioguide_id).toLowerCase() === lower) ??
    members.find((m) => s(m.name_official_full).toLowerCase() === lower) ??
    members.find((m) => {
      const full = `${s(m.name_first)} ${s(m.name_last)}`.trim().toLowerCase();
      return full === normalizedQuery;
    }) ??
    members.find((m) => {
      const full = s(m.name_official_full).toLowerCase();
      return normalizedQuery.length >= 5 && full.includes(normalizedQuery);
    });

  if (!matched) return null;

  const bioguideId = s(matched.bioguide_id);
  const fullName =
    normalizeDisplayName(
      s(matched.name_official_full) || `${s(matched.name_first)} ${s(matched.name_last)}`.trim()
    ) || bioguideId;

  const [termsSlice, billsSlice, scLinksSlice, scMetaSlice, scRatingsSlice] = await Promise.all([
    readCachedSlice(
      'member_terms',
      [
        'bioguide_id',
        'term_index',
        'term_type',
        'term_start',
        'term_end',
        'term_state',
        'term_party',
        'term_district',
      ],
      46000
    ),
    readCachedSlice(
      'congress_bills',
      [
        'bill_id',
        'congress',
        'bill_type',
        'bill_number',
        'title',
        'introduced_date',
        'latest_action_date',
        'latest_action_text',
        'policy_area',
        'sponsor_bioguide_id',
        'cosponsor_count',
      ],
      25000,
      false
    ),
    readCachedSlice(
      'scorecard_member_links',
      ['scorecard_id', 'publisher_member_key', 'bioguide_id'],
      220000
    ),
    readCachedSlice(
      'scorecards',
      ['scorecard_id', 'publisher_name_text', 'title', 'congress_text', 'year_text', 'source_url'],
      1000
    ),
    readCachedSlice(
      'scorecard_member_ratings',
      ['scorecard_id', 'metric_id', 'publisher_member_key', 'value_text', 'value_number', 'value_status_text', 'source_url'],
      60000,
      true
    ),
  ]);

  const memberTerms = termsSlice.rows
    .filter((t) => s(t.bioguide_id).toLowerCase() === bioguideId.toLowerCase())
    .sort((a, b) => s(b.term_start).localeCompare(s(a.term_start)));

  const latestTerm = memberTerms[0];
  const rawChamber = s(latestTerm?.term_type || matched.current_term_type).toLowerCase();
  const latestChamber =
    rawChamber === 'sen'
      ? 'U.S. Senator'
      : rawChamber === 'rep'
        ? 'U.S. Representative'
        : 'Member of Congress';
  const latestState = s(latestTerm?.term_state || matched.current_term_state);
  const latestParty = s(latestTerm?.term_party || matched.current_term_party);
  const latestDistrict = s(latestTerm?.term_district || matched.current_term_district);

  const sponsoredBills = billsSlice.rows
    .filter((b) => s(b.sponsor_bioguide_id).toLowerCase() === bioguideId.toLowerCase())
    .sort(
      (a, b) =>
        n(b.congress) - n(a.congress) ||
        s(b.latest_action_date || b.introduced_date).localeCompare(
          s(a.latest_action_date || a.introduced_date)
        )
    );

  // Join scorecard_member_links -> scorecard_member_ratings -> scorecards
  const memberScKeys = new Set<string>();
  for (const lk of scLinksSlice.rows) {
    if (s(lk.bioguide_id).toLowerCase() === bioguideId.toLowerCase()) {
      memberScKeys.add(`${s(lk.scorecard_id)}::${s(lk.publisher_member_key)}`);
    }
  }
  const scMetaById = new Map<string, RawRow>();
  for (const sc of scMetaSlice.rows) {
    scMetaById.set(s(sc.scorecard_id), sc);
  }
  const seenSc = new Set<string>();
  const ratings = scRatingsSlice.rows
    .filter((r) => {
      const mid = s(r.metric_id).toLowerCase();
      if (mid.includes('possible') || mid.includes('max_score')) return false;
      const composite = `${s(r.scorecard_id)}::${s(r.publisher_member_key)}`;
      if (!memberScKeys.has(composite)) return false;
      const dedupeKey = `${s(r.scorecard_id)}::${mid}`;
      if (seenSc.has(dedupeKey)) return false;
      seenSc.add(dedupeKey);
      return true;
    })
    .map((r) => {
      const meta = scMetaById.get(s(r.scorecard_id));
      const rawVal = s(r.value_text) || (r.value_number != null ? String(r.value_number) : s(r.value_status_text));
      const scoreDisplay =
        /^\d+(?:\.\d+)?$/.test(rawVal) && Number(rawVal) <= 100 && !s(r.metric_id).toLowerCase().includes('vote')
          ? `${Math.round(Number(rawVal))}%`
          : rawVal || '—';
      return {
        scorecardTitle: s(meta?.title) || s(meta?.publisher_name_text) || 'Policy Scorecard',
        publisher: s(meta?.publisher_name_text) || '',
        year: s(meta?.year_text) || s(meta?.congress_text) || '—',
        score: scoreDisplay,
        url: s(r.source_url) || s(meta?.source_url),
      };
    })
    .sort((a, b) => b.year.localeCompare(a.year));

  const oldestTerm = memberTerms[memberTerms.length - 1];
  const firstYear = formatCleanDateToken(s(oldestTerm?.term_start)).slice(0, 4);
  const lastYear = formatCleanDateToken(s(latestTerm?.term_end)).slice(0, 4);
  const serviceSpan =
    firstYear && lastYear ? `${firstYear}–${lastYear}` : firstYear || lastYear || 'Recorded';

  const tables: DataTableSection[] = [];

  if (memberTerms.length > 0) {
    tables.push({
      id: 'member-terms',
      title: 'Congressional Terms Served',
      subtitle: 'Official chamber, state, district, and party affiliations across congressional sessions.',
      sourceTable: 'member_terms',
      columns: [
        { key: 'chamber', label: 'Chamber' },
        { key: 'state', label: 'State / District' },
        { key: 'party', label: 'Party' },
        { key: 'dates', label: 'Term Dates', mono: true },
      ],
      rows: memberTerms.slice(0, 60).map((t, idx) => {
        const st = s(t.term_state);
        const dist = s(t.term_district);
        const distLabel = st && dist ? `${st}-${dist.padStart(2, '0')}` : st || '—';
        return {
          id: `term-${idx}`,
          cells: {
            chamber:
              s(t.term_type).toLowerCase() === 'sen'
                ? 'U.S. Senate'
                : s(t.term_type).toLowerCase() === 'rep'
                  ? 'U.S. House'
                  : s(t.term_type) || 'Congress',
            state: distLabel,
            party: s(t.term_party) || '—',
            dates: `${formatCleanDateToken(s(t.term_start)) || '—'} to ${formatCleanDateToken(s(t.term_end)) || 'present'}`,
          },
          cellDestinations:
            st && dist
              ? {
                  state: {
                    kind: 'archetype',
                    archetype: 'place-district',
                    key: `${st}-${dist.padStart(2, '0')}`,
                  },
                }
              : undefined,
        };
      }),
    });
  }

  if (sponsoredBills.length > 0) {
    tables.push({
      id: 'member-sponsored-bills',
      title: 'Sponsored Legislation (Recent Congresses)',
      subtitle: 'Bills introduced as primary sponsor in recent indexed congressional sessions.',
      sourceTable: 'congress_bills',
      columns: [
        { key: 'bill', label: 'Bill', mono: true },
        { key: 'title', label: 'Title' },
        { key: 'policy', label: 'Policy Area' },
        { key: 'introduced', label: 'Introduced', mono: true },
        { key: 'cosponsors', label: 'Cosponsors', align: 'right', mono: true },
      ],
      rows: sponsoredBills.slice(0, 60).map((b, idx) => {
        const billId = s(b.bill_id);
        const bt = s(b.bill_type).toLowerCase();
        const billDisplay = `${formatBillCode(bt, s(b.bill_number))} (${s(b.congress)}th)`;
        return {
          id: `bill-${billId}-${idx}`,
          cells: {
            bill: billDisplay,
            title: clip(s(b.title) || billDisplay, 140),
            policy: s(b.policy_area) || '—',
            introduced: formatCleanDateToken(s(b.introduced_date)) || '—',
            cosponsors: n(b.cosponsor_count).toLocaleString('en-US'),
          },
          cellSubtext: s(b.latest_action_text)
            ? { title: `Latest: ${clip(s(b.latest_action_text), 110)}` }
            : undefined,
          cellDestinations: billId
            ? {
                bill: { kind: 'archetype', archetype: 'bill-diff', key: billId },
                title: { kind: 'archetype', archetype: 'bill-diff', key: billId },
              }
            : undefined,
        };
      }),
    });
  }

  if (ratings.length > 0) {
    tables.push({
      id: 'member-scorecards',
      title: 'Advocacy & Policy Scorecard Ratings',
      subtitle: 'Voting alignment scores recorded across civic and advocacy scorecards.',
      sourceTable: 'scorecard_member_ratings',
      columns: [
        { key: 'org', label: 'Scorecard' },
        { key: 'year', label: 'Session / Year', mono: true },
        { key: 'score', label: 'Rating', align: 'right', mono: true },
      ],
      rows: ratings.slice(0, 40).map((r, idx) => ({
        id: `sc-${idx}`,
        cells: {
          org: r.scorecardTitle,
          year: r.year,
          score: r.score,
        },
        cellSubtext:
          r.publisher && r.publisher.toLowerCase() !== r.scorecardTitle.toLowerCase()
            ? { org: r.publisher }
            : undefined,
        cellHrefs: r.url.startsWith('http')
          ? { org: { url: r.url, label: `Open ${r.scorecardTitle}`, external: true } }
          : undefined,
      })),
    });
  }

  const stats: KeyStat[] = [
    {
      label: 'Terms served',
      value: String(memberTerms.length || 1),
      unit: (memberTerms.length || 1) === 1 ? 'term' : 'terms',
      scopeNote: serviceSpan,
      targetSectionId: memberTerms.length > 0 ? 'member-terms' : undefined,
      plainNote: 'Recorded congressional terms in the federal member directory.',
      stafferNote: 'member_terms count by bioguide_id.',
    },
    {
      label: 'Sponsored bills (recent)',
      value: sponsoredBills.length.toLocaleString('en-US'),
      unit: sponsoredBills.length === 1 ? 'bill' : 'bills',
      scopeNote: 'From recent 25,000-bill indexed slice',
      targetSectionId: sponsoredBills.length > 0 ? 'member-sponsored-bills' : undefined,
      plainNote: 'Legislation introduced as primary sponsor.',
      stafferNote: 'congress_bills matched on sponsor_bioguide_id.',
    },
  ];
  if (ratings.length > 0) {
    stats.push({
      label: 'Scorecard ratings',
      value: ratings.length.toLocaleString('en-US'),
      unit: ratings.length === 1 ? 'rating' : 'ratings',
      targetSectionId: 'member-scorecards',
      plainNote: 'Recorded advocacy voting scores.',
      stafferNote: 'scorecard_member_ratings joined via scorecard_member_links.',
    });
  }

  const bioguideUrl = `https://bioguide.congress.gov/search/bio/${encodeURIComponent(bioguideId)}`;
  const congressUrl = `https://www.congress.gov/member/${encodeURIComponent(bioguideId)}`;

  return {
    key: bioguideId,
    archetype: 'member-of-congress',
    archetypeLabel: spec.label,
    engineGroup: spec.engineGroup,
    title: fullName,
    subtitle: [
      latestChamber,
      latestParty,
      latestState ? (latestDistrict ? `${latestState}-${latestDistrict.padStart(2, '0')}` : latestState) : '',
      serviceSpan,
    ]
      .filter(Boolean)
      .join(' · '),
    catalogSources: ['spicygov'],
    servingTable: 'members',
    rollupMode,
    supportsParentRollup: false,
    inConnectionGraph: false,
    notableTwoHopPaths: [],
    precomputedTrails: [],
    conflictCount: 0,
    plainSummary: `${fullName} (${bioguideId}) served ${memberTerms.length || 1} congressional ${(memberTerms.length || 1) === 1 ? 'term' : 'terms'} (${serviceSpan})${latestState ? ` representing ${latestState}${latestDistrict ? ` District ${latestDistrict}` : ''}` : ''}.`,
    whyItMatters:
      'Connects official congressional biographical records, legislative sponsorship, and external voting scorecards.',
    externalLinks: [
      { label: 'Congress.gov Member Profile', url: congressUrl },
      { label: 'Bioguide Directory', url: bioguideUrl },
    ],
    identifiersHeading: 'Member Record',
    identifiers: [
      { label: 'Bioguide ID', value: bioguideId, system: 'congress_gov', href: congressUrl },
      ...(latestParty ? [{ label: 'Party', value: latestParty, system: 'plain' }] : []),
      ...(latestState ? [{ label: 'State', value: latestState, system: 'plain' }] : []),
      { label: 'Service Span', value: serviceSpan, system: 'plain' },
    ],
    stats,
    relationships: [],
    tables,
    ddkTables: [
      {
        tableName: 'members',
        plainRole: 'Historical and current members of Congress keyed by Bioguide ID',
        filterHint: `bioguide_id = '${bioguideId}'`,
      },
      {
        tableName: 'member_terms',
        plainRole: 'Individual House and Senate terms by chamber, state, district, and party',
        filterHint: `bioguide_id = '${bioguideId}'`,
      },
      {
        tableName: 'congress_bills',
        plainRole: 'Bills and resolutions sponsored in Congress',
        filterHint: `sponsor_bioguide_id = '${bioguideId}'`,
      },
    ],
  };
}

// ============================================================================
// 2. FEDERAL JUDGE & JUSTICE (FJC nid or judge name)
// ============================================================================
export async function buildFederalJudgeDossier(
  spec: ArchetypeSpec,
  key: string,
  rollupMode: RollupMode
): Promise<LiveArchetypeDossier | null> {
  const { rows: judges } = await readCachedSlice(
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
  if (!judges.length) return null;

  const trimmed = key.trim();
  const cleanedKey = normalizeJudgeLookupName(trimmed);
  const norm = cleanedKey.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  const normTokens = norm.split(' ').filter(Boolean);
  const firstTok = normTokens[0] || '';
  const lastTok = normTokens[normTokens.length - 1] || '';

  const matched =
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
      return norm.length >= 5 && (full.includes(norm) || (firstTok.length >= 2 && lastTok.length >= 3 && s(j.first_name).toLowerCase() === firstTok && s(j.last_name).toLowerCase() === lastTok));
    });

  if (!matched) {
    // Fallback for Bankruptcy, Magistrate, and non-Article III judges indexed in CourtListener court_people
    const [peopleSlice, discSlice, reimbSlice, giftsSlice] = await Promise.all([
      readCachedSlice('court_people', ['person_id', 'fjc_id', 'slug', 'name_first', 'name_middle', 'name_last', 'name_suffix', 'dob_city', 'dob_state'], 17000),
      readCachedSlice('court_financial_disclosures', ['financial_disclosure_id', 'year', 'person_id', 'report_type'], 33000),
      readCachedSlice('court_financial_disclosure_reimbursements', ['financial_disclosure_id', 'source', 'date_raw', 'location', 'purpose'], 34000),
      readCachedSlice('court_financial_disclosure_gifts', ['financial_disclosure_id', 'source', 'description', 'value'], 2500),
    ]);
    const cp =
      peopleSlice.rows.find((p) => s(p.person_id) === trimmed || s(p.slug).toLowerCase() === trimmed.toLowerCase()) ??
      peopleSlice.rows.find((p) => {
        const full = `${s(p.name_first)} ${s(p.name_last)}`.replace(/[^a-z0-9]+/gi, ' ').trim().toLowerCase();
        const fullMid = `${s(p.name_first)} ${s(p.name_middle)} ${s(p.name_last)}`.replace(/[^a-z0-9]+/gi, ' ').trim().toLowerCase();
        return full === norm || fullMid === norm || (firstTok.length >= 2 && lastTok.length >= 3 && s(p.name_first).toLowerCase() === firstTok && s(p.name_last).toLowerCase() === lastTok);
      });
    if (!cp) return null;

    const pid = s(cp.person_id);
    const cpName = normalizeDisplayName([s(cp.name_first), s(cp.name_middle), s(cp.name_last), s(cp.name_suffix)].filter(Boolean).join(' ')) || cleanedKey;
    const discIds = new Set<string>();
    const discYearById = new Map<string, string>();
    const discRows: RawRow[] = [];
    for (const d of discSlice.rows) {
      if (s(d.person_id) === pid) {
        const did = s(d.financial_disclosure_id);
        discIds.add(did);
        discYearById.set(did, s(d.year));
        discRows.push(d);
      }
    }
    const reimb = reimbSlice.rows
      .filter((r) => discIds.has(s(r.financial_disclosure_id)))
      .sort((a, b) => (discYearById.get(s(b.financial_disclosure_id)) || '').localeCompare(discYearById.get(s(a.financial_disclosure_id)) || ''));
    const gifts = giftsSlice.rows
      .filter((g) => discIds.has(s(g.financial_disclosure_id)))
      .sort((a, b) => (discYearById.get(s(b.financial_disclosure_id)) || '').localeCompare(discYearById.get(s(a.financial_disclosure_id)) || ''));

    const cpTables: DataTableSection[] = [];
    if (reimb.length > 0) {
      cpTables.push({
        id: 'judge-reimbursements',
        title: 'Privately Funded Travel Reimbursements',
        subtitle: 'Travel, speaking, and seminar reimbursements disclosed on annual judicial financial reports.',
        sourceTable: 'court_financial_disclosure_reimbursements',
        columns: [
          { key: 'year', label: 'Year', mono: true },
          { key: 'source', label: 'Sponsoring Organization' },
          { key: 'location', label: 'Location' },
          { key: 'purpose', label: 'Purpose / Event' },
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
      cpTables.push({
        id: 'judge-gifts',
        title: 'Disclosed Judicial Gifts',
        subtitle: 'Reportable gifts recorded in judicial financial disclosure filings.',
        sourceTable: 'court_financial_disclosure_gifts',
        columns: [
          { key: 'year', label: 'Year', mono: true },
          { key: 'source', label: 'Gift Source' },
          { key: 'description', label: 'Description' },
          { key: 'value', label: 'Reported Value', align: 'right', mono: true },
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
    if (discRows.length > 0) {
      cpTables.push({
        id: 'judge-disclosures',
        title: 'Annual Judicial Financial Disclosures',
        subtitle: 'Financial disclosure filings archived in CourtListener.',
        sourceTable: 'court_financial_disclosures',
        columns: [
          { key: 'year', label: 'Year', mono: true },
          { key: 'reportType', label: 'Report Type' },
          { key: 'id', label: 'Disclosure ID', mono: true },
        ],
        rows: [...discRows]
          .sort((a, b) => s(b.year).localeCompare(s(a.year)))
          .slice(0, 40)
          .map((d, idx) => ({
            id: `disc-${idx}`,
            cells: {
              year: s(d.year) || '—',
              reportType: s(d.report_type) || 'Annual Financial Disclosure',
              id: s(d.financial_disclosure_id) || '—',
            },
          })),
      });
    }

    const clUrl = s(cp.slug)
      ? `https://www.courtlistener.com/person/${encodeURIComponent(pid)}/${encodeURIComponent(s(cp.slug))}/`
      : `https://www.courtlistener.com/person/${encodeURIComponent(pid)}/`;

    const cleanCpTitle = normalizeJudgeLookupName(cpName) || cpName;
    return {
      key: cleanCpTitle,
      archetype: 'federal-judge',
      archetypeLabel: 'Federal Judicial Officer',
      engineGroup: spec.engineGroup,
      title: cleanCpTitle,
      subtitle: 'Federal Judge / Judicial Officer · CourtListener Disclosure Profile',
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
      externalLinks: [{ label: 'CourtListener Judge Profile', url: clUrl }],
      identifiersHeading: 'Judicial Record',
      identifiers: [
        { label: 'CourtListener ID', value: pid, system: 'plain', href: clUrl },
        ...(s(cp.dob_city) || s(cp.dob_state)
          ? [{ label: 'Birthplace', value: [s(cp.dob_city), s(cp.dob_state)].filter(Boolean).join(', '), system: 'plain' }]
          : []),
      ],
      stats: [
        {
          label: 'Financial disclosures',
          value: discIds.size.toLocaleString('en-US'),
          unit: 'filings',
          targetSectionId: discRows.length > 0 ? 'judge-disclosures' : undefined,
          plainNote: 'Annual judicial financial disclosure filings indexed.',
          stafferNote: 'court_financial_disclosures by person_id.',
        },
        {
          label: 'Travel reimbursements',
          value: reimb.length.toLocaleString('en-US'),
          unit: 'trips',
          targetSectionId: reimb.length > 0 ? 'judge-reimbursements' : undefined,
          plainNote: 'Privately funded trips reported in financial disclosures.',
          stafferNote: 'court_financial_disclosure_reimbursements.',
        },
        {
          label: 'Disclosed gifts',
          value: gifts.length.toLocaleString('en-US'),
          unit: 'entries',
          targetSectionId: gifts.length > 0 ? 'judge-gifts' : undefined,
          plainNote: 'Reportable gifts recorded across disclosure filings.',
          stafferNote: 'court_financial_disclosure_gifts.',
        },
      ],
      relationships: [],
      tables: cpTables,
      ddkTables: [
        { tableName: 'court_people', plainRole: 'CourtListener judicial directory (Article III, Bankruptcy, and Magistrate judges)', filterHint: `person_id = ${pid}` },
        { tableName: 'court_financial_disclosures', plainRole: 'Annual judicial financial disclosure filings', filterHint: `person_id = ${pid}` },
        { tableName: 'court_financial_disclosure_reimbursements', plainRole: 'Disclosed judicial travel reimbursements' },
      ],
    };
  }

  const nid = s(matched.nid);
  const fullName = normalizeDisplayName(
    [s(matched.first_name), s(matched.middle_name_raw), s(matched.last_name), s(matched.suffix_raw)]
      .filter(Boolean)
      .join(' ')
  );

  const [apptsSlice, termsSlice, peopleSlice, discSlice, reimbSlice, giftsSlice] =
    await Promise.all([
      readCachedSlice(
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
      readCachedSlice(
        'fjc_service_terms',
        [
          'nid',
          'service_ordinal',
          'court_label_id',
          'senior_status_date',
          'termination_date',
          'termination_reason_raw',
        ],
        5500
      ),
      readCachedSlice('court_people', ['person_id', 'fjc_id', 'name_first', 'name_last'], 17000),
      readCachedSlice(
        'court_financial_disclosures',
        ['financial_disclosure_id', 'year', 'person_id', 'report_type'],
        33000
      ),
      readCachedSlice(
        'court_financial_disclosure_reimbursements',
        ['financial_disclosure_id', 'source', 'date_raw', 'location', 'purpose'],
        34000
      ),
      readCachedSlice(
        'court_financial_disclosure_gifts',
        ['financial_disclosure_id', 'source', 'description', 'value'],
        2500
      ),
    ]);

  const appts = apptsSlice.rows
    .filter((a) => s(a.nid) === nid)
    .sort((a, b) => n(b.service_ordinal) - n(a.service_ordinal));
  const termByOrd = new Map<string, RawRow>();
  for (const t of termsSlice.rows) {
    if (s(t.nid) === nid) termByOrd.set(s(t.service_ordinal), t);
  }

  const fjcIdRaw = s(matched.jid_raw) || nid;
  const matchedCourtPerson = peopleSlice.rows.find(
    (p) =>
      (s(p.fjc_id) && (s(p.fjc_id) === nid || s(p.fjc_id) === fjcIdRaw)) ||
      (s(p.name_last).toLowerCase() === s(matched.last_name).toLowerCase() &&
        s(p.name_first).toLowerCase() === s(matched.first_name).toLowerCase())
  );

  const discIds = new Set<string>();
  const discYearById = new Map<string, string>();
  if (matchedCourtPerson) {
    const pid = s(matchedCourtPerson.person_id);
    for (const d of discSlice.rows) {
      if (s(d.person_id) === pid) {
        const did = s(d.financial_disclosure_id);
        discIds.add(did);
        discYearById.set(did, s(d.year));
      }
    }
  }

  const reimb = reimbSlice.rows.filter((r) => discIds.has(s(r.financial_disclosure_id)));
  const gifts = giftsSlice.rows.filter((g) => discIds.has(s(g.financial_disclosure_id)));

  const tables: DataTableSection[] = [];
  if (appts.length > 0) {
    tables.push({
      id: 'judge-appointments',
      title: 'Federal Judicial Appointments',
      subtitle: 'Article III court seats, nominating presidents, ABA ratings, and Senate confirmation records.',
      sourceTable: 'fjc_appointments',
      columns: [
        { key: 'title', label: 'Judicial Seat & Court' },
        { key: 'president', label: 'Appointing President' },
        { key: 'nominated', label: 'Nominated', mono: true },
        { key: 'vote', label: 'Senate Vote / ABA' },
        { key: 'status', label: 'Service Status' },
      ],
      rows: appts.map((a, idx) => {
        const term = termByOrd.get(s(a.service_ordinal));
        const statusBits = [
          s(term?.senior_status_date)
            ? `Senior status ${formatCleanDateToken(s(term?.senior_status_date))}`
            : '',
          s(term?.termination_date)
            ? `Ended ${formatCleanDateToken(s(term?.termination_date))}${s(term?.termination_reason_raw) ? ` (${s(term?.termination_reason_raw)})` : ''}`
            : 'Active / ongoing',
        ].filter(Boolean);
        return {
          id: `appt-${idx}`,
          cells: {
            title: s(a.appointment_title_raw) || s(a.court_label_id) || 'Federal Judge',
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

  if (reimb.length > 0) {
    tables.push({
      id: 'judge-reimbursements',
      title: 'Privately Funded Travel Reimbursements',
      subtitle: 'Travel, speaking, and seminar reimbursements disclosed on annual judicial financial reports.',
      sourceTable: 'court_financial_disclosure_reimbursements',
      columns: [
        { key: 'year', label: 'Year', mono: true },
        { key: 'source', label: 'Sponsoring Organization' },
        { key: 'location', label: 'Location' },
        { key: 'purpose', label: 'Purpose / Event' },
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
      title: 'Disclosed Judicial Gifts',
      subtitle: 'Reportable gifts recorded in judicial financial disclosure filings.',
      sourceTable: 'court_financial_disclosure_gifts',
      columns: [
        { key: 'year', label: 'Year', mono: true },
        { key: 'source', label: 'Gift Source' },
        { key: 'description', label: 'Description' },
        { key: 'value', label: 'Reported Value', align: 'right', mono: true },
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

  const latestAppt = appts[0];
  const bioUrl = s(matched.biography_url);

  return {
    key: nid,
    archetype: 'federal-judge',
    archetypeLabel: spec.label,
    engineGroup: spec.engineGroup,
    title: fullName,
    subtitle: [
      s(latestAppt?.appointment_title_raw) || 'Article III Federal Judge',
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
    externalLinks: bioUrl
      ? [{ label: 'Federal Judicial Center Bio', url: bioUrl }]
      : [],
    identifiersHeading: 'Judicial Record',
    identifiers: [
      { label: 'FJC Judge ID', value: nid, system: 'plain' },
      ...(s(matched.birth_year_raw)
        ? [{ label: 'Born', value: s(matched.birth_year_raw), system: 'plain' }]
        : []),
      ...(s(matched.death_year_raw)
        ? [{ label: 'Died', value: s(matched.death_year_raw), system: 'plain' }]
        : []),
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
      {
        label: 'Financial disclosures',
        value: discIds.size.toLocaleString('en-US'),
        unit: 'filings',
        plainNote: 'Annual judicial financial disclosure filings indexed.',
        stafferNote: 'court_financial_disclosures joined via court_people.',
      },
      {
        label: 'Travel reimbursements',
        value: reimb.length.toLocaleString('en-US'),
        unit: 'trips',
        targetSectionId: reimb.length > 0 ? 'judge-reimbursements' : undefined,
        plainNote: 'Privately funded trips reported in financial disclosures.',
        stafferNote: 'court_financial_disclosure_reimbursements.',
      },
      {
        label: 'Disclosed gifts',
        value: gifts.length.toLocaleString('en-US'),
        unit: 'entries',
        targetSectionId: gifts.length > 0 ? 'judge-gifts' : undefined,
        plainNote: 'Reportable gifts recorded across disclosure filings.',
        stafferNote: 'court_financial_disclosure_gifts.',
      },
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

// ============================================================================
// 3. HEALTHCARE PROVIDER & PHYSICIAN (NPI or provider name)
// ============================================================================
export async function buildHealthcareProviderDossier(
  spec: ArchetypeSpec,
  key: string,
  rollupMode: RollupMode
): Promise<LiveArchetypeDossier | null> {
  const [medicareSlice, openPaySlice] = await Promise.all([
    readCachedSlice(
      'cms_medicare_provider',
      [
        'npi',
        'last_or_organization_name',
        'first_name',
        'entity_type',
        'specialty',
        'city',
        'state',
        'beneficiaries',
        'services',
        'submitted_charges_usd',
        'allowed_amount_usd',
        'medicare_payment_usd',
        'benefit_year',
      ],
      18000
    ),
    readCachedSlice(
      'cms_open_payments_summaries',
      [
        'program_year',
        'name',
        'recipient_type',
        'npi',
        'state',
        'payment_category',
        'general_amount_usd',
        'research_amount_usd',
        'category_amount_usd',
      ],
      18000
    ),
  ]);

  const trimmed = key.trim();
  const digits = trimmed.replace(/\D/g, '');
  const lower = trimmed.toLowerCase();

  const medMatches = medicareSlice.rows.filter((r) => {
    if (digits.length === 10 && s(r.npi) === digits) return true;
    const full = `${s(r.first_name)} ${s(r.last_or_organization_name)}`.trim().toLowerCase();
    return full === lower || s(r.last_or_organization_name).toLowerCase() === lower;
  });

  const payMatches = openPaySlice.rows.filter((r) => {
    if (digits.length === 10 && s(r.npi) === digits) return true;
    return s(r.name).toLowerCase() === lower;
  });

  if (!medMatches.length && !payMatches.length) return null;

  const firstMed = medMatches[0];
  const firstPay = payMatches[0];
  const npi = s(firstMed?.npi || firstPay?.npi || digits);
  const displayName = normalizeDisplayName(
    firstMed
      ? `${s(firstMed.first_name)} ${s(firstMed.last_or_organization_name)}`.trim()
      : s(firstPay?.name) || `Provider NPI ${npi}`
  );

  const totalMedicarePaid = medMatches.reduce((acc, r) => acc + n(r.medicare_payment_usd), 0);
  const totalOpenPay = payMatches.reduce(
    (acc, r) => acc + Math.max(n(r.category_amount_usd), n(r.general_amount_usd) + n(r.research_amount_usd)),
    0
  );

  const tables: DataTableSection[] = [];
  if (medMatches.length > 0) {
    tables.push({
      id: 'provider-medicare',
      title: 'Medicare Fee-for-Service Utilization & Payments',
      subtitle: 'Annual CMS Medicare billing totals, beneficiaries served, and reimbursements.',
      sourceTable: 'cms_medicare_provider',
      columns: [
        { key: 'year', label: 'Year', mono: true },
        { key: 'specialty', label: 'Specialty' },
        { key: 'beneficiaries', label: 'Beneficiaries', align: 'right', mono: true },
        { key: 'services', label: 'Services', align: 'right', mono: true },
        { key: 'paid', label: 'Medicare Paid', align: 'right', mono: true },
      ],
      rows: medMatches.map((r, idx) => ({
        id: `med-${idx}`,
        cells: {
          year: s(r.benefit_year) || '—',
          specialty: s(r.specialty) || '—',
          beneficiaries: n(r.beneficiaries).toLocaleString('en-US'),
          services: n(r.services).toLocaleString('en-US'),
          paid: formatUsdCompact(n(r.medicare_payment_usd)),
        },
      })),
    });
  }

  if (payMatches.length > 0) {
    tables.push({
      id: 'provider-open-payments',
      title: 'CMS Open Payments Industry Transfers',
      subtitle: 'General and research payments reported by pharmaceutical and medical device manufacturers.',
      sourceTable: 'cms_open_payments_summaries',
      columns: [
        { key: 'year', label: 'Program Year', mono: true },
        { key: 'category', label: 'Payment Category' },
        { key: 'general', label: 'General', align: 'right', mono: true },
        { key: 'research', label: 'Research', align: 'right', mono: true },
        { key: 'total', label: 'Category Total', align: 'right', mono: true },
      ],
      rows: payMatches.slice(0, 60).map((r, idx) => ({
        id: `op-${idx}`,
        cells: {
          year: s(r.program_year) || '—',
          category: s(r.payment_category) || s(r.recipient_type) || 'Industry Payment',
          general: formatUsdCompact(n(r.general_amount_usd)),
          research: formatUsdCompact(n(r.research_amount_usd)),
          total: formatUsdCompact(n(r.category_amount_usd)),
        },
      })),
    });
  }

  const nppesUrl = npi
    ? `https://npiregistry.cms.hhs.gov/provider-view/${encodeURIComponent(npi)}`
    : undefined;

  return {
    key: npi || displayName,
    archetype: 'healthcare-provider',
    archetypeLabel: spec.label,
    engineGroup: spec.engineGroup,
    title: displayName,
    subtitle: [
      s(firstMed?.specialty) || s(firstPay?.recipient_type) || 'Healthcare Provider',
      [s(firstMed?.city), s(firstMed?.state || firstPay?.state)].filter(Boolean).join(', '),
      npi ? `NPI ${npi}` : '',
    ]
      .filter(Boolean)
      .join(' · '),
    catalogSources: ['spicygov'],
    servingTable: 'cms_medicare_provider',
    rollupMode,
    supportsParentRollup: false,
    inConnectionGraph: false,
    notableTwoHopPaths: [],
    precomputedTrails: [],
    conflictCount: 0,
    plainSummary: `${displayName}${npi ? ` (NPI ${npi})` : ''} appears in CMS Medicare and/or Open Payments public disclosures across ${medMatches.length} Medicare utilization ${medMatches.length === 1 ? 'record' : 'records'} and ${payMatches.length} Open Payments summary ${payMatches.length === 1 ? 'record' : 'records'}.`,
    whyItMatters:
      'Pairs federal Medicare billing volume with manufacturer transfers reported under the Physician Payments Sunshine Act.',
    externalLinks: nppesUrl
      ? [{ label: 'NPPES NPI Registry', url: nppesUrl }]
      : [],
    identifiersHeading: 'Provider Record',
    identifiers: [
      ...(npi ? [{ label: 'NPI', value: npi, system: 'npi', href: nppesUrl }] : []),
      ...(s(firstMed?.specialty) ? [{ label: 'Specialty', value: s(firstMed?.specialty), system: 'plain' }] : []),
      ...(s(firstMed?.state || firstPay?.state)
        ? [{ label: 'State', value: s(firstMed?.state || firstPay?.state), system: 'plain' }]
        : []),
    ],
    stats: [
      {
        label: 'Medicare payments',
        value: formatUsdCompact(totalMedicarePaid),
        targetSectionId: medMatches.length > 0 ? 'provider-medicare' : undefined,
        plainNote: 'Summed Medicare reimbursements in indexed records.',
        stafferNote: 'cms_medicare_provider medicare_payment_usd.',
      },
      {
        label: 'Industry payments',
        value: formatUsdCompact(totalOpenPay),
        targetSectionId: payMatches.length > 0 ? 'provider-open-payments' : undefined,
        plainNote: 'CMS Open Payments transfers from drug/device makers.',
        stafferNote: 'cms_open_payments_summaries.',
      },
    ],
    relationships: [],
    tables,
    ddkTables: [
      { tableName: 'cms_medicare_provider', plainRole: 'CMS Medicare provider utilization and payments' },
      { tableName: 'cms_open_payments_summaries', plainRole: 'CMS Open Payments pharma and device transfers' },
    ],
  };
}

// ============================================================================
// 4. NONPROFIT / IRS 527 POLITICAL ORGANIZATION (EIN or org name)
// ============================================================================
export async function buildNonprofit527Dossier(
  spec: ArchetypeSpec,
  key: string,
  rollupMode: RollupMode
): Promise<LiveArchetypeDossier | null> {
  const { rows: orgs } = await readCachedSlice(
    'irs527_form8871',
    [
      'ein',
      'organization_name',
      'mailing_address_1',
      'mailing_address_city',
      'mailing_address_state',
      'established_date',
      'custodian_name',
    ],
    80000,
    true
  );
  if (!orgs.length) return null;

  const trimmed = key.trim();
  const digits = trimmed.replace(/\D/g, '');
  const lower = trimmed.toLowerCase();

  const matched =
    orgs.find((o) => digits.length >= 8 && s(o.ein).replace(/\D/g, '') === digits) ??
    orgs.find((o) => s(o.organization_name).toLowerCase() === lower) ??
    orgs.find((o) => lower.length >= 5 && s(o.organization_name).toLowerCase().includes(lower));

  if (!matched) return null;

  const ein = s(matched.ein);
  const einDigits = ein.replace(/\D/g, '');
  const orgName = normalizeDisplayName(s(matched.organization_name) || `IRS 527 EIN ${ein}`);

  const [reportsSlice, contribSlice, expSlice] = await Promise.all([
    readCachedSlice(
      'irs527_form8872',
      ['form_id_number', 'ein', 'organization_name', 'period_begin_date', 'period_end_date', 'total_sched_a', 'total_sched_b'],
      60000,
      false
    ),
    readCachedSlice(
      'irs527_contributions',
      ['org_name', 'ein', 'contributor_name', 'contributor_address_state', 'contributor_employer', 'contribution_amount', 'contribution_date'],
      18000,
      true
    ),
    readCachedSlice(
      'irs527_expenditures',
      ['org_name', 'ein', 'recipient_name', 'expenditure_amount', 'expenditure_date', 'expenditure_purpose'],
      18000,
      true
    ),
  ]);

  const reports = reportsSlice.rows
    .filter((r) => s(r.ein).replace(/\D/g, '') === einDigits)
    .sort((a, b) => parseSortableDate(s(b.period_end_date)) - parseSortableDate(s(a.period_end_date)));
  const contribs = contribSlice.rows
    .filter((c) => s(c.ein).replace(/\D/g, '') === einDigits)
    .sort((a, b) => n(b.contribution_amount) - n(a.contribution_amount));
  const exps = expSlice.rows
    .filter((e) => s(e.ein).replace(/\D/g, '') === einDigits)
    .sort((a, b) => n(b.expenditure_amount) - n(a.expenditure_amount));

  const reportTotalReceipts = reports.reduce((acc, r) => acc + n(r.total_sched_a), 0);
  const reportTotalSpend = reports.reduce((acc, r) => acc + n(r.total_sched_b), 0);
  const totalContrib = Math.max(reportTotalReceipts, contribs.reduce((acc, c) => acc + n(c.contribution_amount), 0));
  const totalExp = Math.max(reportTotalSpend, exps.reduce((acc, e) => acc + n(e.expenditure_amount), 0));

  const tables: DataTableSection[] = [];
  if (reports.length > 0) {
    tables.push({
      id: 'irs527-reports',
      title: 'Periodic Form 8872 Filings',
      subtitle: 'All reporting periods submitted to the IRS Political Organization Disclosure system, ordered newest first.',
      sourceTable: 'irs527_form8872',
      columns: [
        { key: 'formId', label: 'Form ID', mono: true },
        { key: 'begin', label: 'Period Start', mono: true },
        { key: 'end', label: 'Period End', mono: true },
        { key: 'schedA', label: 'Schedule A Receipts', align: 'right', mono: true },
        { key: 'schedB', label: 'Schedule B Spending', align: 'right', mono: true },
      ],
      rows: reports.slice(0, 60).map((r, idx) => ({
        id: `r527-${idx}`,
        cells: {
          formId: s(r.form_id_number) || '—',
          begin: formatCleanDateToken(s(r.period_begin_date)) || '—',
          end: formatCleanDateToken(s(r.period_end_date)) || '—',
          schedA: n(r.total_sched_a) > 0 ? formatUsdCompact(n(r.total_sched_a)) : '$0',
          schedB: n(r.total_sched_b) > 0 ? formatUsdCompact(n(r.total_sched_b)) : '$0',
        },
      })),
    });
  }
  if (contribs.length > 0) {
    tables.push({
      id: 'irs527-contributions',
      title: 'Top Indexed Contributions (Schedule A)',
      subtitle: 'Largest itemized donor receipts from the recent indexed IRS 527 filing slice.',
      sourceTable: 'irs527_contributions',
      columns: [
        { key: 'donor', label: 'Contributor' },
        { key: 'employer', label: 'Employer / State' },
        { key: 'date', label: 'Date', mono: true },
        { key: 'amount', label: 'Amount', align: 'right', mono: true },
      ],
      rows: contribs.slice(0, 50).map((c, idx) => ({
        id: `c527-${idx}`,
        cells: {
          donor: normalizeDisplayName(s(c.contributor_name)) || '—',
          employer: [normalizeDisplayName(s(c.contributor_employer)), s(c.contributor_address_state)]
            .filter(Boolean)
            .join(' · ') || '—',
          date: formatCleanDateToken(s(c.contribution_date)) || '—',
          amount: formatUsdCompact(n(c.contribution_amount)),
        },
      })),
    });
  }
  if (exps.length > 0) {
    tables.push({
      id: 'irs527-expenditures',
      title: 'Top Indexed Expenditures (Schedule B)',
      subtitle: 'Largest itemized disbursements from the recent indexed IRS 527 filing slice.',
      sourceTable: 'irs527_expenditures',
      columns: [
        { key: 'recipient', label: 'Recipient' },
        { key: 'purpose', label: 'Purpose' },
        { key: 'date', label: 'Date', mono: true },
        { key: 'amount', label: 'Amount', align: 'right', mono: true },
      ],
      rows: exps.slice(0, 50).map((e, idx) => ({
        id: `e527-${idx}`,
        cells: {
          recipient: normalizeDisplayName(s(e.recipient_name)) || '—',
          purpose: clip(s(e.expenditure_purpose) || '—', 120),
          date: formatCleanDateToken(s(e.expenditure_date)) || '—',
          amount: formatUsdCompact(n(e.expenditure_amount)),
        },
      })),
    });
  }

  return {
    key: ein,
    archetype: 'nonprofit-527',
    archetypeLabel: spec.label,
    engineGroup: spec.engineGroup,
    title: orgName,
    subtitle: [
      'IRS Section 527 Political Organization',
      [s(matched.mailing_address_city), s(matched.mailing_address_state)].filter(Boolean).join(', '),
      ein ? `EIN ${ein}` : '',
    ]
      .filter(Boolean)
      .join(' · '),
    catalogSources: ['spicygov'],
    servingTable: 'irs527_form8871',
    rollupMode,
    supportsParentRollup: false,
    inConnectionGraph: false,
    notableTwoHopPaths: [],
    precomputedTrails: [],
    conflictCount: 0,
    plainSummary: `${orgName} (EIN ${ein}) is registered under IRS Section 527${s(matched.established_date) ? ` (established ${formatCleanDateToken(s(matched.established_date))})` : ''}. Indexed IRS filings include ${reports.length} Form 8872 periodic reports totaling ${formatUsdCompact(totalContrib)} in Schedule A receipts and ${formatUsdCompact(totalExp)} in Schedule B spending.`,
    whyItMatters:
      'Section 527 organizations report fundraising and political spending directly to the IRS rather than the FEC.',
    externalLinks: [
      {
        label: 'IRS 527 Political Organization Search',
        url: 'https://forms.irs.gov/app/pod/basicSearch/search',
      },
    ],
    identifiersHeading: 'IRS 527 Registration',
    identifiers: [
      { label: 'IRS EIN', value: ein, system: 'plain' },
      ...(s(matched.custodian_name)
        ? [{ label: 'Custodian', value: normalizeDisplayName(s(matched.custodian_name)), system: 'plain' }]
        : []),
      ...(s(matched.established_date)
        ? [{ label: 'Established', value: formatCleanDateToken(s(matched.established_date)), system: 'plain' }]
        : []),
    ],
    stats: [
      {
        label: 'Form 8872 filings',
        value: reports.length.toLocaleString('en-US'),
        targetSectionId: reports.length > 0 ? 'irs527-reports' : undefined,
        plainNote: 'Periodic disclosure reports across the full Form 8872 table.',
        stafferNote: 'irs527_form8872 by EIN.',
      },
      {
        label: 'Reported receipts',
        value: formatUsdCompact(totalContrib),
        targetSectionId: contribs.length > 0 ? 'irs527-contributions' : reports.length > 0 ? 'irs527-reports' : undefined,
        plainNote: reportTotalReceipts > 0 ? 'Summed Schedule A receipts across Form 8872 reports.' : `${contribs.length} itemized contributions matched.`,
        stafferNote: 'irs527_form8872.total_sched_a / irs527_contributions.',
      },
      {
        label: 'Reported spending',
        value: formatUsdCompact(totalExp),
        targetSectionId: exps.length > 0 ? 'irs527-expenditures' : reports.length > 0 ? 'irs527-reports' : undefined,
        plainNote: reportTotalSpend > 0 ? 'Summed Schedule B spending across Form 8872 reports.' : `${exps.length} itemized expenditures matched.`,
        stafferNote: 'irs527_form8872.total_sched_b / irs527_expenditures.',
      },
    ],
    relationships: [],
    tables,
    ddkTables: [
      { tableName: 'irs527_form8871', plainRole: 'IRS Section 527 political organization notices of status' },
      { tableName: 'irs527_form8872', plainRole: 'Periodic Form 8872 receipts and spending totals' },
      { tableName: 'irs527_contributions', plainRole: 'Schedule A itemized contributions' },
      { tableName: 'irs527_expenditures', plainRole: 'Schedule B itemized expenditures' },
    ],
  };
}

// ============================================================================
// 5. HOSPITAL & RESEARCH INSTITUTION (CMS CCN)
// ============================================================================
export async function buildHospitalResearchDossier(
  spec: ArchetypeSpec,
  key: string,
  rollupMode: RollupMode
): Promise<LiveArchetypeDossier | null> {
  const [reportsSlice, measuresSlice] = await Promise.all([
    readCachedSlice(
      'hospital_cost_reports',
      ['report_id', 'ccn', 'form', 'cohort_year', 'report_status_raw', 'fiscal_begin', 'fiscal_end', 'period_days'],
      3000
    ),
    readCachedSlice(
      'hospital_cost_report_measures',
      ['report_id', 'ccn', 'fiscal_begin', 'fiscal_end', 'measure', 'unit', 'value_raw', 'value'],
      10000
    ),
  ]);

  const trimmed = key.trim().replace(/^ccn[:\s-]*/i, '');
  const matchedReports = reportsSlice.rows.filter(
    (r) => s(r.ccn).toLowerCase() === trimmed.toLowerCase() || s(r.report_id) === trimmed
  );
  if (!matchedReports.length) return null;

  const ccn = s(matchedReports[0].ccn);
  const matchedMeasures = measuresSlice.rows.filter((m) => s(m.ccn) === ccn);

  const tables: DataTableSection[] = [
    {
      id: 'hospital-measures',
      title: 'CMS Hospital Cost Report Measures',
      subtitle: 'Financial and operational measures reported to the Centers for Medicare & Medicaid Services.',
      scopeNote: 'Historical CMS HCRIS cohort (fiscal year 2010 baseline).',
      sourceTable: 'hospital_cost_report_measures',
      columns: [
        { key: 'measure', label: 'Measure' },
        { key: 'period', label: 'Fiscal Period', mono: true },
        { key: 'value', label: 'Reported Value', align: 'right', mono: true },
        { key: 'unit', label: 'Unit' },
      ],
      rows: matchedMeasures.map((m, idx) => ({
        id: `hm-${idx}`,
        cells: {
          measure: s(m.measure).replace(/_/g, ' '),
          period: `${formatCleanDateToken(s(m.fiscal_begin))} to ${formatCleanDateToken(s(m.fiscal_end))}`,
          value: s(m.unit).toLowerCase().includes('usd') || s(m.unit) === '$'
            ? formatUsdCompact(n(m.value))
            : n(m.value).toLocaleString('en-US'),
          unit: s(m.unit) || '—',
        },
      })),
    },
  ];

  return {
    key: ccn,
    archetype: 'hospital-research',
    archetypeLabel: spec.label,
    engineGroup: spec.engineGroup,
    title: `CMS Hospital Provider ${ccn}`,
    subtitle: `Medicare Certification Number (CCN) ${ccn} · Cohort ${s(matchedReports[0].cohort_year) || '2010'}`,
    catalogSources: ['spicygov'],
    servingTable: 'hospital_cost_reports',
    rollupMode,
    supportsParentRollup: false,
    inConnectionGraph: false,
    notableTwoHopPaths: [],
    precomputedTrails: [],
    conflictCount: 0,
    plainSummary: `CMS hospital cost report profile for Medicare Certification Number (CCN) ${ccn}, covering ${matchedReports.length} filed cost ${matchedReports.length === 1 ? 'report' : 'reports'} and ${matchedMeasures.length} reported financial and utilization measures.`,
    whyItMatters:
      'CMS Hospital Cost Reports disclose facility-level revenue, costs, beds, and charity care for Medicare-certified hospitals.',
    identifiersHeading: 'Hospital Record',
    identifiers: [
      { label: 'CMS CCN', value: ccn, system: 'plain' },
      { label: 'HCRIS Form', value: s(matchedReports[0].form) || '2552-10', system: 'plain' },
      { label: 'Cohort Year', value: s(matchedReports[0].cohort_year) || '2010', system: 'plain' },
    ],
    stats: [
      {
        label: 'Cost reports',
        value: String(matchedReports.length),
        scopeNote: `Cohort ${s(matchedReports[0].cohort_year) || '2010'}`,
        plainNote: 'HCRIS filings indexed for this Medicare hospital ID.',
        stafferNote: 'hospital_cost_reports by ccn.',
      },
      {
        label: 'Financial measures',
        value: String(matchedMeasures.length),
        targetSectionId: 'hospital-measures',
        plainNote: 'Structured financial and capacity figures reported.',
        stafferNote: 'hospital_cost_report_measures by ccn.',
      },
    ],
    relationships: [],
    tables,
    ddkTables: [
      { tableName: 'hospital_cost_reports', plainRole: 'CMS HCRIS hospital cost report headers', filterHint: `ccn = '${ccn}'` },
      { tableName: 'hospital_cost_report_measures', plainRole: 'Hospital cost report financial and operational measures', filterHint: `ccn = '${ccn}'` },
    ],
  };
}

// ============================================================================
// 6. FOREIGN PRINCIPAL & COUNTRY (FARA registration_number, principal name, or country)
// ============================================================================
export async function buildForeignPrincipalDossier(
  spec: ArchetypeSpec,
  key: string,
  rollupMode: RollupMode
): Promise<LiveArchetypeDossier | null> {
  const [principalsSlice, registrantsSlice, filingsSlice] = await Promise.all([
    readCachedSlice(
      'fara_foreign_principals',
      ['registration_number', 'principal_name', 'country', 'registration_date', 'termination_date', 'relationship_status'],
      18500
    ),
    readCachedSlice(
      'fara_registrants',
      ['registration_number', 'registrant_name', 'registration_date', 'termination_date', 'registration_status'],
      7500
    ),
    readCachedSlice(
      'fara_filings',
      ['registration_number', 'document_id', 'document_url', 'document_type', 'stamped_date', 'principal_name', 'principal_country'],
      25000,
      true
    ),
  ]);

  const trimmed = key.trim();
  const lower = trimmed.toLowerCase();
  const regNum = /^\d{1,6}$/.test(trimmed) ? trimmed : '';

  const matchedPrincipals = principalsSlice.rows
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
      return parseSortableDate(s(b.registration_date)) - parseSortableDate(s(a.registration_date));
    });

  if (!matchedPrincipals.length) return null;

  const regByNum = new Map<string, RawRow>();
  for (const r of registrantsSlice.rows) {
    regByNum.set(s(r.registration_number), r);
  }

  const isCountryMatch = matchedPrincipals.every(
    (p) => s(p.country).toLowerCase() === lower
  );
  const primary = matchedPrincipals[0];
  const displayTitle = isCountryMatch
    ? normalizeDisplayName(s(primary.country))
    : normalizeDisplayName(s(primary.principal_name));
  const matchedRegNums = new Set(matchedPrincipals.map((p) => s(p.registration_number)));

  const matchedFilings = filingsSlice.rows
    .filter((f) => matchedRegNums.has(s(f.registration_number)))
    .sort((a, b) => parseSortableDate(s(b.stamped_date)) - parseSortableDate(s(a.stamped_date)));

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

// ============================================================================
// 7. BILL & TEXT CHANGES (bill_id like hr815-118 or bill title)
// ============================================================================
export async function buildBillDiffDossier(
  spec: ArchetypeSpec,
  key: string,
  rollupMode: RollupMode
): Promise<LiveArchetypeDossier | null> {
  const [billsSlice, diffsSlice, subjectsSlice] = await Promise.all([
    readCachedSlice(
      'congress_bills',
      [
        'bill_id',
        'congress',
        'bill_type',
        'bill_number',
        'title',
        'origin_chamber',
        'latest_action_date',
        'latest_action_text',
        'introduced_date',
        'policy_area',
        'sponsor_bioguide_id',
        'sponsor_full_name',
        'cosponsor_count',
        'action_count',
        'committee_count',
      ],
      10000,
      false
    ),
    readCachedSlice(
      'section_diffs',
      [
        'bill_id',
        'from_version_code',
        'to_version_code',
        'from_version_date',
        'to_version_date',
        'added_count',
        'removed_count',
        'modified_count',
        'unchanged_count',
        'item_count',
      ],
      12000
    ),
    readCachedSlice('bill_subjects', ['bill_id', 'subjects'], 250000, false),
  ]);

  const trimmed = key.trim();
  const lower = trimmed.toLowerCase();
  const compact = lower.replace(/[^a-z0-9]/g, '');

  const matchedBill =
    billsSlice.rows.find((b) => s(b.bill_id).toLowerCase() === lower) ??
    billsSlice.rows.find((b) => {
      const idCompact = s(b.bill_id).toLowerCase().replace(/[^a-z0-9]/g, '');
      const altCompact = `${s(b.bill_type)}${s(b.bill_number)}${s(b.congress)}`.toLowerCase();
      const altCompact2 = `${s(b.congress)}${s(b.bill_type)}${s(b.bill_number)}`.toLowerCase();
      return idCompact === compact || altCompact === compact || altCompact2 === compact;
    }) ??
    billsSlice.rows.find((b) => lower.length >= 6 && s(b.title).toLowerCase().includes(lower));

  const matchedDiffs = diffsSlice.rows.filter((d) => {
    const did = s(d.bill_id).toLowerCase();
    if (matchedBill && did === s(matchedBill.bill_id).toLowerCase()) return true;
    return did === lower || did.replace(/[^a-z0-9]/g, '') === compact;
  });

  const matchedSubjectRow = subjectsSlice.rows.find((sr) => {
    const sid = s(sr.bill_id).toLowerCase();
    if (matchedBill && sid === s(matchedBill.bill_id).toLowerCase()) return true;
    return sid === lower || sid.replace(/[^a-z0-9]/g, '') === compact;
  });

  const billSubjects: string[] = Array.isArray(matchedSubjectRow?.subjects)
    ? Array.from(new Set((matchedSubjectRow!.subjects as unknown[]).map((x) => s(x)).filter(Boolean))).sort()
    : [];

  if (!matchedBill && !matchedDiffs.length && !matchedSubjectRow) return null;

  const billId = s(matchedBill?.bill_id || matchedDiffs[0]?.bill_id || matchedSubjectRow?.bill_id || trimmed);
  const modernMatch = billId.match(/^(\d+)-([a-z]+)-(\d+)$/i);
  const legacyMatch = billId.match(/^([a-z]+)(\d+)-(\d+)$/i);
  const billCongress = s(matchedBill?.congress) || modernMatch?.[1] || legacyMatch?.[3] || '';
  const billCongressNum = Number(billCongress);
  const billType = (s(matchedBill?.bill_type) || modernMatch?.[2] || legacyMatch?.[1] || '').toLowerCase();
  const billNum = s(matchedBill?.bill_number) || modernMatch?.[3] || legacyMatch?.[2] || '';
  const billCode =
    billType && billNum
      ? `${BILL_TYPE_LABELS[billType] ?? billType.toUpperCase()} ${billNum}${Number.isInteger(billCongressNum) && billCongressNum > 0 ? ` (${formatCongressFilter(billCongressNum)})` : ''}`
      : billId;

  const [summariesSlice, actionsSlice, committeesSlice, diffItemsSlice] = await Promise.all([
    readCachedSlice('bill_publisher_summaries', ['bill_id', 'action_date', 'action_desc', 'summary_html'], 6000, true),
    readCachedSlice('bill_actions', ['bill_id', 'action_date', 'action_text', 'action_type', 'chamber'], 8000, true),
    readCachedSlice('bill_committees', ['bill_id', 'system_code', 'name', 'chamber'], 8000, true),
    readCachedSlice(
      'section_diff_items',
      ['bill_id', 'from_version_code', 'to_version_code', 'seq', 'op', 'section_number', 'heading', 'financial_amounts_changed'],
      10000,
      true
    ),
  ]);

  const summaries = summariesSlice.rows.filter(
    (x) => s(x.bill_id).toLowerCase() === billId.toLowerCase()
  );
  const actions = actionsSlice.rows
    .filter((x) => s(x.bill_id).toLowerCase() === billId.toLowerCase())
    .sort((a, b) => s(b.action_date).localeCompare(s(a.action_date)));
  const committees = committeesSlice.rows.filter(
    (x) => s(x.bill_id).toLowerCase() === billId.toLowerCase()
  );
  const opPriority = (op: string): number => {
    const o = op.toLowerCase();
    if (o === 'modified') return 0;
    if (o === 'added') return 1;
    if (o === 'removed') return 2;
    return 3;
  };
  const diffItems = diffItemsSlice.rows
    .filter((x) => s(x.bill_id).toLowerCase() === billId.toLowerCase())
    .sort((a, b) => {
      const pDiff = opPriority(s(a.op)) - opPriority(s(b.op));
      if (pDiff !== 0) return pDiff;
      const aHasHeading = s(a.heading) ? 0 : 1;
      const bHasHeading = s(b.heading) ? 0 : 1;
      if (aHasHeading !== bHasHeading) return aHasHeading - bHasHeading;
      return n(a.seq) - n(b.seq);
    });

  const latestSummaryText = summaries.length
    ? clip(stripHtml(s(summaries[summaries.length - 1].summary_html)), 420)
    : '';

  const congressTypeMap: Record<string, string> = {
    hr: 'house-bill',
    s: 'senate-bill',
    hjres: 'house-joint-resolution',
    sjres: 'senate-joint-resolution',
    hconres: 'house-concurrent-resolution',
    sconres: 'senate-concurrent-resolution',
    hres: 'house-resolution',
    sres: 'senate-resolution',
  };
  const congressUrl =
    billCongress && billNum && congressTypeMap[billType]
      ? `https://www.congress.gov/bill/${billCongress}th-congress/${congressTypeMap[billType]}/${billNum}`
      : undefined;

  const tables: DataTableSection[] = [];

  if (matchedDiffs.length > 0) {
    tables.push({
      id: 'bill-version-diffs',
      title: 'Legislative Version Comparisons',
      subtitle: 'Section-level additions, revisions, and deletions between published versions of this bill.',
      sourceTable: 'section_diffs',
      columns: [
        { key: 'transition', label: 'Version Transition' },
        { key: 'dates', label: 'Dates', mono: true },
        { key: 'added', label: 'Added', align: 'right', mono: true },
        { key: 'modified', label: 'Modified', align: 'right', mono: true },
        { key: 'removed', label: 'Removed', align: 'right', mono: true },
      ],
      rows: matchedDiffs.map((d, idx) => ({
        id: `bdiff-${idx}`,
        cells: {
          transition: `${formatBillVersionCode(s(d.from_version_code))} → ${formatBillVersionCode(s(d.to_version_code))}`,
          dates: `${formatCleanDateToken(s(d.from_version_date)) || '—'} → ${formatCleanDateToken(s(d.to_version_date)) || '—'}`,
          added: `+${n(d.added_count).toLocaleString('en-US')}`,
          modified: n(d.modified_count).toLocaleString('en-US'),
          removed: `-${n(d.removed_count).toLocaleString('en-US')}`,
        },
      })),
    });
  }

  if (diffItems.length > 0) {
    tables.push({
      id: 'bill-section-changes',
      title: 'Changed Bill Sections',
      subtitle: 'Individual sections added, modified, or removed between versions, flagging dollar-amount changes.',
      sourceTable: 'section_diff_items',
      columns: [
        { key: 'sec', label: 'Section', mono: true },
        { key: 'op', label: 'Change' },
        { key: 'heading', label: 'Section Heading' },
        { key: 'dollars', label: 'Dollar Change' },
      ],
      rows: diffItems.slice(0, 80).map((it, idx) => {
        const rawSec = s(it.section_number);
        const seqNum = n(it.seq);
        const secLabel = rawSec || (seqNum === 0 ? 'Intro / General' : `Sec. ${seqNum}`);
        const rawOp = s(it.op).toLowerCase();
        const opLabel = rawOp ? rawOp.charAt(0).toUpperCase() + rawOp.slice(1) : 'Modified';
        return {
          id: `sdi-${idx}`,
          cells: {
            sec: secLabel,
            op: opLabel,
            heading: clip(s(it.heading) || '—', 140),
            dollars: it.financial_amounts_changed ? 'Funding / dollar amount changed' : '—',
          },
        };
      }),
    });
  }

  if (actions.length > 0) {
    tables.push({
      id: 'bill-actions',
      title: 'Congressional Actions Timeline',
      subtitle: 'Official legislative milestones recorded for this bill.',
      sourceTable: 'bill_actions',
      columns: [
        { key: 'date', label: 'Date', mono: true },
        { key: 'chamber', label: 'Chamber' },
        { key: 'action', label: 'Action' },
      ],
      rows: actions.slice(0, 60).map((a, idx) => ({
        id: `ba-${idx}`,
        cells: {
          date: formatCleanDateToken(s(a.action_date)) || '—',
          chamber: s(a.chamber) || '—',
          action: clip(s(a.action_text), 180),
        },
      })),
    });
  }

  if (billSubjects.length > 0) {
    tables.push({
      id: 'bill-subjects',
      title: 'Congressional Research Service (CRS) Subjects',
      subtitle: 'Official legislative policy subjects assigned to this bill. Select any subject to explore all legislation and federal glossary definitions for that topic.',
      sourceTable: 'bill_subjects',
      columns: [
        { key: 'subject', label: 'Legislative Subject' },
        { key: 'browse', label: 'Same Congress' },
      ],
      rows: billSubjects.map((subj, idx) => ({
        id: `bsubj-${idx}`,
        cells: {
          subject: subj,
          browse:
            Number.isInteger(billCongressNum) && billCongressNum > 0
              ? `Browse ${formatCongressFilter(billCongressNum)} bills →`
              : 'Browse bills →',
        },
        cellDestinations: {
          subject: {
            kind: 'archetype',
            archetype: 'atlas-concept',
            key: subj,
            label: `Open policy topic for ${subj}`,
          },
          browse: {
            kind: 'dashboard',
            insightId: 'insight-bill-diffs',
            label: `Explore ${subj} bills`,
            explorer: {
              tab: 'bills',
              filter:
                Number.isInteger(billCongressNum) && billCongressNum > 0
                  ? formatCongressFilter(billCongressNum)
                  : 'all',
              query: subj,
            },
          },
        },
      })),
    });
  }

  const totalChangedSections = matchedDiffs.reduce(
    (acc, d) => acc + n(d.added_count) + n(d.modified_count) + n(d.removed_count),
    0
  );

  const sponsorName = normalizeDisplayName(s(matchedBill?.sponsor_full_name));
  const sponsorBio = s(matchedBill?.sponsor_bioguide_id);
  const sessionLabel =
    Number.isInteger(billCongressNum) && billCongressNum > 0
      ? formatCongressSession(billCongressNum)
      : '';

  return {
    key: billId,
    archetype: 'bill-diff',
    archetypeLabel: spec.label,
    engineGroup: spec.engineGroup,
    title: s(matchedBill?.title) ? `${billCode}: ${clip(s(matchedBill?.title), 140)}` : billCode,
    subtitle: [
      s(matchedBill?.policy_area) || billSubjects[0] || 'Federal Legislation',
      sessionLabel,
      sponsorName ? `Sponsor: ${sponsorName}` : '',
      s(matchedBill?.introduced_date)
        ? `Introduced ${formatCleanDateToken(s(matchedBill?.introduced_date))}`
        : '',
    ]
      .filter(Boolean)
      .join(' · '),
    catalogSources: ['spicygov'],
    servingTable: matchedBill ? 'congress_bills' : 'bill_subjects',
    rollupMode,
    supportsParentRollup: false,
    inConnectionGraph: false,
    notableTwoHopPaths: [],
    precomputedTrails: [],
    conflictCount: 0,
    plainSummary:
      latestSummaryText ||
      (s(matchedBill?.latest_action_text)
        ? `${billCode} — Latest action (${formatCleanDateToken(s(matchedBill?.latest_action_date))}): ${s(matchedBill?.latest_action_text)}.`
        : `${billCode}${sessionLabel ? ` from the ${sessionLabel}` : ''}${billSubjects.length > 0 ? `, tagged under ${billSubjects.slice(0, 4).join(', ')}${billSubjects.length > 4 ? ` and ${billSubjects.length - 4} more subjects` : ''}` : ''}.`),
    whyItMatters:
      committees.length > 0
        ? `Referred to: ${committees.slice(0, 4).map((c) => s(c.name)).filter(Boolean).join('; ')}.`
        : '',
    externalLinks: congressUrl
      ? [{ label: 'Read on Congress.gov', url: congressUrl }]
      : [],
    identifiersHeading: 'Bill Record',
    identifiers: [
      { label: 'Bill ID', value: billId, system: 'congress_gov', href: congressUrl },
      ...(sessionLabel ? [{ label: 'Congress', value: sessionLabel, system: 'plain' }] : []),
      ...(sponsorName
        ? [{ label: 'Sponsor', value: sponsorName, system: 'plain' }]
        : []),
      ...(sponsorBio
        ? [{ label: 'Sponsor Bioguide', value: sponsorBio, system: 'plain' }]
        : []),
      ...(s(matchedBill?.policy_area)
        ? [{ label: 'Policy Area', value: s(matchedBill?.policy_area), system: 'plain' }]
        : []),
    ],
    stats: [
      {
        label: 'Version comparisons',
        value: matchedDiffs.length.toLocaleString('en-US'),
        targetSectionId: matchedDiffs.length > 0 ? 'bill-version-diffs' : undefined,
        plainNote: 'Published text transitions compared section-by-section.',
        stafferNote: 'section_diffs by bill_id.',
      },
      {
        label: 'Changed sections',
        value: totalChangedSections.toLocaleString('en-US'),
        targetSectionId: diffItems.length > 0 ? 'bill-section-changes' : undefined,
        plainNote: 'Added, modified, and removed sections across versions.',
        stafferNote: 'Sum of added/modified/removed counts.',
      },
      ...(billSubjects.length > 0
        ? [
            {
              label: 'Policy subjects',
              value: billSubjects.length.toLocaleString('en-US'),
              targetSectionId: 'bill-subjects',
              plainNote: 'CRS legislative subject tags mapped to this bill.',
              stafferNote: 'bill_subjects by bill_id.',
            },
          ]
        : [
            {
              label: 'Cosponsors',
              value: n(matchedBill?.cosponsor_count).toLocaleString('en-US'),
              plainNote: 'Lawmakers signed on as cosponsors.',
              stafferNote: 'congress_bills.cosponsor_count.',
            },
          ]),
      {
        label: 'Recorded actions',
        value: Math.max(actions.length, n(matchedBill?.action_count)).toLocaleString('en-US'),
        targetSectionId: actions.length > 0 ? 'bill-actions' : undefined,
        plainNote: 'Legislative actions recorded in Congress.',
        stafferNote: 'congress_bills.action_count / bill_actions.',
      },
    ],
    relationships: [],
    tables,
    ddkTables: [
      { tableName: 'congress_bills', plainRole: 'Congressional bills, sponsors, and status', filterHint: `bill_id = '${billId}'` },
      ...(billSubjects.length > 0
        ? [{ tableName: 'bill_subjects', plainRole: 'CRS legislative subject tags for this bill', filterHint: `bill_id = '${billId}'` }]
        : []),
      { tableName: 'section_diffs', plainRole: 'Version-to-version bill section diff counts', filterHint: `bill_id = '${billId}'` },
      { tableName: 'section_diff_items', plainRole: 'Section-level bill text changes and dollar-amount flags', filterHint: `bill_id = '${billId}'` },
    ],
  };
}

// ============================================================================
// 8. COURT CASE & SCOTUS PRECEDENT (scdb_cases by case_id, docket, or case_name)
// ============================================================================
export async function buildCourtCaseDossier(
  spec: ArchetypeSpec,
  key: string,
  rollupMode: RollupMode
): Promise<LiveArchetypeDossier | null> {
  const { rows: cases } = await readCachedSlice(
    'scdb_cases',
    [
      'case_id',
      'docket_id',
      'term',
      'chief',
      'docket',
      'case_name',
      'date_decision',
      'date_argument',
      'us_cite',
      'sct_cite',
      'petitioner',
      'respondent',
      'issue_area',
      'decision_direction',
      'precedent_alteration',
      'maj_opin_writer',
      'maj_votes',
      'min_votes',
    ],
    30000
  );
  if (!cases.length) return null;

  const trimmed = key.trim();
  const lower = trimmed.toLowerCase();

  const matched =
    cases.find((c) => s(c.case_id).toLowerCase() === lower || s(c.docket_id).toLowerCase() === lower) ??
    cases.find((c) => s(c.docket).toLowerCase() === lower) ??
    cases.find((c) => s(c.case_name).toLowerCase() === lower) ??
    cases.find((c) => lower.length >= 5 && s(c.case_name).toLowerCase().includes(lower));

  if (!matched) return null;

  const caseName = normalizeCaseName(s(matched.case_name) || s(matched.case_id));
  const term = s(matched.term);
  const voteSplit = `${s(matched.maj_votes) || '?'}–${s(matched.min_votes) || '?'}`;
  const altered =
    s(matched.precedent_alteration) === '1' ||
    s(matched.precedent_alteration).toLowerCase() === 'true';

  const sameTermCases = cases
    .filter((c) => s(c.term) === term && s(c.case_id) !== s(matched.case_id))
    .slice(0, 20);

  const tables: DataTableSection[] = [
    {
      id: 'case-details',
      title: 'Supreme Court Decision Profile',
      subtitle: 'Structured Supreme Court Database (SCDB) metadata for this decision.',
      sourceTable: 'scdb_cases',
      columns: [
        { key: 'field', label: 'Field' },
        { key: 'value', label: 'Recorded Value' },
      ],
      rows: [
        { id: 'f-name', cells: { field: 'Case Name', value: caseName } },
        { id: 'f-docket', cells: { field: 'Docket Number', value: s(matched.docket) || '—' } },
        { id: 'f-cite', cells: { field: 'U.S. Reports Citation', value: s(matched.us_cite) || s(matched.sct_cite) || '—' } },
        { id: 'f-term', cells: { field: 'Supreme Court Term', value: term ? `OT ${term}` : '—' } },
        { id: 'f-chief', cells: { field: 'Chief Justice Court', value: s(matched.chief) || '—' } },
        { id: 'f-arg', cells: { field: 'Oral Argument Date', value: formatCleanDateToken(s(matched.date_argument)) || '—' } },
        { id: 'f-dec', cells: { field: 'Decision Date', value: formatCleanDateToken(s(matched.date_decision)) || '—' } },
        { id: 'f-vote', cells: { field: 'Vote Split', value: voteSplit } },
        { id: 'f-prec', cells: { field: 'Precedent Alteration', value: altered ? 'Yes — altered prior precedent' : 'No' } },
      ],
    },
  ];

  if (sameTermCases.length > 0) {
    tables.push({
      id: 'same-term-cases',
      title: `Other Decisions from the ${term} Supreme Court Term`,
      subtitle: 'Companion rulings decided during the same October Term.',
      sourceTable: 'scdb_cases',
      columns: [
        { key: 'case', label: 'Case' },
        { key: 'docket', label: 'Docket', mono: true },
        { key: 'date', label: 'Decided', mono: true },
        { key: 'vote', label: 'Vote', align: 'right', mono: true },
      ],
      rows: sameTermCases.map((c, idx) => ({
        id: `ot-${idx}`,
        cells: {
          case: normalizeCaseName(s(c.case_name)),
          docket: s(c.docket) || '—',
          date: formatCleanDateToken(s(c.date_decision)) || '—',
          vote: `${s(c.maj_votes) || '?'}–${s(c.min_votes) || '?'}`,
        },
        cellDestinations: {
          case: { kind: 'archetype', archetype: 'court-case', key: s(c.case_id) },
        },
      })),
    });
  }

  const clSearchUrl = `https://www.courtlistener.com/?q=${encodeURIComponent(s(matched.us_cite) || caseName)}`;

  return {
    key: s(matched.case_id),
    archetype: 'court-case',
    archetypeLabel: spec.label,
    engineGroup: spec.engineGroup,
    title: caseName,
    subtitle: [
      term ? `Supreme Court Term ${term}` : 'U.S. Supreme Court',
      s(matched.us_cite) || s(matched.sct_cite),
      `Vote ${voteSplit}`,
    ]
      .filter(Boolean)
      .join(' · '),
    catalogSources: ['spicygov'],
    servingTable: 'scdb_cases',
    rollupMode,
    supportsParentRollup: false,
    inConnectionGraph: false,
    notableTwoHopPaths: [],
    precomputedTrails: [],
    conflictCount: 0,
    plainSummary: `${caseName} was decided by the U.S. Supreme Court${s(matched.date_decision) ? ` on ${formatCleanDateToken(s(matched.date_decision))}` : ''} by a ${voteSplit} vote during the ${s(matched.chief) || ''} Court${altered ? ', formally altering prior Supreme Court precedent' : ''}.`,
    whyItMatters:
      'Supreme Court rulings set binding nationwide precedent governing federal statutes, agencies, and constitutional law.',
    externalLinks: [
      { label: 'Read Opinion on CourtListener', url: clSearchUrl },
    ],
    identifiersHeading: 'Case Citation',
    identifiers: [
      { label: 'SCDB Case ID', value: s(matched.case_id), system: 'plain' },
      ...(s(matched.docket) ? [{ label: 'Docket', value: s(matched.docket), system: 'plain' }] : []),
      ...(s(matched.us_cite) ? [{ label: 'U.S. Cite', value: s(matched.us_cite), system: 'plain' }] : []),
      ...(term ? [{ label: 'Term', value: `OT ${term}`, system: 'plain' }] : []),
    ],
    stats: [
      {
        label: 'Vote split',
        value: voteSplit,
        plainNote: 'Majority vs. dissenting justices.',
        stafferNote: 'scdb_cases maj_votes / min_votes.',
      },
      {
        label: 'Precedent status',
        value: altered ? 'Altered' : 'Maintained',
        plainNote: altered ? 'Formally overruled or altered prior precedent.' : 'Did not formally alter prior precedent.',
        stafferNote: 'scdb_cases.precedent_alteration.',
      },
    ],
    relationships: [],
    tables,
    ddkTables: [
      { tableName: 'scdb_cases', plainRole: 'Supreme Court Database case outcomes, votes, and citations', filterHint: `case_id = '${s(matched.case_id)}'` },
    ],
  };
}

// ============================================================================
// 9. CONGRESSIONAL HEARING & TRANSCRIPT (package_id or title)
// ============================================================================
export async function buildHearingVideoDossier(
  spec: ArchetypeSpec,
  key: string,
  rollupMode: RollupMode
): Promise<LiveArchetypeDossier | null> {
  const { rows: hearings } = await readCachedSlice(
    'hearing_transcripts',
    ['package_id', 'congress', 'chamber', 'title', 'date_issued', 'held_date', 'jacket_number', 'body_text', 'detail_source_url'],
    3600
  );
  if (!hearings.length) return null;

  const trimmed = key.trim();
  const lower = trimmed.toLowerCase();

  const matched =
    hearings.find((h) => s(h.package_id).toLowerCase() === lower) ??
    hearings.find((h) => s(h.title).toLowerCase() === lower) ??
    hearings.find((h) => lower.length >= 6 && s(h.title).toLowerCase().includes(lower));

  if (!matched) return null;

  const pkgId = s(matched.package_id);
  const title = s(matched.title) || pkgId;
  const body = s(matched.body_text);
  const excerpt = body ? clip(body, 2200) : '';
  const govInfoUrl =
    s(matched.detail_source_url) ||
    (pkgId ? `https://www.govinfo.gov/app/details/${encodeURIComponent(pkgId)}` : undefined);

  const tables: DataTableSection[] = [
    {
      id: 'hearing-transcript-excerpt',
      title: 'Published Hearing Transcript Excerpt',
      subtitle: 'Opening excerpt from the official Government Publishing Office (GovInfo) hearing transcript.',
      sourceTable: 'hearing_transcripts',
      columns: [
        { key: 'section', label: 'Section' },
        { key: 'text', label: 'Transcript Content' },
      ],
      rows: [
        {
          id: 'excerpt-1',
          cells: {
            section: 'Opening Text',
            text: excerpt || 'Full transcript available via GovInfo link above.',
          },
        },
      ],
    },
  ];

  return {
    key: pkgId,
    archetype: 'hearing-video',
    archetypeLabel: spec.label,
    engineGroup: spec.engineGroup,
    title: normalizeHearingTitle(title),
    subtitle: [
      s(matched.chamber) ? `${s(matched.chamber)} Hearing` : 'Congressional Hearing',
      s(matched.congress) ? `${s(matched.congress)}th Congress` : '',
      formatCleanDateToken(s(matched.held_date || matched.date_issued)),
    ]
      .filter(Boolean)
      .join(' · '),
    catalogSources: ['spicygov'],
    servingTable: 'hearing_transcripts',
    rollupMode,
    supportsParentRollup: false,
    inConnectionGraph: false,
    notableTwoHopPaths: [],
    precomputedTrails: [],
    conflictCount: 0,
    plainSummary: `Official congressional hearing transcript (${pkgId}) held in the ${s(matched.chamber) || 'U.S. Congress'}${s(matched.held_date) ? ` on ${formatCleanDateToken(s(matched.held_date))}` : ''}.`,
    whyItMatters:
      'Preserves verbatim witness testimony, member questioning, and committee oversight records.',
    externalLinks: govInfoUrl
      ? [{ label: 'Read Full Transcript on GovInfo', url: govInfoUrl }]
      : [],
    identifiersHeading: 'Hearing Record',
    identifiers: [
      { label: 'GovInfo Package', value: pkgId, system: 'plain', href: govInfoUrl },
      ...(s(matched.congress) ? [{ label: 'Congress', value: `${s(matched.congress)}th`, system: 'plain' }] : []),
      ...(s(matched.jacket_number) ? [{ label: 'Jacket No.', value: s(matched.jacket_number), system: 'plain' }] : []),
    ],
    stats: [
      {
        label: 'Held date',
        value: formatCleanDateToken(s(matched.held_date || matched.date_issued)) || '—',
        plainNote: 'Date the congressional hearing convened.',
        stafferNote: 'hearing_transcripts.held_date.',
      },
      {
        label: 'Transcript length',
        value: body ? `${Math.round(body.split(/\s+/).length).toLocaleString('en-US')} words` : 'Indexed',
        targetSectionId: 'hearing-transcript-excerpt',
        plainNote: 'Approximate word count in indexed transcript.',
        stafferNote: 'hearing_transcripts.body_text.',
      },
    ],
    relationships: [],
    tables,
    ddkTables: [
      { tableName: 'hearing_transcripts', plainRole: 'Official congressional hearing transcripts from GovInfo', filterHint: `package_id = '${pkgId}'` },
    ],
  };
}

// ============================================================================
// 10. PLACE / CONGRESSIONAL DISTRICT (e.g. CA-12, DC, District of Columbia, or state code)
// ============================================================================
export async function buildPlaceDistrictDossier(
  spec: ArchetypeSpec,
  key: string,
  rollupMode: RollupMode
): Promise<LiveArchetypeDossier | null> {
  const [acsSlice, fecSlice, leasesSlice] = await Promise.all([
    readCachedSlice(
      'census_acs_congressional_district_observations',
      ['vintage', 'state_code', 'congressional_district', 'district_geoid', 'name', 'measure', 'unit', 'estimate', 'margin_of_error'],
      1000
    ),
    readCachedSlice(
      'fec_election_results',
      ['office', 'state', 'district', 'stage', 'candidate_name', 'party', 'votes', 'percentage_raw', 'general_winner_raw', 'source_cycle'],
      25000,
      true
    ),
    readCachedSlice(
      'gsa_iolp_leases',
      ['location_code', 'asset_name', 'street_address', 'city', 'state', 'rentable_square_feet_raw', 'congressional_district', 'asset_type'],
      4000
    ),
  ]);

  const trimmed = key.trim();
  const lower = trimmed.toLowerCase();
  const parsed = parseDistrictCode(trimmed);
  const stateCodeParam = parsed?.stateAbbr || '';
  const stateNameLower = parsed?.stateName.toLowerCase() || '';
  const distParam = parsed?.districtPadded ? parsed.districtPadded.replace(/^0+/, '') || '0' : '';

  const acsMatches = acsSlice.rows.filter((a) => {
    const nm = s(a.name).toLowerCase();
    const geoid = s(a.district_geoid).toLowerCase();
    const rowDist = s(a.congressional_district).replace(/^0+/, '') || '0';
    if (geoid && geoid === lower) return true;
    if (nm === lower) return true;
    if (stateNameLower) {
      const stateHit = nm.endsWith(`, ${stateNameLower}`) || nm === stateNameLower;
      if (!stateHit) return false;
      if (distParam) {
        return rowDist === distParam || (distParam === '0' && /at large|district \(at large\)/i.test(nm));
      }
      return true;
    }
    return lower.length >= 6 && nm.includes(lower);
  });

  const fecMatches = fecSlice.rows
    .filter((f) => {
      const cand = s(f.candidate_name);
      if (!cand || /^total|scattering|write-?in|none of these|over ?votes|under ?votes/i.test(cand)) {
        return false;
      }
      if (stateCodeParam && s(f.state).toUpperCase() === stateCodeParam) {
        if (!distParam) return true;
        const rowDist = s(f.district).replace(/^0+/, '') || '0';
        return rowDist === distParam;
      }
      return false;
    })
    .sort((a, b) => n(b.source_cycle) - n(a.source_cycle) || n(b.votes) - n(a.votes));

  const leaseState = stateCodeParam;
  const leaseMatches = leaseState
    ? leasesSlice.rows
        .filter((l) => {
          if (s(l.state).toUpperCase() !== leaseState) return false;
          if (distParam && s(l.congressional_district)) {
            return (s(l.congressional_district).replace(/^0+/, '') || '0') === distParam;
          }
          return true;
        })
        .sort((a, b) => n(b.rentable_square_feet_raw) - n(a.rentable_square_feet_raw))
    : [];

  if (!acsMatches.length && !fecMatches.length && !leaseMatches.length) return null;

  const stateFull = (stateCodeParam && US_STATE_BY_ABBR[stateCodeParam]?.name) || parsed?.stateName || '';
  const title =
    s(acsMatches[0]?.name) ||
    (stateFull && distParam
      ? `${stateFull} Congressional District ${distParam}`
      : stateFull || trimmed.toUpperCase());

  const tables: DataTableSection[] = [];
  if (acsMatches.length > 0) {
    tables.push({
      id: 'district-demographics',
      title: 'Census American Community Survey (ACS) Indicators',
      subtitle: 'Official Census Bureau demographic and economic estimates for this congressional district.',
      sourceTable: 'census_acs_congressional_district_observations',
      columns: [
        { key: 'measure', label: 'Census Indicator' },
        { key: 'vintage', label: 'ACS Vintage', mono: true },
        { key: 'estimate', label: 'Estimate', align: 'right', mono: true },
        { key: 'moe', label: 'Margin of Error', align: 'right', mono: true },
      ],
      rows: acsMatches.slice(0, 40).map((a, idx) => ({
        id: `acs-${idx}`,
        cells: {
          measure: s(a.measure).replace(/_/g, ' '),
          vintage: s(a.vintage) || '—',
          estimate: s(a.unit).toLowerCase().includes('usd')
            ? formatUsdCompact(n(a.estimate))
            : n(a.estimate).toLocaleString('en-US'),
          moe: n(a.margin_of_error) ? `±${n(a.margin_of_error).toLocaleString('en-US')}` : '—',
        },
      })),
    });
  }

  if (fecMatches.length > 0) {
    const formatFecOffice = (officeRaw: string, distRaw: string): string => {
      const o = officeRaw.trim().toLowerCase();
      if (o === 'h' || o === 'house') {
        const dClean = distRaw.replace(/^0+/, '');
        return dClean && /^\d+$/.test(dClean) ? `U.S. House (Dist. ${dClean})` : 'U.S. House (At-Large)';
      }
      if (o === 's' || o === 'senate') return 'U.S. Senate';
      if (o === 'p' || o === 'president') return 'President';
      return normalizeDisplayName(officeRaw) || 'Federal Office';
    };
    tables.push({
      id: 'district-elections',
      title: 'Federal Election Results (FEC)',
      subtitle: 'Certified federal candidate vote totals and shares for this jurisdiction.',
      sourceTable: 'fec_election_results',
      columns: [
        { key: 'cycle', label: 'Cycle', mono: true },
        { key: 'office', label: 'Office' },
        { key: 'candidate', label: 'Candidate' },
        { key: 'party', label: 'Party' },
        { key: 'votes', label: 'Votes', align: 'right', mono: true },
        { key: 'pct', label: 'Share', align: 'right', mono: true },
      ],
      rows: fecMatches.slice(0, 40).map((f, idx) => ({
        id: `fec-el-${idx}`,
        cells: {
          cycle: s(f.source_cycle) || '—',
          office: formatFecOffice(s(f.office), s(f.district)),
          candidate: `${normalizeDisplayName(s(f.candidate_name))}${s(f.general_winner_raw) ? ' ★' : ''}`,
          party: s(f.party) || '—',
          votes: n(f.votes).toLocaleString('en-US'),
          pct: s(f.percentage_raw) || '—',
        },
      })),
    });
  }

  if (leaseMatches.length > 0) {
    tables.push({
      id: 'district-leases',
      title: 'GSA Federal Office Leases',
      subtitle: 'Largest federally leased facilities in this state or district.',
      sourceTable: 'gsa_iolp_leases',
      columns: [
        { key: 'location', label: 'Location Code', mono: true },
        { key: 'city', label: 'City & Facility' },
        { key: 'type', label: 'Asset Type' },
        { key: 'rsf', label: 'Sq. Ft.', align: 'right', mono: true },
      ],
      rows: leaseMatches.slice(0, 30).map((l, idx) => ({
        id: `gsa-${idx}`,
        cells: {
          location: s(l.location_code) || '—',
          city: [normalizeDisplayName(s(l.city)), normalizeDisplayName(s(l.asset_name || l.street_address))].filter(Boolean).join(' · ') || '—',
          type: normalizeDisplayName(s(l.asset_type)) || 'Office Lease',
          rsf: n(l.rentable_square_feet_raw) > 0 ? Math.round(n(l.rentable_square_feet_raw)).toLocaleString('en-US') : '—',
        },
      })),
    });
  }

  const totalSqft = leaseMatches.reduce((acc, l) => acc + n(l.rentable_square_feet_raw), 0);

  return {
    key: parsed ? (parsed.districtPadded ? `${parsed.stateAbbr}-${parsed.districtPadded}` : parsed.stateAbbr) : trimmed,
    archetype: 'place-district',
    archetypeLabel: spec.label,
    engineGroup: spec.engineGroup,
    title,
    subtitle: 'Congressional District & State Federal Footprint',
    catalogSources: ['spicygov'],
    servingTable: 'census_acs_congressional_district_observations',
    rollupMode,
    supportsParentRollup: false,
    inConnectionGraph: false,
    notableTwoHopPaths: [],
    precomputedTrails: [],
    conflictCount: 0,
    plainSummary: `Federal geographic profile for ${title}, combining ${acsMatches.length} Census ACS indicators, ${fecMatches.length} federal election candidate results, and ${leaseMatches.length} active GSA office leases${totalSqft > 0 ? ` totaling ${Math.round(totalSqft).toLocaleString('en-US')} sq ft` : ''}.`,
    whyItMatters:
      'Connects local Census demographics, federal election outcomes, and physical federal real estate footprint in one place.',
    identifiersHeading: 'Geographic Record',
    identifiers: [
      ...(s(acsMatches[0]?.district_geoid)
        ? [{ label: 'District GEOID', value: s(acsMatches[0]?.district_geoid), system: 'plain' }]
        : []),
      ...(leaseState ? [{ label: 'State', value: leaseState, system: 'plain' }] : []),
    ],
    stats: [
      {
        label: 'Census indicators',
        value: acsMatches.length.toLocaleString('en-US'),
        targetSectionId: acsMatches.length > 0 ? 'district-demographics' : undefined,
        plainNote: 'ACS demographic and economic metrics.',
        stafferNote: 'census_acs_congressional_district_observations.',
      },
      {
        label: 'Election records',
        value: fecMatches.length.toLocaleString('en-US'),
        targetSectionId: fecMatches.length > 0 ? 'district-elections' : undefined,
        plainNote: 'Federal candidate vote rows matched.',
        stafferNote: 'fec_election_results.',
      },
      {
        label: 'GSA federal leases',
        value: leaseMatches.length.toLocaleString('en-US'),
        unit: totalSqft > 0 ? `${Math.round(totalSqft).toLocaleString('en-US')} sq ft` : undefined,
        targetSectionId: leaseMatches.length > 0 ? 'district-leases' : undefined,
        plainNote: 'Federally leased office buildings in jurisdiction.',
        stafferNote: 'gsa_iolp_leases.',
      },
    ],
    relationships: [],
    tables,
    ddkTables: [
      { tableName: 'census_acs_congressional_district_observations', plainRole: 'Census ACS congressional district statistics' },
      { tableName: 'fec_election_results', plainRole: 'Official federal election returns' },
      { tableName: 'gsa_iolp_leases', plainRole: 'GSA federal office lease inventory' },
    ],
  };
}

// ============================================================================
// 11. REAL FEDERAL RULE DOSSIER (OIRA reviews + stakeholder meetings by RIN)
// ============================================================================
export async function buildFederalRuleDossier(
  spec: ArchetypeSpec,
  key: string,
  rollupMode: RollupMode
): Promise<LiveArchetypeDossier | null> {
  const [reviewsSlice, meetingsSlice] = await Promise.all([
    readCachedSlice(
      'oira_reviews',
      [
        'rin',
        'agency_name',
        'agency_code',
        'title',
        'stage',
        'received_date',
        'review_status',
        'review_days',
        'economically_significant',
      ],
      8000,
      false
    ),
    readCachedSlice(
      'oira_meetings',
      ['rin', 'meeting_date', 'requestor_name', 'requestor_organization', 'title'],
      2000
    ),
  ]);

  const trimmed = key.trim();
  const lower = trimmed.toLowerCase();

  const matchedReviews = reviewsSlice.rows
    .filter(
      (r) =>
        s(r.rin).toLowerCase() === lower ||
        (lower.length >= 6 && s(r.title).toLowerCase().includes(lower))
    )
    .sort((a, b) => s(b.received_date).localeCompare(s(a.received_date)));

  if (!matchedReviews.length) return null;

  const latest = matchedReviews[0];
  const rin = s(latest.rin) || trimmed.toUpperCase();
  const matchedMeetings = meetingsSlice.rows
    .filter((m) => s(m.rin).toLowerCase() === rin.toLowerCase())
    .sort((a, b) => s(b.meeting_date).localeCompare(s(a.meeting_date)));

  const title = s(latest.title) || `Federal Rulemaking RIN ${rin}`;
  const agencyName = s(latest.agency_name) || 'Federal Agency';
  const reginfoUrl = `https://www.reginfo.gov/public/do/eAgendaViewRule?pubId=202410&RIN=${encodeURIComponent(rin)}`;
  const frSearchUrl = `https://www.federalregister.gov/documents/search?conditions%5Bterm%5D=${encodeURIComponent(rin)}`;

  const tables: DataTableSection[] = [
    {
      id: 'rule-oira-reviews',
      title: 'OIRA Regulatory Review History',
      subtitle: 'White House Office of Information and Regulatory Affairs (EO 12866) reviews for this RIN.',
      sourceTable: 'oira_reviews',
      columns: [
        { key: 'stage', label: 'Rulemaking Stage' },
        { key: 'received', label: 'Received', mono: true },
        { key: 'days', label: 'Review Days', align: 'right', mono: true },
        { key: 'significant', label: 'Major Rule' },
        { key: 'status', label: 'Status' },
      ],
      rows: matchedReviews.map((r, idx) => ({
        id: `rev-${idx}`,
        cells: {
          stage: s(r.stage) || '—',
          received: formatCleanDateToken(s(r.received_date)) || '—',
          days: n(r.review_days) > 0 ? `${Math.round(n(r.review_days))}d` : '—',
          significant: s(r.economically_significant).toLowerCase() === 'yes' || r.economically_significant === true ? 'Economically significant' : 'Standard',
          status: s(r.review_status) || 'Reviewed',
        },
      })),
    },
  ];

  if (matchedMeetings.length > 0) {
    tables.push({
      id: 'rule-oira-meetings',
      title: 'Outside Stakeholder Meetings at OIRA',
      subtitle: 'External organizations and representatives who met with White House regulatory reviewers on this rule.',
      sourceTable: 'oira_meetings',
      columns: [
        { key: 'date', label: 'Meeting Date', mono: true },
        { key: 'org', label: 'Requesting Organization' },
        { key: 'requestor', label: 'Representative' },
      ],
      rows: matchedMeetings.map((m, idx) => ({
        id: `mtg-${idx}`,
        cells: {
          date: formatCleanDateToken(s(m.meeting_date)) || '—',
          org: normalizeDisplayName(s(m.requestor_organization)) || '—',
          requestor: normalizeDisplayName(s(m.requestor_name)) || '—',
        },
      })),
    });
  }

  return {
    key: rin,
    archetype: 'federal-rule',
    archetypeLabel: spec.label,
    engineGroup: spec.engineGroup,
    title,
    subtitle: `${agencyName} · RIN ${rin} · ${s(latest.stage) || 'Rulemaking'}`,
    catalogSources: ['spicygov'],
    servingTable: 'oira_reviews',
    rollupMode,
    supportsParentRollup: false,
    inConnectionGraph: false,
    notableTwoHopPaths: [],
    precomputedTrails: [],
    conflictCount: 0,
    plainSummary: `Federal rulemaking docket RIN ${rin} issued by ${agencyName}. Tracked across ${matchedReviews.length} White House OIRA ${matchedReviews.length === 1 ? 'review' : 'reviews'} and ${matchedMeetings.length} disclosed stakeholder ${matchedMeetings.length === 1 ? 'meeting' : 'meetings'}.`,
    whyItMatters:
      'Significant federal regulations undergo White House OIRA review under Executive Order 12866 before taking effect, and outside stakeholder meetings are logged publicly.',
    externalLinks: [
      { label: 'View on Reginfo.gov', url: reginfoUrl },
      { label: 'Search FederalRegister.gov', url: frSearchUrl },
    ],
    identifiersHeading: 'Rulemaking Docket',
    identifiers: [
      { label: 'Rule RIN', value: rin, system: 'federal_register', href: reginfoUrl },
      { label: 'Agency', value: agencyName, system: 'plain' },
      { label: 'Latest Stage', value: s(latest.stage) || '—', system: 'plain' },
    ],
    stats: [
      {
        label: 'OIRA reviews',
        value: matchedReviews.length.toLocaleString('en-US'),
        targetSectionId: 'rule-oira-reviews',
        plainNote: 'EO 12866 review cycles recorded for this RIN.',
        stafferNote: 'oira_reviews by rin.',
      },
      {
        label: 'Stakeholder meetings',
        value: matchedMeetings.length.toLocaleString('en-US'),
        targetSectionId: matchedMeetings.length > 0 ? 'rule-oira-meetings' : undefined,
        plainNote: 'Outside meetings logged with OIRA reviewers.',
        stafferNote: 'oira_meetings by rin.',
      },
    ],
    relationships: [],
    tables,
    ddkTables: [
      { tableName: 'oira_reviews', plainRole: 'White House OIRA regulatory review history', filterHint: `rin = '${rin}'` },
      { tableName: 'oira_meetings', plainRole: 'EO 12866 outside stakeholder meetings at OIRA', filterHint: `rin = '${rin}'` },
    ],
  };
}

// ============================================================================
// 12. LIVE ENRICHMENT FOR CORPORATE-FAMILY & PAC-COMMITTEE DOSSIERS
// ============================================================================
export async function enrichCorporateFamilyDossier(opts: {
  name: string;
  secCik?: string;
}): Promise<{ tables: DataTableSection[]; stats: KeyStat[]; ddkTables: DdkTableRef[] }> {
  const tables: DataTableSection[] = [];
  const stats: KeyStat[] = [];
  const ddkTables: DdkTableRef[] = [];

  const cleanName = opts.name.trim().toLowerCase();
  const cleanCik = (opts.secCik ?? '').replace(/^0+/, '').trim();

  const [secSlice, awardsSlice, meetingsSlice] = await Promise.all([
    readCachedSlice('sec_filings', ['cik', 'accession', 'form', 'filing_date', 'filing_url'], 2000),
    readCachedSlice(
      'usaspending_transactions',
      ['award_key', 'award_family', 'awarding_agency_code', 'recipient_name', 'recipient_uei', 'federal_action_obligation', 'action_date', 'fiscal_year'],
      5000
    ),
    readCachedSlice('oira_meetings', ['rin', 'meeting_date', 'requestor_name', 'requestor_organization', 'title'], 2000),
  ]);

  const secMatches = cleanCik
    ? secSlice.rows
        .filter((f) => s(f.cik).replace(/^0+/, '') === cleanCik)
        .sort((a, b) => s(b.filing_date).localeCompare(s(a.filing_date)))
    : [];

  if (secMatches.length > 0) {
    tables.push({
      id: 'corp-sec-filings',
      title: 'SEC EDGAR Corporate Filings',
      subtitle: 'Recent Securities and Exchange Commission disclosures matched to this company.',
      sourceTable: 'sec_filings',
      columns: [
        { key: 'form', label: 'Form', mono: true },
        { key: 'date', label: 'Filed', mono: true },
        { key: 'cik', label: 'SEC CIK', mono: true },
        { key: 'accession', label: 'Accession No.', mono: true },
      ],
      rows: secMatches.slice(0, 30).map((f, idx) => ({
        id: `sec-${idx}`,
        cells: {
          form: s(f.form) || '—',
          date: formatCleanDateToken(s(f.filing_date)) || '—',
          cik: s(f.cik) || '—',
          accession: s(f.accession) || '—',
        },
        cellHrefs: s(f.filing_url).startsWith('http')
          ? { accession: { url: s(f.filing_url), label: 'Open SEC filing', external: true } }
          : undefined,
      })),
    });
    stats.push({
      label: 'SEC filings',
      value: secMatches.length.toLocaleString('en-US'),
      targetSectionId: 'corp-sec-filings',
      plainNote: 'EDGAR disclosures matched in the indexed corporate slice.',
      stafferNote: 'sec_filings by CIK.',
    });
    ddkTables.push({ tableName: 'sec_filings', plainRole: 'SEC EDGAR corporate disclosure filings' });
  }

  const coreName = cleanName
    .replace(/,?\s+(?:&|and)\s+(?:co\.?|company)\b/g, '')
    .replace(/,?\s+\b(?:inc\.?|corp\.?|corporation|llc|llp|ltd\.?|limited|plc|co\.?|company|holdings?)\b\.?/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  const matchOrgText = (text: string): boolean => {
    const t = text.toLowerCase();
    if (!t) return false;
    if (cleanName.length >= 5 && t.includes(cleanName)) return true;
    return coreName.length >= 5 && t.includes(coreName);
  };

  const awardMatches = awardsSlice.rows
    .filter((a) => matchOrgText(s(a.recipient_name)))
    .sort((a, b) => n(b.federal_action_obligation) - n(a.federal_action_obligation));

  if (awardMatches.length > 0) {
    const totalAwards = awardMatches.reduce((acc, a) => acc + n(a.federal_action_obligation), 0);
    tables.push({
      id: 'corp-federal-awards',
      title: 'Federal Contracts & Awards (USAspending)',
      subtitle: 'Federal contract and assistance award transactions matched in USAspending.',
      sourceTable: 'usaspending_transactions',
      columns: [
        { key: 'agency', label: 'Agency Code', mono: true },
        { key: 'type', label: 'Award Type & Key' },
        { key: 'date', label: 'Action Date', mono: true },
        { key: 'amount', label: 'Obligated', align: 'right', mono: true },
      ],
      rows: awardMatches.slice(0, 30).map((a, idx) => ({
        id: `awd-${idx}`,
        cells: {
          agency: s(a.awarding_agency_code) || '—',
          type: [normalizeDisplayName(s(a.award_family)), s(a.award_key)].filter(Boolean).join(' · ') || '—',
          date: formatCleanDateToken(s(a.action_date)) || '—',
          amount: formatUsdCompact(n(a.federal_action_obligation)),
        },
      })),
    });
    stats.push({
      label: 'Indexed federal awards',
      value: formatUsdCompact(totalAwards),
      unit: `${awardMatches.length} awards`,
      targetSectionId: 'corp-federal-awards',
      plainNote: 'Federal award transactions matched in USAspending.',
      stafferNote: 'usaspending_transactions matched by recipient name.',
    });
    ddkTables.push({ tableName: 'usaspending_transactions', plainRole: 'USAspending federal contracts and grants' });
  }

  const meetingMatches = meetingsSlice.rows
    .filter((m) => matchOrgText(s(m.requestor_organization)))
    .sort((a, b) => s(b.meeting_date).localeCompare(s(a.meeting_date)));

  if (meetingMatches.length > 0) {
    tables.push({
      id: 'corp-oira-meetings',
      title: 'White House OIRA Regulatory Meetings',
      subtitle: 'EO 12866 stakeholder meetings where this company met with federal regulatory reviewers.',
      sourceTable: 'oira_meetings',
      columns: [
        { key: 'date', label: 'Meeting Date', mono: true },
        { key: 'rin', label: 'Rule RIN', mono: true },
        { key: 'rule', label: 'Rule Title' },
        { key: 'rep', label: 'Representative' },
      ],
      rows: meetingMatches.slice(0, 30).map((m, idx) => ({
        id: `cmtg-${idx}`,
        cells: {
          date: formatCleanDateToken(s(m.meeting_date)) || '—',
          rin: s(m.rin) || '—',
          rule: clip(s(m.title) || '—', 120),
          rep: normalizeDisplayName(s(m.requestor_name)) || '—',
        },
        cellDestinations: s(m.rin)
          ? { rin: { kind: 'archetype', archetype: 'federal-rule', key: s(m.rin) } }
          : undefined,
      })),
    });
    ddkTables.push({ tableName: 'oira_meetings', plainRole: 'White House OIRA stakeholder meetings' });
  }

  return { tables, stats, ddkTables };
}

export async function enrichPacCommitteeDossier(opts: {
  name: string;
  fecCommitteeId?: string;
}): Promise<{ tables: DataTableSection[]; stats: KeyStat[]; ddkTables: DdkTableRef[] }> {
  const tables: DataTableSection[] = [];
  const stats: KeyStat[] = [];
  const ddkTables: DdkTableRef[] = [];

  const cleanId = (opts.fecCommitteeId ?? '').trim().toUpperCase();
  const cleanName = opts.name.trim().toLowerCase();

  const [spendersSlice, profilesSlice] = await Promise.all([
    readCachedSlice(
      'fec_outside_spending_spenders',
      ['spender_id', 'spender_name', 'candidate_name', 'support_oppose', 'total', 'source_cycle', 'reported_transaction_count'],
      5000,
      false
    ),
    readCachedSlice(
      'fec_financial_profiles',
      ['entity_kind', 'entity_id', 'entity_name', 'source_cycle', 'receipts', 'disbursements', 'cash_on_hand', 'debts_owed'],
      10000,
      false
    ),
  ]);

  const profMatches = profilesSlice.rows
    .filter(
      (p) =>
        (cleanId && s(p.entity_id).toUpperCase() === cleanId) ||
        (cleanName.length >= 5 && s(p.entity_name).toLowerCase() === cleanName)
    )
    .sort((a, b) => n(b.source_cycle) - n(a.source_cycle));

  if (profMatches.length > 0) {
    const totalReceipts = profMatches.reduce((acc, p) => acc + n(p.receipts), 0);
    tables.push({
      id: 'pac-fec-finances',
      title: 'FEC Campaign Finance Totals by Cycle',
      subtitle: 'Receipts, disbursements, cash on hand, and debts reported to the Federal Election Commission.',
      sourceTable: 'fec_financial_profiles',
      columns: [
        { key: 'cycle', label: 'Cycle', mono: true },
        { key: 'receipts', label: 'Receipts', align: 'right', mono: true },
        { key: 'disbursements', label: 'Disbursements', align: 'right', mono: true },
        { key: 'coh', label: 'Cash on Hand', align: 'right', mono: true },
      ],
      rows: profMatches.slice(0, 20).map((p, idx) => ({
        id: `pf-${idx}`,
        cells: {
          cycle: s(p.source_cycle) || '—',
          receipts: formatUsdCompact(n(p.receipts)),
          disbursements: formatUsdCompact(n(p.disbursements)),
          coh: formatUsdCompact(n(p.cash_on_hand)),
        },
      })),
    });
    stats.push({
      label: 'FEC receipts',
      value: formatUsdCompact(totalReceipts),
      targetSectionId: 'pac-fec-finances',
      plainNote: `Across ${profMatches.length} election ${profMatches.length === 1 ? 'cycle' : 'cycles'} indexed.`,
      stafferNote: 'fec_financial_profiles.',
    });
    ddkTables.push({ tableName: 'fec_financial_profiles', plainRole: 'FEC committee financial summary profiles' });
  }

  const rawSpendMatches = spendersSlice.rows.filter(
    (x) =>
      (cleanId && s(x.spender_id).toUpperCase() === cleanId) ||
      (cleanName.length >= 5 && s(x.spender_name).toLowerCase() === cleanName)
  );

  if (rawSpendMatches.length > 0) {
    const byCycle = new Map<
      string,
      { cycle: string; support: number; oppose: number; total: number; topCandidate: string; topAmt: number }
    >();
    let totalOutside = 0;
    for (const x of rawSpendMatches) {
      const cyc = s(x.source_cycle) || '—';
      const amt = n(x.total);
      const so = s(x.support_oppose).toUpperCase();
      totalOutside += amt;
      const cur = byCycle.get(cyc) ?? { cycle: cyc, support: 0, oppose: 0, total: 0, topCandidate: '', topAmt: 0 };
      if (so === 'S') cur.support += amt;
      else if (so === 'O') cur.oppose += amt;
      cur.total += amt;
      if (amt > cur.topAmt && s(x.candidate_name)) {
        cur.topAmt = amt;
        cur.topCandidate = `${so === 'O' ? 'Opposed' : 'Supported'} ${normalizeDisplayName(s(x.candidate_name))}`;
      }
      byCycle.set(cyc, cur);
    }
    const grouped = Array.from(byCycle.values()).sort((a, b) => n(b.cycle) - n(a.cycle));
    tables.push({
      id: 'pac-outside-spending',
      title: 'Independent Expenditures (Support vs. Oppose)',
      subtitle: 'Outside spending filed with the FEC to support or oppose federal candidates.',
      sourceTable: 'fec_outside_spending_spenders',
      columns: [
        { key: 'cycle', label: 'Cycle', mono: true },
        { key: 'support', label: 'Support', align: 'right', mono: true },
        { key: 'oppose', label: 'Oppose', align: 'right', mono: true },
        { key: 'total', label: 'Total Outside Spend', align: 'right', mono: true },
      ],
      rows: grouped.slice(0, 20).map((x, idx) => ({
        id: `osp-${idx}`,
        cells: {
          cycle: x.cycle,
          support: formatUsdCompact(x.support),
          oppose: formatUsdCompact(x.oppose),
          total: formatUsdCompact(x.total),
        },
        cellSubtext: x.topCandidate ? { cycle: x.topCandidate } : undefined,
      })),
    });
    stats.push({
      label: 'Outside spending',
      value: formatUsdCompact(totalOutside),
      targetSectionId: 'pac-outside-spending',
      plainNote: 'Independent expenditures supporting or opposing candidates.',
      stafferNote: 'fec_outside_spending_spenders.',
    });
    ddkTables.push({ tableName: 'fec_outside_spending_spenders', plainRole: 'FEC outside spending summaries' });
  }

  return { tables, stats, ddkTables };
}

export async function buildPacCommitteeDossier(
  spec: ArchetypeSpec,
  key: string,
  rollupMode: RollupMode
): Promise<LiveArchetypeDossier | null> {
  const trimmed = key.trim();
  const upper = trimmed.toUpperCase();
  const lower = trimmed.toLowerCase();
  const isFecId = /^C\d{8}$/.test(upper);

  const [headCommittees, tailCommittees, preEnriched] = await Promise.all([
    readCachedSlice(
      'fec_committees',
      [
        'committee_id',
        'name',
        'committee_type_full',
        'designation_full',
        'party_full',
        'state',
        'treasurer_name',
      ],
      12000,
      false
    ),
    readCachedSlice(
      'fec_committees',
      [
        'committee_id',
        'name',
        'committee_type_full',
        'designation_full',
        'party_full',
        'state',
        'treasurer_name',
      ],
      12000,
      true
    ),
    enrichPacCommitteeDossier({
      name: trimmed,
      fecCommitteeId: isFecId ? upper : undefined,
    }),
  ]);

  const committees = [...headCommittees.rows, ...tailCommittees.rows];
  const matched =
    committees.find((c) => s(c.committee_id).toUpperCase() === upper) ??
    committees.find((c) => s(c.name).toLowerCase() === lower);

  const fecId = s(matched?.committee_id) || (isFecId ? upper : '');
  const displayName = normalizeDisplayName(s(matched?.name) || trimmed);
  const enriched =
    preEnriched.tables.length > 0 || !matched
      ? preEnriched
      : await enrichPacCommitteeDossier({ name: displayName, fecCommitteeId: fecId || undefined });

  if (!matched && enriched.tables.length === 0) return null;

  const committeeTypeFull = s(matched?.committee_type_full);
  const committeeState = s(matched?.state);
  const committeeDesig = s(matched?.designation_full);
  const committeeTreasurer = s(matched?.treasurer_name);
  const fecUrl = fecId ? `https://www.fec.gov/data/committee/${encodeURIComponent(fecId)}/` : undefined;
  return {
    key: fecId || trimmed,
    archetype: 'pac-committee',
    archetypeLabel: committeeTypeFull || spec.label,
    engineGroup: spec.engineGroup,
    title: displayName,
    subtitle: [
      committeeTypeFull || 'Political Committee',
      fecId ? `FEC ${fecId}` : '',
      committeeState,
    ]
      .filter(Boolean)
      .join(' · '),
    catalogSources: ['spicygov'],
    servingTable: 'fec_committees',
    rollupMode,
    supportsParentRollup: false,
    inConnectionGraph: false,
    notableTwoHopPaths: [],
    precomputedTrails: [],
    conflictCount: 0,
    plainSummary: `${displayName}${fecId ? ` (FEC ${fecId})` : ''} is registered with the Federal Election Commission${committeeTypeFull ? ` as a ${committeeTypeFull}` : ''}${committeeState ? ` in ${committeeState}` : ''}.`,
    whyItMatters:
      'Tracks FEC committee registration, campaign finance receipts and disbursements, and independent expenditures.',
    externalLinks: fecUrl ? [{ label: 'Open FEC Committee Profile', url: fecUrl }] : [],
    identifiersHeading: 'FEC Committee Record',
    identifiers: [
      ...(fecId ? [{ label: 'FEC Committee ID', value: fecId, system: 'fec_committee', href: fecUrl }] : []),
      ...(committeeDesig ? [{ label: 'Designation', value: committeeDesig, system: 'plain' }] : []),
      ...(committeeTreasurer ? [{ label: 'Treasurer', value: normalizeDisplayName(committeeTreasurer), system: 'plain' }] : []),
      ...(committeeState ? [{ label: 'State', value: committeeState, system: 'plain' }] : []),
    ],
    stats: enriched.stats,
    relationships: [],
    tables: enriched.tables,
    ddkTables: [
      { tableName: 'fec_committees', plainRole: 'FEC registered political committees', filterHint: fecId ? `committee_id = '${fecId}'` : undefined },
      ...enriched.ddkTables,
    ],
  };
}

export async function buildSpecializedArchetypeDossier(
  spec: ArchetypeSpec,
  key: string,
  rollupMode: RollupMode
): Promise<LiveArchetypeDossier | null> {
  switch (spec.id) {
    case 'member-of-congress':
      return buildMemberOfCongressDossier(spec, key, rollupMode);
    case 'federal-judge':
      return buildFederalJudgeDossier(spec, key, rollupMode);
    case 'healthcare-provider':
      return buildHealthcareProviderDossier(spec, key, rollupMode);
    case 'nonprofit-527':
      return buildNonprofit527Dossier(spec, key, rollupMode);
    case 'hospital-research':
      return buildHospitalResearchDossier(spec, key, rollupMode);
    case 'foreign-principal':
      return buildForeignPrincipalDossier(spec, key, rollupMode);
    case 'bill-diff':
      return buildBillDiffDossier(spec, key, rollupMode);
    case 'court-case':
      return buildCourtCaseDossier(spec, key, rollupMode);
    case 'hearing-video':
      return buildHearingVideoDossier(spec, key, rollupMode);
    case 'place-district':
      return buildPlaceDistrictDossier(spec, key, rollupMode);
    case 'federal-rule':
      return buildFederalRuleDossier(spec, key, rollupMode);
    default:
      return null;
  }
}

export { emptyDossier };
