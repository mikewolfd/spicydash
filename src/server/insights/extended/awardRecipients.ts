import type { DataTableSection } from '../../../types/visualizations.ts';
import type { InsightDashboard } from '../../../types/entities.ts';
import { asNumber as num, asString as str } from '../../../utils/civicPrimitives.ts';
import { formatUsdCompact } from '../../../utils/formatters.ts';
import { titleCaseOrg } from '../core/coreTypes.ts';
import { percentStat, shareOf, usdStat, type KeyedStat } from '../insightStats.ts';
import { makeBars, type ExtendedTableSlice } from './extendedHelpers.ts';

export const RECIPIENTS_TABLE_ID = 'award-recipients-nationwide';
const SOURCE_TABLE = 'usaspending_recipients';
const TABLE_ROWS = 15;
const TOP_GROUP = 10;

export interface AwardRecipient {
  /** USAspending's own profile ID, for the link only. */
  profileId: string;
  uei: string;
  name: string;
  total: number;
}

export interface AwardRecipientRanking {
  recipients: AwardRecipient[];
  total: number;
  topGroupTotal: number;
}

/** "HEALTH CARE SERVICES, CALIFORNIA DEPARTMENT OF" as "California Department of Health Care Services". */
function recipientName(raw: string): string {
  const inverted = raw.match(/^([^,]+),\s*(.+\s(?:OF|FOR))$/i);
  return titleCaseOrg(inverted ? `${inverted[2]} ${inverted[1]}` : raw);
}

/**
 * Ranks who received the most federal award money. USAspending lists a company as a
 * parent (P) and its subsidiaries as children (C), and the parent already includes them,
 * so only parents and recipients without a parent (R) are added. These are the same rows
 * as the records table on this page, so the two agree.
 */
export function rankAwardRecipients(rows: Record<string, unknown>[]): AwardRecipientRanking {
  const recipients = rows
    .filter((row) => ['P', 'R'].includes(str(row.recipient_level)))
    .map((row) => ({
      profileId: str(row.recipient_id),
      uei: str(row.uei),
      name: str(row.name) ? recipientName(str(row.name)) : 'Name not reported',
      total: num(row.total_award_amount),
    }))
    .sort((a, b) => b.total - a.total);
  const sum = (list: AwardRecipient[]) => list.reduce((total, r) => total + r.total, 0);
  return {
    recipients,
    total: sum(recipients),
    topGroupTotal: sum(recipients.slice(0, TOP_GROUP)),
  };
}

const topGroupShare = (ranking: AwardRecipientRanking): number =>
  shareOf(ranking.topGroupTotal, ranking.total) ?? 0;

export function awardRecipientsHeadline(ranking: AwardRecipientRanking): string {
  const [top] = ranking.recipients;
  return `${top.name} received ${formatUsdCompact(top.total)} in federal awards over the past 12 months, more than any other recipient`;
}

export function awardRecipientsTakeaways(ranking: AwardRecipientRanking): string[] {
  return [
    `The ${TOP_GROUP} largest recipients received ${Math.round(topGroupShare(ranking))}% of ${formatUsdCompact(ranking.total)} in federal awards over the past 12 months.`,
    'State agencies rank high because much federal money, such as Medicaid, reaches people through the states.',
  ];
}

export function awardRecipientStats(ranking: AwardRecipientRanking, asOf: string): KeyedStat[] {
  const period = `Past 12 months, catalog dated ${asOf}`;
  return [
    usdStat({
      key: 'all-awards',
      label: 'Federal awards, past 12 months',
      value: ranking.total,
      periodLabel: 'Past 12 months',
      plainNote: `Contracts, grants, loans and other aid, in ${ranking.recipients.length.toLocaleString('en-US')} recipient entries`,
      scopeNote: period,
      stafferNote: `${SOURCE_TABLE} · total_award_amount, levels P and R`,
      targetSectionId: RECIPIENTS_TABLE_ID,
    }),
    percentStat({
      key: 'top-recipients-share',
      label: `Share of the ${TOP_GROUP} largest recipients`,
      value: topGroupShare(ranking),
      periodLabel: 'Past 12 months',
      plainNote: `${formatUsdCompact(ranking.topGroupTotal)} of ${formatUsdCompact(ranking.total)}`,
      scopeNote: period,
      stafferNote: `${SOURCE_TABLE} · largest ${TOP_GROUP}`,
      targetSectionId: RECIPIENTS_TABLE_ID,
    }),
  ];
}

export function awardRecipientsChart(
  ranking: AwardRecipientRanking,
  asOf: string
): InsightDashboard['comparisonChart'] {
  return {
    id: 'award-recipients-chart',
    title: 'Who received the most in federal awards',
    subtitle: `Contracts, grants, loans and other aid over the past 12 months (catalog dated ${asOf}). A company's total includes its subsidiaries. Much federal money, such as Medicaid, goes to state agencies first.`,
    variant: 'horizontal',
    primarySeriesName: 'Federal awards',
    unit: 'usd',
    sourceTable: SOURCE_TABLE,
    points: makeBars(
      ranking.recipients.map((r) => ({
        label: r.name,
        value: r.total,
        valueLabel: formatUsdCompact(r.total),
      })),
      TOP_GROUP
    ),
  };
}

export function awardRecipientsTable(ranking: AwardRecipientRanking): DataTableSection {
  const top = ranking.recipients.slice(0, TABLE_ROWS);
  return {
    id: RECIPIENTS_TABLE_ID,
    title: 'Largest recipients of federal awards, all agencies',
    subtitle: `The ${top.length} largest of ${ranking.recipients.length.toLocaleString('en-US')} entries for the past 12 months. Subsidiaries are counted under their parent. Names are shown as registered, so a state's total can be listed under one of its offices.`,
    sourceTable: SOURCE_TABLE,
    totalMatches: ranking.recipients.length,
    columns: [
      { key: 'recipient', label: 'Recipient' },
      { key: 'uei', label: 'Federal ID (UEI)', mono: true, officialIdType: 'uei' },
      { key: 'share', label: 'Share of all awards', align: 'right', mono: true },
      { key: 'amount', label: 'Awards', align: 'right', mono: true },
    ],
    rows: top.map((r) => {
      const share = shareOf(r.total, ranking.total) ?? 0;
      return {
        id: `award-recipient-${r.profileId}`,
        cells: {
          recipient: r.name,
          uei: r.uei || 'Not reported',
          share: `${share.toFixed(1)}%`,
          amount: formatUsdCompact(r.total),
        },
        cellHrefs: {
          recipient: {
            url: `https://www.usaspending.gov/recipient/${encodeURIComponent(r.profileId)}/latest`,
            label: `See the awards to ${r.name} on USAspending.gov`,
            external: true,
          },
        },
        sortValues: { share, amount: r.total },
      };
    }),
  };
}

/** The recipient list, or null when a release carries none. */
export function readAwardRecipients(slice: ExtendedTableSlice): AwardRecipientRanking | null {
  const ranking = rankAwardRecipients(slice.rows);
  return ranking.recipients.length > 0 && ranking.total > 0 ? ranking : null;
}
