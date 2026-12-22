import { useLazyResource } from '../../hooks/useLazyResource';
import { fetchMemberVotes } from '../../utils/multiCatalogClient';
import { AsyncState } from '../ui/AsyncState';
import { StatGrid } from '../ui/StatGrid';
import { StatTile } from '../ui/StatTile';
import { DossierEvidenceTable } from './DossierEvidenceTable';

export const MEMBER_VOTES_SECTION_ID = 'member-votes';

/** Mount with the member's ID as `key`, so another member starts a new load. */
export function MemberVotesSection({ bioguideId }: { bioguideId: string }) {
  const votes = useLazyResource(
    true,
    (_refresh, signal) => fetchMemberVotes(bioguideId, signal),
    'this voting record'
  );

  if (!votes.data) {
    return (
      <div id={MEMBER_VOTES_SECTION_ID} className="scroll-mt-24">
        <AsyncState
          kind={votes.error ? 'failed' : votes.slow ? 'slow' : 'loading'}
          subject="this voting record"
          detail={votes.error ?? undefined}
          variant="card"
          rows={4}
          retryable={votes.retryable}
          onRetry={votes.error ? votes.retry : undefined}
        />
      </div>
    );
  }

  const { stats, table } = votes.data;
  return (
    <>
      {stats.length > 0 && (
        <section aria-label="Voting record in numbers">
          <StatGrid>
            {stats.map((st) => (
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
      <DossierEvidenceTable tbl={table} />
    </>
  );
}
