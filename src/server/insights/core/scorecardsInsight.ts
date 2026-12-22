import type {
  ComparisonPoint,
  DataTableRow,
  DumbbellItem,
  ScorecardItem,
} from '../../../types/visualizations.ts';
import type { InsightDashboard } from '../../../types/entities.ts';
import { computeDumbbellSpan } from '../../../utils/chartMath.ts';
import { asNumber, formatCongressFilter } from '../../../utils/civicPrimitives.ts';
import {
  type CoreInsightLoaderContext,
  type LiveBuildContext,
  type MemberRow,
  type ScorecardComparisonRow,
  type ScorecardLinkRow,
  type ScorecardMetaRow,
  type ScorecardPublisherRow,
  type ScorecardRatingRow,
} from './coreTypes.ts';
import { takeawayList } from '../findings.ts';

interface ScoredMember {
  bio: string;
  name: string;
  party: string;
  state: string;
  chamber: 'Senate' | 'House';
  seatLabel: string;
  lcv: number;
  heritage: number;
}

function matchScorecardMembers(
  lcvCard: ScorecardMetaRow,
  heritageCard: ScorecardMetaRow,
  ratings: ScorecardRatingRow[],
  links: ScorecardLinkRow[],
  members: MemberRow[]
): { scored: ScoredMember[]; numericRatings: number } {
  const memberByBio = new Map(
    members
      .filter((m) => m.bioguide_id && m.roster === 'current')
      .map((m) => [m.bioguide_id!, m])
  );

  // A seat may change hands. Even a publisher identifier can conflict with the
  // published match. Resolve identity once and exclude disagreements.
  const identities = new Map<string, string | null>();
  for (const link of links) {
    const {
      scorecard_id: card,
      publisher_member_key: key,
      bioguide_id: bio,
    } = link;
    if (card !== lcvCard.scorecard_id && card !== heritageCard.scorecard_id) {
      continue;
    }
    if (!key) continue;
    const id = `${card}::${key}`;
    const conflict = /^[A-Z]\d{6}$/.test(key) && key !== bio;
    const accepted =
      link.resolution_status === 'resolved' && bio && !conflict ? bio : null;
    identities.set(
      id,
      identities.has(id) && identities.get(id) !== accepted ? null : accepted
    );
  }

  let numericRatings = 0;
  const lcvByBio = new Map<string, number | null>();
  const heritageByBio = new Map<string, number | null>();
  for (const r of ratings) {
    if (r.value_number == null || !String(r.value_number).trim()) continue;
    const val = Number(r.value_number);
    if (!Number.isFinite(val)) continue;
    numericRatings++;
    const scores =
      r.scorecard_id === lcvCard.scorecard_id && r.metric_id === 'annual'
        ? lcvByBio
        : r.scorecard_id === heritageCard.scorecard_id &&
            r.metric_id === 'overall'
          ? heritageByBio
          : null;
    if (!scores) continue;
    const bio = identities.get(`${r.scorecard_id}::${r.publisher_member_key}`);
    if (!bio || val < 0 || val > 100) continue;
    scores.set(bio, scores.has(bio) && scores.get(bio) !== val ? null : val);
  }

  const scored: ScoredMember[] = [];
  for (const [bio, lcv] of lcvByBio.entries()) {
    const heritage = heritageByBio.get(bio);
    if (lcv == null || heritage == null) continue;
    const m = memberByBio.get(bio);
    if (!m || (m.current_term_type !== 'rep' && m.current_term_type !== 'sen')) {
      continue;
    }
    const partyRaw = String(m.current_term_party ?? '');
    const party = partyRaw.startsWith('Dem')
      ? 'D'
      : partyRaw.startsWith('Rep')
        ? 'R'
        : partyRaw.startsWith('Ind')
          ? 'I'
          : '';
    if (!party) continue;
    const state = String(m.current_term_state ?? '');
    const chamber: 'Senate' | 'House' =
      String(m.current_term_type ?? '').toLowerCase() === 'sen'
        ? 'Senate'
        : 'House';
    const fullName =
      String(m.name_official_full ?? '').trim() ||
      `${m.name_first ?? ''} ${m.name_last ?? ''}`.trim();
    if (!fullName) continue;
    const seatLabel =
      chamber === 'Senate'
        ? `${party} · ${state} (Senate)`
        : `${party} · ${state}-${m.current_term_district ?? 'AL'} (House)`;
    scored.push({
      bio,
      name: chamber === 'Senate' ? `Sen. ${fullName}` : `Rep. ${fullName}`,
      party,
      state,
      chamber,
      seatLabel,
      lcv,
      heritage,
    });
  }

  return { scored, numericRatings };
}

