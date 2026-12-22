import { asOptionalNumber as optNum, asString as s } from '../../../utils/civicPrimitives.ts';
import { normalizeDisplayName } from '../../../utils/displayNormalization.ts';
import { warnEmpty } from '../../logger.ts';
import {
  readExplorerSliceRows,
  topFilterOptions,
  type ExplorerDataset,
  type ExplorerLoaderContext,
  type ExplorerRow,
} from '../explorerCore.ts';

function rankScorecardMetric(rawMetricId: string): number {
  const m = rawMetricId.trim().toLowerCase();
  if (!m) return -1;
  // Exclude denominators, raw vote tallies, presence counts, and non-rating bookkeeping columns
  if (
    m === 'possible_score' ||
    m === 'votes_possible' ||
    m === 'total_votes' ||
    m === 'presence_score' ||
    m === 'vote_index' ||
    m === 'session-right' ||
    m === 'session-wrong' ||
    m === 'cumulative-right' ||
    m === 'cumulative-wrong' ||
    m === 'nomination-votes' ||
    m === 'reported-record' ||
    /:(?:totalvotes|acuvotes|votes|total)$/.test(m)
  ) {
    return -1;
  }
  if (
    m === 'score' ||
    m === 'rating' ||
    m === 'overall' ||
    m === 'overall:score' ||
    m === 'house:overall:score' ||
    m === 'senate:overall:score' ||
    m === 'house:score' ||
    m === 'senate:score' ||
    m === 'house:report-score' ||
    m === 'senate:report-score' ||
    m === 'annual:rating' ||
    m === 'annual' ||
    m === 'house:annual' ||
    m === 'senate:annual' ||
    m === 'current_score' ||
    m.startsWith('current_score:')
  ) {
    return 100;
  }
  if (
    m === 'lifetime:rating' ||
    m === 'lifetime' ||
    m === 'house:lifetime' ||
    m === 'senate:lifetime' ||
    m.endsWith(':career:score') ||
    m === 'years-score' ||
    m === 'lifetime-score' ||
    m === 'lifetime-senate-assessment' ||
    m === 'alignment' ||
    m.endsWith(':alignment') ||
    m === 'agreement' ||
    m.endsWith(':agreement') ||
    m === 'ss' ||
    m === 'fs'
  ) {
    return 85;
  }
  if (
    !m.includes('category:') &&
    !m.includes('issue:') &&
    (m === 'grade' || m === 'house:grade' || m === 'senate:grade' || m.endsWith(':overall:grade') || m === 'sg' || m === 'fg')
  ) {
    return 70;
  }
  if (
    !m.includes('category:') &&
    !m.includes('issue:') &&
    !m.includes('printed-score:') &&
    (m.startsWith('session-score:') || m.startsWith('rating:') || m.startsWith('prior_score:') || m.includes('score'))
  ) {
    return 60;
  }
  if (m.includes('category:') || m.includes('issue:') || m.includes('printed-score:')) {
    return 30;
  }
  return 20;
}

