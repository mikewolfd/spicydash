import type { ComparisonPoint, DataTableRow } from '../../../types/visualizations.ts';
import type { InsightDashboard } from '../../../types/entities.ts';
import { formatIsoDate, truncateText } from '../../../utils/civicPrimitives.ts';
import { formatReadableDate } from '../../../utils/homepageFormatting.ts';
import {
  appearanceKey,
  lobbyistKey,
  witnessMeasures,
} from '../../dashboardSources.ts';
import { getWitnessAppearanceDecisions } from '../../graph/graphStore.ts';
import { takeawayList } from '../findings.ts';
import {
  type CoreInsightLoaderContext,
  type LiveBuildContext,
  type PersonIdentityDecisionRow,
} from './coreTypes.ts';

export function buildRevolvingDoorInsight(
  base: InsightDashboard,
  identityDecisions: PersonIdentityDecisionRow[],
  ctx: LiveBuildContext
): InsightDashboard {
  const { accepted, distinctWitnessCount, distinctLobbyistCount } =
    witnessMeasures(identityDecisions);
  if (accepted.length === 0) return base;

  let maxAsOfIso = '';
  const byOrg = new Map<
    string,
    { decisions: number; witnesses: Set<string>; lobbyists: Set<string> }
  >();
  for (const r of accepted) {
    const wk = appearanceKey(r);
    const lid = lobbyistKey(r);
    const rawAsOf = formatIsoDate(r.as_of ?? r.decided_at);
    if (rawAsOf && rawAsOf > maxAsOfIso) maxAsOfIso = rawAsOf;

    const org = String(r.witness_org ?? r.stated_org ?? '').trim();
    if (!org) continue;
    const cleanOrg = org
      .replace(/,\s*Washington,?\s*D\.?C\.?$/i, '')
      .replace(/:\s*$/, '')
      .trim();
    if (!cleanOrg) continue;
    const cur = byOrg.get(cleanOrg) ?? {
      decisions: 0,
      witnesses: new Set<string>(),
      lobbyists: new Set<string>(),
    };
    cur.decisions += 1;
    if (wk) cur.witnesses.add(wk);
    if (lid) cur.lobbyists.add(lid);
    byOrg.set(cleanOrg, cur);
  }

  const acceptedDecisionsCount = accepted.length;
  const asOfDateLabel = maxAsOfIso ? formatReadableDate(maxAsOfIso) : ctx.updatedDate;
  const topOrgs = [...byOrg.entries()]
    .sort((a, b) => b[1].decisions - a[1].decisions)
    .slice(0, 6);

  const topOrg = topOrgs[0];

  const chartPoints: ComparisonPoint[] = topOrgs.map(([org, info]) => ({
    label: truncateText(org, 44, '…'),
    meta: `${info.witnesses.size} hearing ${info.witnesses.size === 1 ? 'appearance' : 'appearances'} · ${info.lobbyists.size} lobbyist${info.lobbyists.size === 1 ? '' : 's'}`,
    primaryValue: info.decisions,
    primaryLabel: `${info.decisions.toLocaleString('en-US')} ${info.decisions === 1 ? 'match' : 'matches'}`,
    note: `Verified matches between congressional hearing witnesses and registered lobbyists for ${truncateText(org, 50, '…')}.`,
  }));

  const recentMatches = [...accepted]
    .filter((r) => Boolean(r.witness_name || r.stated_name || r.witness_key_current))
    .sort((a, b) =>
      formatIsoDate(b.as_of ?? b.decided_at).localeCompare(
        formatIsoDate(a.as_of ?? a.decided_at)
      )
    )
    .slice(0, 8);

  const matchRows: DataTableRow[] = recentMatches.map((r, idx) => {
    const displayName =
      String(r.witness_name ?? r.stated_name ?? '').trim() ||
      String(r.witness_key_current ?? r.witness_key ?? 'Witness record').trim();
    const displayOrg =
      String(r.witness_org ?? r.stated_org ?? '').trim() ||
      'Not listed in witness roster';
    const chamberStr = r.chamber
      ? `${String(r.chamber).charAt(0).toUpperCase()}${String(r.chamber).slice(1).toLowerCase()} hearing`
      : String(r.role ?? 'Hearing witness → LDA lobbyist').replace(/_/g, ' ');
    const lid = lobbyistKey(r) ?? '';
    const pkg = String(r.witness_package_id ?? '').trim();
    return {
      id: `live-wad-${idx}`,
      cells: {
        person: displayName,
        org: displayOrg,
        role: chamberStr,
        verified: lid || 'Not listed',
      },
      cellHrefs: pkg
        ? {
            person: {
              url: `https://www.govinfo.gov/app/details/${encodeURIComponent(pkg)}`,
              label: `Open hearing ${pkg} on GovInfo`,
              external: true,
            },
          }
        : undefined,
      sortValues: { verified: lid },
      stafferNote: `spicyentities.witness_appearance_decisions · witness_key_current ${r.witness_key_current ?? r.witness_key ?? 'N/A'} · lda_lobbyist_id ${lid || 'N/A'}`,
    };
  });

  const asOfSuffix = asOfDateLabel ? ` (as of ${asOfDateLabel})` : '';

  return {
    ...base,
    title: 'Hearing witnesses matched to registered lobbyists',
    dataSource: 'live',
    releaseId: ctx.releaseId,
    updatedDate: asOfDateLabel,
    cardHeadline: `${acceptedDecisionsCount.toLocaleString('en-US')} accepted matches between hearing witnesses and lobbyists`,
    cardSummary: `${acceptedDecisionsCount.toLocaleString('en-US')} accepted matches link ${distinctWitnessCount.toLocaleString('en-US')} hearing appearances to ${distinctLobbyistCount.toLocaleString('en-US')} registered ${distinctLobbyistCount === 1 ? 'lobbyist' : 'lobbyists'}${asOfSuffix}.`,
    plainSummary:
      'Connects people who testified before Congress to registered Senate lobbyists. Only matches marked accepted in the source are counted.',
    whyItMatters: '',
    takeaways: takeawayList(
      topOrg &&
        `${topOrg[0]} has the most accepted matches between hearing witnesses and registered lobbyists: ${topOrg[1].decisions.toLocaleString('en-US')}${asOfSuffix}.`,
      `The matches link ${distinctWitnessCount.toLocaleString('en-US')} hearing ${distinctWitnessCount === 1 ? 'appearance' : 'appearances'} to ${distinctLobbyistCount.toLocaleString('en-US')} registered ${distinctLobbyistCount === 1 ? 'lobbyist' : 'lobbyists'}. One person can appear more than once.`
    ),
    stats: [
      {
        label: 'Accepted match decisions',
        value: acceptedDecisionsCount.toLocaleString('en-US'),
        numericValue: acceptedDecisionsCount,
        unitKind: 'count',
        scopeNote: asOfDateLabel
          ? `As of ${asOfDateLabel}`
          : 'Confirmed match decisions',
        plainNote: `${distinctWitnessCount.toLocaleString('en-US')} witness appearances and ${distinctLobbyistCount.toLocaleString('en-US')} distinct LDA lobbyists (reported separately)`,
        stafferNote:
          "spicyentities.witness_appearance_decisions · decision='accepted'",
        targetSectionId:
          matchRows.length > 0 ? 'live-revolving-matches' : undefined,
      },
      {
        label: 'Witness appearances',
        value: distinctWitnessCount.toLocaleString('en-US'),
        numericValue: distinctWitnessCount,
        unitKind: 'count',
        scopeNote:
          'Distinct hearing appearances (one person can appear multiple times)',
        plainNote: `Matched to ${distinctLobbyistCount.toLocaleString('en-US')} unique Senate LDA lobbyists`,
        stafferNote:
          'COUNT(DISTINCT witness_key_current) · COUNT(DISTINCT lda_lobbyist_id)',
        targetSectionId:
          matchRows.length > 0 ? 'live-revolving-matches' : undefined,
      },
    ],
    comparisonChart: {
      id: 'revolving-door-orgs-live',
      title: 'Organizations with the most lobbyist matches among their witnesses',
      subtitle: `Accepted matches between hearing witnesses and registered lobbyists${asOfSuffix}. One appearance can have several matches.`,
      primarySeriesName: 'Accepted matches',
      unit: 'count',
      sourceTable: 'spicyentities.witness-appearance-decisions',
      points: chartPoints,
    },
    tables: [
      {
        id: 'live-revolving-matches',
        title: 'Accepted hearing witness-to-lobbyist decisions',
        subtitle: `Accepted matches between hearing appearances and registered lobbyist records${asOfSuffix}.`,
        scopeNote: `${acceptedDecisionsCount.toLocaleString('en-US')} accepted decisions · ${distinctWitnessCount.toLocaleString('en-US')} witness appearances · ${distinctLobbyistCount.toLocaleString('en-US')} distinct LDA lobbyists`,
        sourceTable: 'spicyentities.witness-appearance-decisions',
        columns: [
          { key: 'person', label: 'Hearing witness' },
          { key: 'org', label: 'Stated organization' },
          { key: 'role', label: 'Chamber or context' },
          {
            key: 'verified',
            label: 'LDA lobbyist ID',
            align: 'right',
            mono: true,
          },
        ],
        rows: matchRows,
      },
    ],
  };
}

export async function loadRevolvingDoorInsight(
  loaderCtx: CoreInsightLoaderContext
): Promise<InsightDashboard> {
  loaderCtx.sources.add(
    'spicyentities.witness-appearance-decisions',
    'Witness and lobbyist match decisions'
  );
  loaderCtx.sources.add(
    'congressional-tech.witnesses',
    'Appearance records and hearing identifiers'
  );
  const witnessData = await getWitnessAppearanceDecisions();
  return buildRevolvingDoorInsight(loaderCtx.base, witnessData.rows, {
    ...loaderCtx.ctx,
    updatedDate: witnessData.asOfDate || loaderCtx.ctx.updatedDate,
  });
}