function summarizeRollCallVerification(
  scorecards: ScorecardMetaRow[],
  comparisons: ScorecardComparisonRow[]
): {
  distinctRollCalls: number;
  totalVerified: number;
  topVerifiedCards: ScorecardItem[];
} {
  // Live catalog statuses: 'same', 'different', 'not_voting', 'present' = verified against Congress.gov roll calls;
  // 'unresolved' / 'not_applicable' = not matched to a federal roll-call record.
  const verifiedStatuses = new Set([
    'same',
    'different',
    'not_voting',
    'present',
    'match',
    'matched',
    'exact_match',
  ]);
  const compByCard = new Map<string, { matched: number; total: number }>();
  const rollCalls = new Set<string>();
  let totalVerified = 0;

  for (const c of comparisons) {
    const sid = String(c.scorecard_id ?? '');
    if (!sid) continue;
    const cur = compByCard.get(sid) ?? { matched: 0, total: 0 };
    cur.total += 1;
    const st = String(c.comparison_status ?? '').toLowerCase();
    if (verifiedStatuses.has(st) && c.vote_id) {
      rollCalls.add(c.vote_id);
      cur.matched += 1;
      totalVerified += 1;
    }
    compByCard.set(sid, cur);
  }

  const scNameById = new Map(scorecards.map((s) => [s.scorecard_id ?? '', s]));
  const topVerifiedCards: ScorecardItem[] = [...compByCard.entries()]
    .filter(([, v]) => v.total >= 100 && v.matched > 0)
    .sort((a, b) => b[1].matched - a[1].matched)
    .slice(0, 3)
    .map(([sid, v]) => {
      const meta = scNameById.get(sid);
      const pct = Math.round((v.matched / v.total) * 100);
      return {
        group: meta?.publisher_name_text ?? sid,
        topic: 'Share of comparison rows linked to a roll call',
        score: pct,
        maxScore: 100,
        cycle:
          meta?.year_text ??
          (meta?.congress_text ? formatCongressFilter(meta.congress_text) : 'Latest'),
        plainNote: `${v.matched.toLocaleString('en-US')} of ${v.total.toLocaleString('en-US')} comparisons have a roll-call match. Multiple comparisons can refer to the same vote.`,
        stafferMethodology: `scorecard_action_comparisons · ${sid}`,
      };
    });

  return {
    distinctRollCalls: rollCalls.size,
    totalVerified,
    topVerifiedCards,
  };
}