export function transformScorecardExplorerRows(
  ratingRows: Record<string, unknown>[],
  linkRows: Record<string, unknown>[],
  scorecardRows: Record<string, unknown>[],
  memberRows: Record<string, unknown>[]
): ExplorerRow[] {
  const memberByBio = new Map<string, { name: string; meta: string }>();
  for (const m of memberRows) {
    const bio = s(m.bioguide_id);
    if (!bio) continue;
    const name = normalizeDisplayName(
      s(m.name_official_full) || `${s(m.name_first)} ${s(m.name_last)}`.trim()
    );
    const party = s(m.current_term_party);
    const state = s(m.current_term_state);
    memberByBio.set(bio, {
      name,
      meta: [party ? party.charAt(0) : '', state].filter(Boolean).join('-'),
    });
  }
  const linkMap = new Map<string, string>();
  for (const l of linkRows) {
    const sc = s(l.scorecard_id);
    const mk = s(l.publisher_member_key);
    const bio = s(l.bioguide_id);
    if (sc && mk && bio) linkMap.set(`${sc}::${mk}`, bio);
  }
  const scMeta = new Map<string, { label: string; publisher: string; url: string }>();
  for (const sc of scorecardRows) {
    const id = s(sc.scorecard_id);
    if (!id) continue;
    const pub = s(sc.publisher_name_text);
    const title = s(sc.title);
    const period =
      s(sc.year_text) || (s(sc.congress_text) ? `${s(sc.congress_text)}th Congress` : '');
    const label =
      [pub, title || period].filter(Boolean).join(': ') ||
      normalizeDisplayName(id.replace(/[:_-]+/g, ' '));
    scMeta.set(id, { label, publisher: pub || label, url: s(sc.source_url) });
  }
  const bestByPair = new Map<
    string,
    { rank: number; hasNum: boolean; idx: number; scId: string; bio: string; member: { name: string; meta: string }; r: Record<string, unknown> }
  >();
  for (let i = 0; i < ratingRows.length; i++) {
    const r = ratingRows[i];
    const rank = rankScorecardMetric(s(r.metric_id));
    if (rank < 0) continue;
    const scId = s(r.scorecard_id);
    const mkey = s(r.publisher_member_key);
    const bio = linkMap.get(`${scId}::${mkey}`) || (memberByBio.has(mkey) ? mkey : '');
    const member = bio ? memberByBio.get(bio) : undefined;
    if (!member) continue;
    const dedupeKey = `${scId}::${bio}`;
    const hasNum = optNum(r.value_number) !== null;
    const prev = bestByPair.get(dedupeKey);
    if (
      !prev ||
      rank > prev.rank ||
      (rank === prev.rank && hasNum && !prev.hasNum)
    ) {
      bestByPair.set(dedupeKey, { rank, hasNum, idx: i, scId, bio, member, r });
    }
  }
  const rows: ExplorerRow[] = [];
  for (const { scId, bio, member, idx, r } of bestByPair.values()) {
    const meta = scMeta.get(scId);
    const scLabel = meta?.label || normalizeDisplayName(scId.replace(/[:_-]+/g, ' '));
    const url = s(r.source_url) || meta?.url || '';
    const valNum = optNum(r.value_number);
    const rawText = s(r.value_text);
    const scoreText = rawText || (valNum !== null ? `${valNum}%` : 'Not reported');
    rows.push({
      id: `sc-rat-${scId}-${bio}-${idx}`,
      _filterVal: meta?.publisher || scLabel,
      cells: {
        member: member.meta ? `${member.name} (${member.meta})` : member.name,
        scorecard: scLabel,
        score: scoreText,
        status: normalizeDisplayName(s(r.value_status_text, 'Rated')),
      },
      cellDestinations: {
        member: { kind: 'archetype', archetype: 'member-of-congress', key: bio },
      },
      cellHrefs: url.startsWith('http')
        ? { scorecard: { url, label: 'Open published scorecard', external: true } }
        : undefined,
      sortValues: valNum !== null ? { score: valNum } : undefined,
    });
  }
  return rows;
}

export async function loadScorecardsExplorer(
  ctx: ExplorerLoaderContext
): Promise<ExplorerDataset> {
  const [ratingRows, linkRows, scorecardRows, memberRows] = await Promise.all([
    readExplorerSliceRows(
      ctx.manifest,
      'scorecard_member_ratings',
      ['scorecard_id', 'metric_id', 'publisher_member_key', 'value_text', 'value_number', 'value_status_text', 'source_url'],
      6000,
      8000
    ).catch(warnEmpty('dashboardExplorer', 'slice')),
    readExplorerSliceRows(
      ctx.manifest,
      'scorecard_member_links',
      ['scorecard_id', 'publisher_member_key', 'bioguide_id'],
      220000,
      250000
    ).catch(warnEmpty('dashboardExplorer', 'slice')),
    readExplorerSliceRows(
      ctx.manifest,
      'scorecards',
      ['scorecard_id', 'publisher_name_text', 'title', 'congress_text', 'year_text', 'source_url'],
      500,
      600
    ).catch(warnEmpty('dashboardExplorer', 'slice')),
    readExplorerSliceRows(
      ctx.manifest,
      'members',
      ['bioguide_id', 'name_official_full', 'name_first', 'name_last', 'current_term_party', 'current_term_state'],
      15000,
      20000
    ).catch(warnEmpty('dashboardExplorer', 'slice')),
  ]);
  const rows = transformScorecardExplorerRows(ratingRows, linkRows, scorecardRows, memberRows);
  return {
    title: 'Explore lawmaker advocacy scorecard ratings',
    subtitle: 'Published individual lawmaker scores across advocacy scorecards, matched to official Congressional Bioguide profiles.',
    searchPlaceholder: 'Search lawmaker name, state, or advocacy group…',
    sourceTable: 'scorecard_member_ratings',
    activeTab: 'default',
    filterLabel: 'Publisher',
    filterOptions: topFilterOptions(rows.map((r) => r._filterVal || '')),
    sourceTotalRows: ctx.tableCount('scorecard_member_ratings'),
    scannedRows: ratingRows.length,
    columns: [
      { key: 'member', label: 'Lawmaker' },
      { key: 'scorecard', label: 'Scorecard edition' },
      { key: 'score', label: 'Score', align: 'right', mono: true },
      { key: 'status', label: 'Status' },
    ],
    rows,
  };
}
