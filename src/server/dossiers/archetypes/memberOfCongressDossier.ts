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
      const mid = s(r.metric_id).toLowerCase();
      const rawVal =
        s(r.value_text) || (r.value_number != null ? String(r.value_number) : s(r.value_status_text));
      const isPercentMetric =
        /(?:^|_)(?:pct|percent|percentage)(?:_|$)/.test(mid) &&
        !/(?:vote|count|index|total)/.test(mid);
      const scoreDisplay =
        /^\d+(?:\.\d+)?$/.test(rawVal) && Number(rawVal) <= 100 && isPercentMetric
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
      totalMatches: ratings.length,
    });
  }

  return tables;
}

function normMemberNamePart(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/\b(?:hon|honorable|jr|sr|ii|iii|iv|v|sen|senator|rep|representative)\b\.?/g, ' ')
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function memberNamesMatch(firstNames: string[], lastName: string, candFirst: string, candLast: string): boolean {
  const l1 = normMemberNamePart(lastName).split(' ').pop() ?? '';
  const f2 = normMemberNamePart(candFirst).split(' ')[0] ?? '';
  const l2 = normMemberNamePart(candLast).split(' ').pop() ?? '';
  if (!l1 || !f2 || !l2 || l1 !== l2) return false;
  return firstNames.some((fn) => {
    const f1 = normMemberNamePart(fn).split(' ')[0] ?? '';
    return Boolean(f1) && f1 === f2;
  });
}

