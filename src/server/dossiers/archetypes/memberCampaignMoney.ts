import type { CoverageState } from '../../../types/coverage.ts';
import type { DataTableSection, KeyStat } from '../../../types/visualizations.ts';
import { asString as s, formatIsoDate } from '../../../utils/civicPrimitives.ts';
import { normalizeDisplayName } from '../../../utils/displayNormalization.ts';
import { formatUsdCompact } from '../../../utils/formatters.ts';
import { fmtReportedUsd, reportedAmounts } from '../../reportedText.ts';
import type { RawDossierRow } from '../dossierHelpers.ts';
import { sumReported } from '../reportedValues.ts';

export interface MemberCampaignMoney {
  tables: DataTableSection[];
  stats: KeyStat[];
  candidateRows?: RawDossierRow[];
}

/** The main campaign committees a candidate has named, by FEC committee ID. */
export function principalCommitteeIds(candidateRows: RawDossierRow[]): string[] {
  return [...new Set(candidateRows.map((r) => s(r.principal_committee_id).toUpperCase()).filter((id) => /^C\d{8}$/.test(id)))];
}

/**
 * What the member's own campaign committees reported. The totals leave out leadership PACs and
 * joint committees, whose money can pass on to other candidates.
 */
export function buildMemberCampaignMoney(
  profileRows: RawDossierRow[],
  coverage: CoverageState
): MemberCampaignMoney {
  const rows = profileRows
    .filter((r) => /committee/i.test(s(r.entity_kind)) || !s(r.entity_kind))
    .sort((a, b) => s(b.source_cycle).localeCompare(s(a.source_cycle)));
  if (rows.length === 0) return { tables: [], stats: [] };
  const newestCycle = s(rows[0].source_cycle);
  const newest = rows.filter((r) => s(r.source_cycle) === newestCycle);
  const raised = sumReported(newest, ['receipts']);
  const through = newest.map((r) => formatIsoDate(r.period_end)).sort().at(-1);
  return {
    tables: [
      {
        id: 'member-campaign-money',
        title: 'Campaign money',
        subtitle: 'What the member’s main campaign committee told the Federal Election Commission (FEC). Leadership PACs and joint fundraising are not included. Separate from the Official Congressional Record.',
        scopeNote: 'Excludes memo entries (MEMO_CD=‘X’) to avoid double-counting earmarked or pass-through amounts. 52 U.S.C. § 30111(a)(4) prohibits commercial or solicitation use of contributor records.',
        sourceTable: 'fec_financial_profiles',
        coverage: { state: 'complete', count: rows.length },
        columns: [
          { key: 'committee', label: 'Committee' },
          { key: 'cycle', label: 'Election cycle', mono: true },
          { key: 'raised', label: 'Raised', align: 'right', mono: true },
          { key: 'spent', label: 'Spent', align: 'right', mono: true },
          { key: 'cash', label: 'Cash on hand', align: 'right', mono: true },
          { key: 'through', label: 'Reported through', mono: true },
        ],
        rows: rows.map((r) => ({
          id: `campaign-${s(r.entity_id)}-${s(r.source_cycle)}`,
          cells: {
            committee: normalizeDisplayName(s(r.entity_name)) || s(r.entity_id),
            cycle: s(r.source_cycle) || 'Not reported',
            raised: fmtReportedUsd(r.receipts),
            spent: fmtReportedUsd(r.disbursements),
            cash: fmtReportedUsd(r.cash_on_hand),
            through: formatIsoDate(r.period_end) || 'Not reported',
          },
          sortValues: reportedAmounts({ raised: r.receipts, spent: r.disbursements, cash: r.cash_on_hand }),
          cellDestinations: {
            committee: { kind: 'archetype', archetype: 'pac-committee', key: s(r.entity_id) },
          },
        })),
      },
    ],
    stats:
      raised === null
        ? []
        : [
            {
              label: 'Campaign money raised',
              value: formatUsdCompact(raised),
              numericValue: raised,
              unitKind: 'usd',
              coverage,
              scopeNote: `${newestCycle} election cycle${through ? `, reported through ${through}` : ''}`,
              targetSectionId: 'member-campaign-money',
              plainNote: 'Raised by the member’s main campaign committee.',
              stafferNote: 'fec_financial_profiles by principal_committee_id from fec_candidate_history.',
            },
          ],
  };
}
