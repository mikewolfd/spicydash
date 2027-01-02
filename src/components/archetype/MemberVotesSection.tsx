import { useLazyResource } from '../../hooks/useLazyResource';
import type { MemberVotesPayload } from '../../types/entities';
import { fetchMemberVotes } from '../../utils/multiCatalogClient';
import { SplitBar, type SplitBarSegment } from '../blocks/charts/SplitBar';
import { AsyncState } from '../ui/AsyncState';
import { Card } from '../ui/Card';
import { StatGrid } from '../ui/StatGrid';
import { StatTile } from '../ui/StatTile';
import { DossierEvidenceTable } from './DossierEvidenceTable';
import { GlossaryText } from '../ui/TermDef';

export const MEMBER_VOTES_SECTION_ID = 'member-votes';

function hasOtherVotes(
  { yes, no, missed }: NonNullable<MemberVotesPayload['positions']>,
  total: number
): boolean {
  return total > yes + no + missed;
}

function positionSegments(
  positions: NonNullable<MemberVotesPayload['positions']>,
  total: number
): SplitBarSegment[] {
  const { yes, no, missed } = positions;
  return [
    { label: 'Yes', value: yes, color: 'var(--color-chart-3)' },
    { label: 'No', value: no, color: 'var(--color-chart-2)' },
    { label: 'Missed', value: missed, color: 'var(--color-chart-axis)' },
    { label: 'Other', value: Math.max(0, total - yes - no - missed), color: 'var(--color-chart-5)' },
  ].map((part) => ({
    ...part,
    valueLabel: `${part.value.toLocaleString('en-US')} (${((part.value / total) * 100).toFixed(1)}%)`,
  }));
}

/** Mount with the member's ID as `key`, so another member starts a new load. */
export function MemberVotesSection({ bioguideId }: { bioguideId: string }) {
  const votes = useLazyResource(
    true,
    (_refresh, signal) => fetchMemberVotes(bioguideId, signal),
    'this voting record'
  );

  if (!votes.data?.table) {
    const isMalformed = Boolean(votes.data) && !votes.error;
    return (
      <div id={MEMBER_VOTES_SECTION_ID} className="scroll-mt-24">
        <AsyncState
          kind={votes.error || isMalformed ? 'failed' : votes.slow ? 'slow' : 'loading'}
          subject="this voting record"
          detail={votes.error ?? (isMalformed ? 'Could not read this voting record right now.' : undefined)}
          variant="card"
          rows={4}
          retryable={votes.retryable || isMalformed}
          onRetry={votes.error || isMalformed ? votes.retry : undefined}
        />
      </div>
    );
  }

  const { stats, positions, table } = votes.data;
  const safeStats = Array.isArray(stats) ? stats : [];
  const total = table.totalMatches ?? 0;
  return (
    <>
      {safeStats.length > 0 && (
        <section aria-label="Voting record in numbers">
          <StatGrid>
            {safeStats.map((st) => (
              <StatTile
                key={st.label}
                label={st.label}
                value={st.value}
                sublabel={st.plainNote}
                scopeNote={st.scopeNote}
              />
            ))}
          </StatGrid>
        </section>
      )}
      {positions && total > 0 && (
        <Card>
          <h2 className="font-editorial text-xl font-semibold text-ink">How they voted</h2>
          <p className="mt-1 max-w-prose text-sm text-ink-secondary">
            <GlossaryText text="Every roll call on file." />
            {hasOtherVotes(positions, total) &&
              ' “Other” is a vote of present, or for a named person such as a Speaker.'}
          </p>
          <div className="mt-4">
            <SplitBar segments={positionSegments(positions, total)} />
          </div>
        </Card>
      )}
      <DossierEvidenceTable tbl={table} />
    </>
  );
}