function buildMemberDisclosureTable(
  chamber: 'senate' | 'house',
  matched: RawDossierRow,
  txRows: RawDossierRow[],
  repRows: RawDossierRow[]
): DataTableSection | null {
  const officialFirst = s(matched.name_official_full).split(/\s+/)[0] || '';
  const firstNames = Array.from(new Set([s(matched.name_first), officialFirst].filter(Boolean)));
  const last = s(matched.name_last);
  if (firstNames.length === 0 || !last) return null;

  const repIds = new Set<string>();
  const repUrlById = new Map<string, string>();
  for (const r of repRows) {
    const rid = s(r.report_id);
    if (!rid) continue;
    if (chamber === 'senate') {
      const rf = s(r.first_name) || s(r.filer_label).split(/\s+/)[0] || '';
      const rl = s(r.last_name) || s(r.filer_label).split(/\s+/).pop() || '';
      if (memberNamesMatch(firstNames, last, rf, rl)) {
        repIds.add(rid);
        if (s(r.source_url)) repUrlById.set(rid, s(r.source_url));
      }
    } else {
      const cleanedFiler = normMemberNamePart(s(r.filer_name_raw));
      const commaParts = s(r.filer_name_raw)
        .split(',')
        .map((p) => normMemberNamePart(p))
        .filter(Boolean);
      const tokens = cleanedFiler.split(/\s+/).filter(Boolean);
      const rf =
        commaParts.length >= 2
          ? commaParts[1].split(/\s+/)[0] || ''
          : tokens[0] || '';
      const rl =
        commaParts.length >= 2
          ? commaParts[0]
          : tokens[tokens.length - 1] || '';
      const distRaw = s(r.state_district_raw).toUpperCase();
      const memberState = s(matched.current_term_state).toUpperCase();
      if (distRaw && memberState && /^[A-Z]{2}/.test(distRaw) && distRaw.slice(0, 2) !== memberState) {
        continue;
      }
      if (memberNamesMatch(firstNames, last, rf, rl)) {
        repIds.add(rid);
        if (s(r.source_uri)) repUrlById.set(rid, s(r.source_uri));
      }
    }
  }
  if (repIds.size === 0) return null;

  const toIsoSort = (raw: string): string => {
    const t = raw.trim();
    const iso = t.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
    if (iso) return `${iso[1]}-${iso[2].padStart(2, '0')}-${iso[3].padStart(2, '0')}`;
    const us = t.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
    if (us) return `${us[3]}-${us[1].padStart(2, '0')}-${us[2].padStart(2, '0')}`;
    return t;
  };
  const maxYear = `${new Date().getUTCFullYear() + 1}-12-31`;
  const matchedTx = txRows
    .filter((tx) => repIds.has(s(tx.report_id)))
    .sort((a, b) => {
      const ia = toIsoSort(s(a.transaction_date || a.transaction_date_raw));
      const ib = toIsoSort(s(b.transaction_date || b.transaction_date_raw));
      const aValid = ia && ia <= maxYear ? 1 : 0;
      const bValid = ib && ib <= maxYear ? 1 : 0;
      if (bValid !== aValid) return bValid - aValid;
      return ib.localeCompare(ia);
    });
  if (matchedTx.length === 0) return null;

  const isSenate = chamber === 'senate';
  return {
    id: 'member-financial-disclosures',
    title: isSenate
      ? 'Senate stock trades and financial disclosures'
      : 'House stock trades and financial disclosures',
    subtitle: isSenate
      ? 'Periodic transaction reports filed under the STOCK Act (Senate eFD).'
      : 'Periodic transaction reports filed under the STOCK Act (House Clerk).',
    sourceTable: isSenate
      ? 'senate_disclosure_transactions'
      : 'house_disclosure_transactions',
    totalMatches: matchedTx.length,
    scopeNote:
      matchedTx.length > 40
        ? `Showing the 40 most recent of ${matchedTx.length.toLocaleString('en-US')} reported trades.`
        : undefined,
    columns: [
      { key: 'date', label: 'Trade date', mono: true },
      { key: 'asset', label: 'Asset' },
      { key: 'action', label: 'Type' },
      { key: 'amount', label: 'Amount range', align: 'right', mono: true },
    ],
    rows: matchedTx.slice(0, 40).map((tx, idx) => {
      const rid = s(tx.report_id);
      const url = s(tx.source_url) || s(tx.source_uri) || repUrlById.get(rid) || '';
      const assetBase = s(isSenate ? tx.asset_name : tx.asset_raw, 'Asset');
      const ticker = isSenate ? s(tx.ticker) : '';
      const asset = ticker && ticker !== '--' ? `${assetBase} (${ticker})` : assetBase;
      return {
        id: `m-tx-${idx}`,
        cells: {
          date: formatCleanDateToken(s(isSenate ? tx.transaction_date : tx.transaction_date_raw)) || '—',
          asset: clip(asset, 110),
          action: s(isSenate ? tx.transaction_type : tx.action_raw, 'Transaction'),
          amount: s(tx.amount_raw, '—'),
        },
        cellHrefs: url.startsWith('http')
          ? {
              asset: {
                url,
                label: isSenate ? 'Open Senate eFD filing' : 'Open House Clerk PDF',
                external: true,
              },
            }
          : undefined,
      };
    }),
  };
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
  ratingsCoverage?: CoverageState,
  disclosureTable?: DataTableSection | null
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
  if (disclosureTable) {
    tables.push(disclosureTable);
  }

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
  if (disclosureTable && (disclosureTable.totalMatches ?? disclosureTable.rows.length) > 0) {
    const tradeCount = disclosureTable.totalMatches ?? disclosureTable.rows.length;
    stats.push({
      label: 'Stock trades',
      value: tradeCount.toLocaleString('en-US'),
      unit: tradeCount === 1 ? 'trade' : 'trades',
      scopeNote: disclosureTable.sourceTable === 'senate_disclosure_transactions' ? 'Senate eFD' : 'House Clerk',
      coverage: { state: 'complete', count: tradeCount },
      targetSectionId: 'member-financial-disclosures',
      plainNote: 'Reported stock and bond transactions under the STOCK Act.',
      stafferNote: `${disclosureTable.sourceTable} matched by member name.`,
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

  const memberChamberRaw = s(
    termsSlice.rows
      .filter((t) => s(t.bioguide_id).toLowerCase() === bioguideId.toLowerCase())
      .sort((a, b) => s(b.term_start).localeCompare(s(a.term_start)))[0]?.term_type ||
      matched.current_term_type
  ).toLowerCase();

  let disclosureTable: DataTableSection | null = null;
  if (memberChamberRaw === 'sen' || memberChamberRaw === 'rep') {
    const isSen = memberChamberRaw === 'sen';
    const [txSlice, repSlice] = await Promise.all([
      readCachedDossierSlice(
        isSen ? 'senate_disclosure_transactions' : 'house_disclosure_transactions',
        isSen
          ? ['report_id', 'transaction_date', 'asset_name', 'ticker', 'transaction_type', 'amount_raw', 'source_url']
          : ['report_id', 'transaction_date_raw', 'asset_raw', 'action_raw', 'amount_raw', 'source_uri'],
        isSen ? 15000 : 25000
      ).catch((err) => {
        logDegradedRead('memberOfCongressDossier', 'disclosure_transactions', err);
        return { rows: [] as RawDossierRow[], coverage: { state: 'failed' as const, reason: 'unavailable' } };
      }),
      readCachedDossierSlice(
        isSen ? 'senate_disclosure_reports' : 'house_disclosure_reports',
        isSen
          ? ['report_id', 'first_name', 'last_name', 'filer_label', 'source_url']
          : ['report_id', 'filer_name_raw', 'state_district_raw', 'source_uri'],
        isSen ? 5000 : 10000
      ).catch((err) => {
        logDegradedRead('memberOfCongressDossier', 'disclosure_reports', err);
        return { rows: [] as RawDossierRow[], coverage: { state: 'failed' as const, reason: 'unavailable' } };
      }),
    ]);
    disclosureTable = buildMemberDisclosureTable(
      isSen ? 'senate' : 'house',
      matched,
      txSlice.rows,
      repSlice.rows
    );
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
    ratingsCoverage,
    disclosureTable
  );
}