export function buildScorecardsInsight(
  base: InsightDashboard,
  publishers: ScorecardPublisherRow[],
  scorecards: ScorecardMetaRow[],
  ratings: ScorecardRatingRow[],
  links: ScorecardLinkRow[],
  comparisons: ScorecardComparisonRow[],
  members: MemberRow[],
  ctx: LiveBuildContext
): InsightDashboard {
  // Each publisher uses its own reporting period.
  const pickLatest = (pubId: string): ScorecardMetaRow | undefined =>
    scorecards
      .filter((s) => String(s.publisher_id ?? '').toLowerCase() === pubId)
      .sort((a, b) => {
        const ay = asNumber(a.year_text) || asNumber(a.congress_text) * 20;
        const by = asNumber(b.year_text) || asNumber(b.congress_text) * 20;
        return by - ay;
      })[0];

  const lcvCard = pickLatest('lcv');
  const heritageCard = pickLatest('heritage_action');
  if (!lcvCard || !heritageCard) return base;

  const { scored, numericRatings } = matchScorecardMembers(
    lcvCard,
    heritageCard,
    ratings,
    links,
    members
  );
  if (scored.length === 0) return base;

  const lcvPeriod = lcvCard.year_text || lcvCard.scorecard_id;
  const heritagePeriod = heritageCard.congress_text
    ? formatCongressFilter(heritageCard.congress_text)
    : heritageCard.scorecard_id;
  const chartPoints: ComparisonPoint[] = [];
  for (const chamber of ['Senate', 'House']) {
    for (const [party, label] of [
      ['D', 'Democrats'],
      ['R', 'Republicans'],
      ['I', 'Independents'],
    ]) {
      const group = scored.filter(
        (m) => m.chamber === chamber && m.party === party
      );
      if (!group.length) continue;
      const mean = (key: 'lcv' | 'heritage') =>
        Math.round(group.reduce((s, m) => s + m[key], 0) / group.length);
      const lcv = mean('lcv');
      const heritage = mean('heritage');
      chartPoints.push({
        label: `${chamber} ${label}`,
        meta: `${group.length} matched ${group.length === 1 ? 'member' : 'members'}`,
        primaryValue: lcv,
        primaryLabel: `${lcv}% LCV`,
        secondaryValue: heritage,
        secondaryLabel: `${heritage}% Heritage`,
      });
    }
  }

  const closestRatings = [...scored]
    .sort((a, b) => {
      const diffA = Math.abs(a.lcv - a.heritage);
      const diffB = Math.abs(b.lcv - b.heritage);
      if (diffA !== diffB) return diffA - diffB;
      return b.lcv + b.heritage - (a.lcv + a.heritage);
    })
    .slice(0, 8);

  const ratingGap = (pt: ComparisonPoint) =>
    Math.abs(pt.primaryValue - (pt.secondaryValue ?? pt.primaryValue));
  const widestGroup = [...chartPoints].sort((a, b) => ratingGap(b) - ratingGap(a))[0];

  const memberRows: DataTableRow[] = closestRatings.map((m) => ({
    id: `live-sc-${m.bio}`,
    cells: {
      lawmaker: m.name,
      seat: m.seatLabel,
      lcv: `${m.lcv}%`,
      heritage: `${m.heritage}%`,
    },
    sortValues: {
      lcv: m.lcv,
      heritage: m.heritage,
    },
    stafferNote: `bioguide_id ${m.bio} · ${lcvCard.scorecard_id} vs ${heritageCard.scorecard_id}`,
  }));

  const { distinctRollCalls, totalVerified, topVerifiedCards } =
    summarizeRollCallVerification(scorecards, comparisons);

  return {
    ...base,
    title: 'Advocacy scorecards and congressional votes',
    dataSource: 'live',
    releaseId: ctx.releaseId,
    updatedDate: ctx.updatedDate,
    cardHeadline: `${scored.length} current members with both ratings`,
    cardSummary: `Compare ${lcvPeriod} League of Conservation Voters (LCV) scores with Heritage Action ratings for the ${heritagePeriod}. ${scored.length} current members have a verified match and a published score in both.`,
    plainSummary:
      'Each group selects its own votes, time period and scoring method.',
    whyItMatters:
      'A small gap between these ratings cannot establish bipartisan voting.',
    takeaways: takeawayList(
      widestGroup &&
        `The widest average gap is among ${widestGroup.label}: ${widestGroup.primaryLabel} and ${widestGroup.secondaryLabel}.`,
      `${closestRatings[0].name} has the closest pair of ratings, ${closestRatings[0].lcv}% from LCV and ${closestRatings[0].heritage}% from Heritage Action. Each group picks its own votes, so close scores do not show bipartisan voting.`
    ),
    stats: [
      {
        label: 'Scorecard publishers',
        value: String(publishers.length),
        plainNote: 'Organizations with a scorecard in the catalog',
        stafferNote: 'scorecard_publishers · catalog rows',
      },
      {
        label: 'Scorecard editions',
        value: String(scorecards.length),
        plainNote: `${numericRatings.toLocaleString('en-US')} of ${ratings.length.toLocaleString('en-US')} rating records have a numeric value.`,
        stafferNote: 'scorecards + scorecard_member_ratings',
      },
      {
        label: 'Members in both ratings',
        value: String(scored.length),
        plainNote:
          'Current roster only. Missing scores and unresolved identities are excluded.',
        stafferNote: 'scorecard_member_links -> members',
      },
      {
        label: 'Distinct roll calls',
        value: distinctRollCalls.toLocaleString('en-US'),
        plainNote: `${totalVerified.toLocaleString('en-US')} matched comparisons across all scorecards`,
        stafferNote: 'scorecard_action_comparisons',
      },
    ],
    comparisonChart: {
      id: 'scorecard-party-chamber-live',
      variant: 'polarization-dumbbell',
      title: 'Average ratings by party and chamber',
      subtitle: `Each dot shows the average of the matched members’ ratings. The two groups select different votes and cover different periods.`,
      primarySeriesName: 'LCV environmental score (%)',
      secondarySeriesName: 'Heritage Action conservative score (%)',
      unit: 'percent',
      sourceTable: 'scorecard_member_ratings',
      points: chartPoints,
    },
    tables: [
      {
        id: 'live-crossover-lawmakers',
        title: 'Members with the smallest rating gaps',
        subtitle:
          'Ranked by the absolute difference between LCV and Heritage Action scores. Similar scores alone cannot establish bipartisan voting.',
        sourceTable: 'scorecard_member_ratings',
        columns: [
          { key: 'lawmaker', label: 'Lawmaker' },
          { key: 'seat', label: 'Party and seat', mono: true },
          { key: 'lcv', label: 'LCV', align: 'right', mono: true },
          { key: 'heritage', label: 'Heritage', align: 'right', mono: true },
        ],
        rows: memberRows,
        visual: {
          kind: 'dumbbell',
          min: 0,
          max: 100,
          unit: '%',
          series: [
            { key: 'lcv', label: 'LCV environmental', color: 'var(--color-chart-1)' },
            { key: 'heritage', label: 'Heritage conservative', color: 'var(--color-chart-2)' },
          ],
          items: closestRatings.map((m): DumbbellItem => {
            const dots = [
              { seriesKey: 'lcv', value: m.lcv, label: `${m.lcv}%` },
              {
                seriesKey: 'heritage',
                value: m.heritage,
                label: `${m.heritage}%`,
              },
            ];
            const span = computeDumbbellSpan(dots.map((d) => d.value));
            return {
              id: `live-sc-${m.bio}`,
              label: m.name,
              sublabel: m.seatLabel,
              dots,
              spreadLabel: `${span.spread}-pt total spread`,
              stafferNote: `bioguide_id ${m.bio} · ${lcvCard.scorecard_id} vs ${heritageCard.scorecard_id}`,
            };
          }),
        },
      },
    ],
    scorecardSectionTitle: 'Roll-call matching coverage',
    scorecards: topVerifiedCards,
  };
}

