import { Building2, UserCheck } from 'lucide-react';
import { archetypeForNodeKind } from '../../../hooks/useConnectionTracer';
import type { GraphNeighborhoodAnalysis } from '../../../types/graph';
import { CivicLink } from '../../CivicLink';
import { AsyncState } from '../../ui/AsyncState';
import { CardWell } from '../../ui/Card';
import { StatusBadge } from '../../ui/StatusBadge';

interface TracerKeystonesTabProps {
  displayAnchor: string;
  analysis: GraphNeighborhoodAnalysis | null;
  analysisLoading: boolean;
  analysisSlow?: boolean;
  analysisError?: string | null;
  analysisRetryable?: boolean;
  onRetryAnalysis?: () => void;
}

export function TracerKeystonesTab({
  displayAnchor,
  analysis,
  analysisLoading,
  analysisSlow = false,
  analysisError = null,
  analysisRetryable = true,
  onRetryAnalysis,
}: TracerKeystonesTabProps) {
  return (
    <div className="mt-4">
      {analysisLoading && !analysis ? (
        <AsyncState
          kind={analysisSlow ? 'slow' : 'loading'}
          subject="key connectors"
          variant="cards"
          rows={2}
        />
      ) : analysisError ? (
        <AsyncState
          kind="failed"
          subject="key connectors"
          title="Could not load key connectors"
          detail={analysisError}
          retryable={analysisRetryable}
          onRetry={onRetryAnalysis}
          retryLabel="Retry"
          compact
        />
      ) : !analysis || analysis.keystoneBridges.length === 0 ? (
        <CardWell className="text-sm text-ink-secondary">
          No key connectors linking to multiple outside institutions were found in direct public records for {displayAnchor}.
        </CardWell>
      ) : (
        <>
          <p className="mb-3 text-xs text-ink-secondary">
            People and organizations directly linked to {displayAnchor} that also connect to the widest set of outside institutions.
          </p>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {analysis.keystoneBridges.map((kb) => {
              const isOrg = kb.node.kind.toLowerCase().includes('org');
              return (
                <CardWell
                  key={kb.node.id}
                  className="flex flex-col justify-between gap-2.5"
                >
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <span
                          className="flex h-6 w-6 shrink-0 items-center justify-center rounded-sm border border-line bg-card text-ink-secondary"
                          aria-hidden="true"
                        >
                          {isOrg ? (
                            <Building2 className="h-4 w-4" />
                          ) : (
                            <UserCheck className="h-4 w-4" />
                          )}
                        </span>
                        <div className="min-w-0">
                          <CivicLink
                            text={kb.node.label}
                            explicitArchetype={archetypeForNodeKind(
                              kb.node.kind,
                              { label: kb.node.label, rel: kb.roleAtAnchor }
                            )}
                            explicitKey={kb.node.id}
                            className="text-sm font-semibold text-ink leading-snug block"
                          />
                          <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-ink-secondary">
                            <span>{kb.roleAtAnchor}</span>
                            {kb.crossDomain && (
                              <StatusBadge tone="warn">Cross-sector</StatusBadge>
                            )}
                          </div>
                        </div>
                      </div>

                      <StatusBadge tone="ok" className="shrink-0">
                        <span className="font-mono tabular-nums">
                          +{kb.outsideReachCount}
                        </span>{' '}
                        outside
                      </StatusBadge>
                    </div>

                    {kb.topConnections.length > 0 && (
                      <div className="mt-2.5 border-t border-line-subtle pt-2">
                        <div className="text-xs font-medium text-ink-muted mb-1">
                          Also linked to:
                        </div>
                        <ul className="space-y-1">
                          {kb.topConnections.map((conn) => (
                            <li
                              key={conn.id}
                              className="flex items-baseline justify-between gap-2 text-xs"
                            >
                              <CivicLink
                                text={conn.label}
                                explicitArchetype={archetypeForNodeKind(
                                  conn.kind,
                                  { label: conn.label, rel: conn.relationshipLabel }
                                )}
                                explicitKey={conn.id}
                                className="font-medium text-ink leading-snug"
                              />
                              <span className="shrink-0 text-xs text-ink-muted">
                                {conn.relationshipLabel}
                              </span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </div>
                </CardWell>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
}
