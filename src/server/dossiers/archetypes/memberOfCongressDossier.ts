import type { ArchetypeSpec } from '../../../data/archetypeRegistry.ts';
import type { RollupMode } from '../../../types/navigation.ts';
import type {
  DataTableSection,
  KeyStat,
} from '../../../types/visualizations.ts';
import type { LiveArchetypeDossier } from '../../../types/entities.ts';
import {
  asNumber as n,
  asString as s,
  formatBillCode,
  truncateText as clip,
} from '../../../utils/civicPrimitives.ts';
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
  readCachedDossierSlice,
  type RawDossierRow,
} from '../dossierHelpers.ts';

interface MemberScorecardRating {
  scorecardTitle: string;
  publisher: string;
  year: string;
  score: string;
  url: string;
}

export function matchMemberRecord(members: RawDossierRow[], key: string): RawDossierRow | undefined {
  const trimmed = key.trim();
  const lower = trimmed.toLowerCase();
  const normalizedQuery = lower.replace(/[^a-z0-9]+/g, ' ').trim();

  return (
    members.find((m) => s(m.bioguide_id).toLowerCase() === lower) ??
    members.find((m) => s(m.name_official_full).toLowerCase() === lower) ??
    members.find((m) => {
      const full = `${s(m.name_first)} ${s(m.name_last)}`.trim().toLowerCase();
      return full === normalizedQuery;
    }) ??
    members.find((m) => {
      const full = s(m.name_official_full).toLowerCase();
      return normalizedQuery.length >= 5 && full.includes(normalizedQuery);
    })
  );
}

export function joinMemberScorecardRatings(
  bioguideId: string,
  linkRows: RawDossierRow[],
  metaRows: RawDossierRow[],
  ratingRows: RawDossierRow[]
): MemberScorecardRating[] {
  const memberScKeys = new Set<string>();
  for (const lk of linkRows) {
    if (s(lk.bioguide_id).toLowerCase() === bioguideId.toLowerCase()) {
      memberScKeys.add(`${s(lk.scorecard_id)}::${s(lk.publisher_member_key)}`);
    }
  }
  const scMetaById = new Map<string, RawDossierRow>();
  for (const sc of metaRows) {
    scMetaById.set(s(sc.scorecard_id), sc);
  }
  const seenSc = new Set<string>();
  return ratingRows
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
      const rawVal =
        s(r.value_text) || (r.value_number != null ? String(r.value_number) : s(r.value_status_text));
      const scoreDisplay =
        /^\d+(?:\.\d+)?$/.test(rawVal) && Number(rawVal) <= 100 && !s(r.metric_id).toLowerCase().includes('vote')
          ? `${Math.round(Number(rawVal))}%`
          : rawVal || '—';
      return {
        scorecardTitle: s(meta?.title) || s(meta?.publisher_name_text) || 'Policy scorecard',
        publisher: s(meta?.publisher_name_text) || '',
        year: s(meta?.year_text) || s(meta?.congress_text) || '—',
        score: scoreDisplay,
        url: s(r.source_url) || s(meta?.source_url),
      };
    })
    .sort((a, b) => b.year.localeCompare(a.year));
}