export async function loadScorecardsInsight(
  loaderCtx: CoreInsightLoaderContext
): Promise<InsightDashboard> {
  const [publishers, scorecards, ratings, links, comparisons, members] =
    await Promise.all([
      loaderCtx.read<ScorecardPublisherRow>('scorecard_publishers', [
        'publisher_id',
        'name',
        'abbreviation',
      ]),
      loaderCtx.read<ScorecardMetaRow>('scorecards', [
        'scorecard_id',
        'publisher_id',
        'publisher_name_text',
        'title',
        'congress_text',
        'year_text',
      ]),
      loaderCtx.read<ScorecardRatingRow>('scorecard_member_ratings', [
        'scorecard_id',
        'metric_id',
        'publisher_member_key',
        'value_number',
      ]),
      loaderCtx.read<ScorecardLinkRow>('scorecard_member_links', [
        'scorecard_id',
        'publisher_member_key',
        'bioguide_id',
        'resolution_status',
      ]),
      loaderCtx.read<ScorecardComparisonRow>('scorecard_action_comparisons', [
        'scorecard_id',
        'comparison_status',
        'vote_id',
      ]),
      loaderCtx.read<MemberRow>('members', [
        'bioguide_id',
        'roster',
        'name_official_full',
        'name_first',
        'name_last',
        'current_term_type',
        'current_term_state',
        'current_term_party',
        'current_term_district',
      ]),
    ]);
  return buildScorecardsInsight(
    loaderCtx.base,
    publishers,
    scorecards,
    ratings,
    links,
    comparisons,
    members,
    loaderCtx.ctx
  );
}
