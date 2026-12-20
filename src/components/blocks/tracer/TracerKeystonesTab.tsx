import { Building2, UserCheck } from 'lucide-react';
import { archetypeForNodeKind } from '../../../hooks/useConnectionTracer';
import type { GraphNeighborhoodAnalysis } from '../../../types/graph';
import { CivicLink } from '../../CivicLink';

interface TracerKeystonesTabProps {
  displayAnchor: string;
  analysis: GraphNeighborhoodAnalysis | null;
  analysisLoading: boolean;
}

export function TracerKeystonesTab({
  displayAnchor,
  analysis,
  analysisLoading,
}: TracerKeystonesTabProps) {
  return (
    <div className="mt-4">
      {analysisLoading && !analysis ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {[0, 1].map((i) => (
            <div
              key={i}
              className="h-28 rounded-lg border border-[#edf1eb] bg-[#f8faf7] animate-pulse"
            />
          ))}
        </div>
      ) : !analysis || analysis.keystoneBridges.length === 0 ? (
        <div className="rounded-lg border border-[#e4eae1] bg-[#fcfcf7] px-4 py-4 text-xs text-[#4f6055]">
          No multi-institution keystone connectors were found in direct
          public-record connections for {displayAnchor}.
        </div>
      ) : (
        <>
          <p className="mb-3 text-xs text-[#4f6055]">
            Direct ties of {displayAnchor} that bridge into the widest set of
            outside institutions.
          </p>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {analysis.keystoneBridges.map((kb) => {
              const isOrg = kb.node.kind.toLowerCase().includes('org');
              return (
                <div
                  key={kb.node.id}
                  className="rounded-lg border border-[#e4eae1] bg-[#fcfcf7] p-3.5 flex flex-col justify-between gap-2.5"
                >
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <span
                          className={`flex h-6 w-6 shrink-0 items-center justify-center rounded border ${
                            isOrg
                              ? 'border-[#e7c8b7] bg-[#fbf0ea] text-[#964724]'
                              : 'border-[#bdd9dc] bg-[#e8f4f5] text-[#1d5c66]'
                          }`}
                          aria-hidden="true"
                        >
                          {isOrg ? (
                            <Building2 className="h-3.5 w-3.5" />
                          ) : (
                            <UserCheck className="h-3.5 w-3.5" />
                          )}
                        </span>
                        <div className="min-w-0">
                          <CivicLink
                            text={kb.node.label}
                            explicitArchetype={archetypeForNodeKind(
                              kb.node.kind
                            )}
                            explicitKey={kb.node.id}
                            className="text-sm font-semibold text-[#1a211d] truncate block"
                          />
                          <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-[#4f6055]">
                            <span>{kb.roleAtAnchor}</span>
                            {kb.crossDomain && (
                              <span className="rounded border border-[#e4cda5] bg-[#fdf6ea] px-1.5 py-0.2 text-[10px] font-medium text-[#7a4b12]">
                                Cross-sector
                              </span>
                            )}
                          </div>
                        </div>
                      </div>

                      <span className="shrink-0 rounded-md border border-[#cde0d3] bg-[#edf5ef] px-2 py-0.5 font-mono text-[11px] font-semibold text-[#1d4c30] tabular-nums">
                        +{kb.outsideReachCount} outside
                      </span>
                    </div>

                    {kb.topConnections.length > 0 && (
                      <div className="mt-2.5 border-t border-[#e8eee5] pt-2">
                        <div className="text-[11px] font-medium text-muted mb-1">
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
                                  conn.kind
                                )}
                                explicitKey={conn.id}
                                className="font-medium text-[#1a211d] truncate"
                              />
                              <span className="shrink-0 text-[11px] text-[#596a5f]">
                                {conn.relationshipLabel}
                              </span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
}