export function buildMemberDossierTables(
  memberTerms: RawDossierRow[],
  sponsoredBills: RawDossierRow[],
  ratings: MemberScorecardRating[]
): DataTableSection[] {
  const tables: DataTableSection[] = [];

  if (memberTerms.length > 0) {
    tables.push({
      id: 'member-terms',
      title: 'Congressional terms served',
      subtitle: 'Official chamber, state, district, and party affiliations across congressional sessions.',
      sourceTable: 'member_terms',
      columns: [
        { key: 'chamber', label: 'Chamber' },
        { key: 'state', label: 'State or district' },
        { key: 'party', label: 'Party' },
        { key: 'dates', label: 'Term dates', mono: true },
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
      title: 'Sponsored legislation',
      subtitle: 'Bills introduced as primary sponsor across all indexed congressional sessions.',
      sourceTable: 'congress_bills',
      totalMatches: sponsoredBills.length,
      scopeNote:
        sponsoredBills.length > 60
          ? `Showing the 60 most recent of ${sponsoredBills.length.toLocaleString('en-US')} sponsored bills.`
          : undefined,
      columns: [
        { key: 'bill', label: 'Bill', mono: true },
        { key: 'title', label: 'Title' },
        { key: 'policy', label: 'Policy area' },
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
      title: 'Advocacy and policy scorecard ratings',
      subtitle: 'Voting alignment scores recorded across civic and advocacy scorecards.',
      sourceTable: 'scorecard_member_ratings',
      columns: [
        { key: 'org', label: 'Scorecard' },
        { key: 'year', label: 'Session or year', mono: true },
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

  return tables;
}

export function transformMemberOfCongressDossier(
  spec: ArchetypeSpec,
  rollupMode: RollupMode,
  matched: RawDossierRow,
  termRows: RawDossierRow[],
  billRows: RawDossierRow[],
  scLinkRows: RawDossierRow[],
  scMetaRows: RawDossierRow[],
  scRatingRows: RawDossierRow[],
  billsCoverage?: CoverageState,
  ratingsCoverage?: CoverageState
): LiveArchetypeDossier {
  const bioguideId = s(matched.bioguide_id);
  const fullName =
    normalizeDisplayName(
      s(matched.name_official_full) || `${s(matched.name_first)} ${s(matched.name_last)}`.trim()
    ) || bioguideId;

  const memberTerms = termRows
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

  const sponsoredBills = billRows
    .filter((b) => s(b.sponsor_bioguide_id).toLowerCase() === bioguideId.toLowerCase())
    .sort(
      (a, b) =>
        n(b.congress) - n(a.congress) ||
        s(b.latest_action_date || b.introduced_date).localeCompare(
          s(a.latest_action_date || a.introduced_date)
        )
    );

  const ratings = joinMemberScorecardRatings(bioguideId, scLinkRows, scMetaRows, scRatingRows);

  const oldestTerm = memberTerms[memberTerms.length - 1];
  const firstYear = formatCleanDateToken(s(oldestTerm?.term_start)).slice(0, 4);
  const lastYear = formatCleanDateToken(s(latestTerm?.term_end)).slice(0, 4);
  const serviceSpan =
    firstYear && lastYear ? `${firstYear}–${lastYear}` : firstYear || lastYear || 'Recorded';

  const tables = buildMemberDossierTables(memberTerms, sponsoredBills, ratings);

  const effBillsCov: CoverageState =
    billsCoverage?.state === 'partial_sample' || billsCoverage?.state === 'failed' || billsCoverage?.state === 'not_loaded'
      ? billsCoverage
      : sponsoredBills.length > 0
        ? { state: 'complete', count: sponsoredBills.length }
        : { state: 'confirmed_empty' };
  const effRatingsCov: CoverageState =
    ratingsCoverage?.state === 'partial_sample' || ratingsCoverage?.state === 'failed' || ratingsCoverage?.state === 'not_loaded'
      ? ratingsCoverage
      : ratings.length > 0
        ? { state: 'complete', count: ratings.length }
        : { state: 'confirmed_empty' };

  const billsFmt = formatCoverageStatDisplay(effBillsCov);
  const ratingsFmt = formatCoverageStatDisplay(effRatingsCov);

  const stats: KeyStat[] = [
    {
      label: 'Terms served',
      value: String(memberTerms.length || 1),
      unit: (memberTerms.length || 1) === 1 ? 'term' : 'terms',
      scopeNote: serviceSpan,
      coverage: { state: 'complete', count: memberTerms.length || 1 },
      targetSectionId: memberTerms.length > 0 ? 'member-terms' : undefined,
      plainNote: 'Recorded congressional terms in the federal member directory.',
      stafferNote: 'member_terms count by bioguide_id.',
    },
    {
      label: 'Sponsored bills',
      value: billsFmt.displayValue,
      unit: effBillsCov.state === 'complete' ? (sponsoredBills.length === 1 ? 'bill' : 'bills') : undefined,
      scopeNote: billsFmt.scopeNote ?? 'Across all indexed Congresses',
      coverage: effBillsCov,
      targetSectionId: sponsoredBills.length > 0 ? 'member-sponsored-bills' : undefined,
      plainNote: 'Legislation introduced as primary sponsor across all Congresses.',
      stafferNote: 'congress_bills matched on sponsor_bioguide_id (two-phase full scan).',
    },
  ];
  if (ratings.length > 0 || effRatingsCov.state === 'partial_sample' || effRatingsCov.state === 'failed') {
    stats.push({
      label: 'Scorecard ratings',
      value: ratingsFmt.displayValue,
      unit: effRatingsCov.state === 'complete' ? (ratings.length === 1 ? 'rating' : 'ratings') : undefined,
      scopeNote: ratingsFmt.scopeNote,
      coverage: effRatingsCov,
      targetSectionId: ratings.length > 0 ? 'member-scorecards' : undefined,
      plainNote: 'Recorded advocacy voting scores across all indexed scorecards.',
      stafferNote: 'scorecard_member_ratings joined via scorecard_member_links (full row-group scan).',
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
      { label: 'Congress.gov member profile', url: congressUrl },
      { label: 'Bioguide directory', url: bioguideUrl },
    ],
    identifiersHeading: 'Member record',
    identifiers: [
      { label: 'Bioguide ID', value: bioguideId, system: 'congress_gov', href: congressUrl },
      ...(latestParty ? [{ label: 'Party', value: latestParty, system: 'plain' }] : []),
      ...(latestState ? [{ label: 'State', value: latestState, system: 'plain' }] : []),
      { label: 'Service span', value: serviceSpan, system: 'plain' },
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

export async function buildMemberOfCongressDossier(
  spec: ArchetypeSpec,
  key: string,
  rollupMode: RollupMode
): Promise<LiveArchetypeDossier | null> {
  const membersSlice = await readCachedDossierSlice(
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
  const members = membersSlice.rows;
  if (!members.length) return null;

  const matched = matchMemberRecord(members, key);
  if (!matched) return null;

  const bioguideId = s(matched.bioguide_id);
  const manifest = await getLiveManifest();

  const [termsSlice, scLinksSlice, scMetaSlice, billsRes] = await Promise.all([
    readCachedDossierSlice(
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
      60000
    ),
    readCachedDossierSlice(
      'scorecard_member_links',
      ['scorecard_id', 'publisher_member_key', 'bioguide_id'],
      250000
    ),
    readCachedDossierSlice(
      'scorecards',
      ['scorecard_id', 'publisher_name_text', 'title', 'congress_text', 'year_text', 'source_url'],
      2000
    ),
    readRowsByRowGroupKey<RawDossierRow>(
      manifest,
      'congress_bills',
      'sponsor_bioguide_id',
      [bioguideId],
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
      ]
    ).catch((err) => {
      logDegradedRead('memberOfCongressDossier', 'congress_bills', err);
      return {
        rows: [] as RawDossierRow[],
        coverage: { state: 'failed' as const, reason: 'Could not read congress_bills.' },
      };
    }),
  ]);

  const memberPubKeys = Array.from(
    new Set(
      scLinksSlice.rows
        .filter((lk) => s(lk.bioguide_id).toLowerCase() === bioguideId.toLowerCase())
        .map((lk) => s(lk.publisher_member_key))
        .filter(Boolean)
    )
  );

  let ratingRows: RawDossierRow[] = [];
  let ratingsCoverage: CoverageState = { state: 'confirmed_empty' };
  if (memberPubKeys.length > 0) {
    try {
      const rRes = await readRowsByRowGroupKey<RawDossierRow>(
        manifest,
        'scorecard_member_ratings',
        'publisher_member_key',
        memberPubKeys,
        ['scorecard_id', 'metric_id', 'publisher_member_key', 'value_text', 'value_number', 'value_status_text', 'source_url']
      );
      ratingRows = rRes.rows;
      ratingsCoverage = rRes.coverage;
    } catch (err) {
      logDegradedRead('memberOfCongressDossier', 'scorecard_member_ratings', err);
      ratingsCoverage = { state: 'failed', reason: 'Could not read scorecard_member_ratings.' };
    }
  }

  return transformMemberOfCongressDossier(
    spec,
    rollupMode,
    matched,
    termsSlice.rows,
    billsRes.rows,
    scLinksSlice.rows,
    scMetaSlice.rows,
    ratingRows,
    billsRes.coverage,
    ratingsCoverage
  );
}
