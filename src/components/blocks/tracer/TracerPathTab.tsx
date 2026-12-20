import { Fragment } from 'react';
import { GitBranch } from 'lucide-react';
import { archetypeForNodeKind } from '../../../hooks/useConnectionTracer';
import type {
  GraphNodeSummary,
  GraphPathResult,
} from '../../../types/graph';
import { formatRelationshipLabel } from '../../../utils/formatters';
import { buildOrderedPathChain } from '../../../utils/graphKernel';
import type { GraphSummaryResponse } from '../../../utils/multiCatalogClient';
import { CivicLink } from '../../CivicLink';
import { TracerNodeAutocomplete } from './TracerNodeAutocomplete';

interface TracerPathTabProps {
  isAnchored: boolean;
  anchorKey?: string;
  fromValue: string;
  toValue: string;
  maxHops: number;
  loading: boolean;
  result: GraphPathResult | null;
  error: string | null;
  summary: GraphSummaryResponse | null;
  quickTargets: GraphNodeSummary[];
  onFromTextChange: (text: string) => void;
  onSelectFromNode: (node: GraphNodeSummary) => void;
  onToTextChange: (text: string) => void;
  onSelectToNode: (node: GraphNodeSummary) => void;
  onMaxHopsChange: (hops: number) => void;
  onRunTrace: (overrideFrom?: string, overrideTo?: string) => void;
  onPickQuickTarget: (target: GraphNodeSummary) => void;
  onPickDemoPair: () => void;
}

function renderChainNode(
  node: { id: string; label: string; kind: string },
  isCurrentAnchor: boolean
) {
  if (isCurrentAnchor) {
    return <span className="font-semibold text-[#1a211d]">{node.label}</span>;
  }
  return (
    <CivicLink
      text={node.label}
      explicitArchetype={archetypeForNodeKind(node.kind)}
      explicitKey={node.id}
      className="font-semibold"
    />
  );
}

export function TracerPathTab({
  isAnchored,
  anchorKey,
  fromValue,
  toValue,
  maxHops,
  loading,
  result,
  error,
  summary,
  quickTargets,
  onFromTextChange,
  onSelectFromNode,
  onToTextChange,
  onSelectToNode,
  onMaxHopsChange,
  onRunTrace,
  onPickQuickTarget,
  onPickDemoPair,
}: TracerPathTabProps) {
  const chain = result ? buildOrderedPathChain(result) : null;
  const roleDetails = chain
    ? chain.hops
        .map((h) => h.edge.roleDetail?.trim())
        .filter((d): d is string => Boolean(d))
    : [];
  const uniqueRoleDetails = roleDetails.filter((detail, i) => {
    const lower = detail.toLowerCase();
    return !roleDetails.some(
      (other, j) =>
        i !== j &&
        other.length >= detail.length &&
        other.toLowerCase().includes(lower) &&
        (other.length > detail.length || j < i)
    );
  });

  return (
    <div className="mt-4">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          onRunTrace();
        }}
        className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end"
      >
        {!isAnchored && (
          <div className="md:col-span-4">
            <TracerNodeAutocomplete
              id="conn-from-input"
              label="First Person or Organization"
              value={fromValue}
              placeholder="Pick or type a person, agency, or org..."
              onChangeText={onFromTextChange}
              onSelectNode={onSelectFromNode}
            />
          </div>
        )}

        <div className={isAnchored ? 'md:col-span-7' : 'md:col-span-4'}>
          <TracerNodeAutocomplete
            id="conn-to-input"
            label={
              isAnchored
                ? 'Target Person, Company, Agency, or Committee'
                : 'Second Person or Organization'
            }
            value={toValue}
            placeholder="Type to pick from indexed entities..."
            onChangeText={onToTextChange}
            onSelectNode={onSelectToNode}
          />
        </div>

        <div className="md:col-span-2">
          <label
            htmlFor="conn-hops-select"
            className="block text-xs font-semibold text-[#3a4a40] mb-1"
          >
            Max Steps
          </label>
          <select
            id="conn-hops-select"
            value={maxHops}
            onChange={(e) => onMaxHopsChange(Number(e.target.value))}
            className="w-full rounded-md border border-input-border bg-[#fcfcf7] px-3 py-2 text-sm text-[#1a211d] focus:border-[#245c3a] focus:outline-none"
          >
            <option value={2}>Up to 2 steps</option>
            <option value={3}>Up to 3 steps</option>
            <option value={4}>Up to 4 steps</option>
          </select>
        </div>

        <div className={isAnchored ? 'md:col-span-3' : 'md:col-span-2'}>
          <button
            type="submit"
            disabled={
              loading || !toValue.trim() || (!isAnchored && !fromValue.trim())
            }
            className="w-full inline-flex items-center justify-center gap-1.5 rounded-md bg-[#245c3a] px-4 py-2 text-sm font-semibold text-white whitespace-nowrap hover:bg-[#1b472c] disabled:opacity-55 cursor-pointer"
          >
            <GitBranch className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{loading ? 'Tracing...' : 'Find Connection'}</span>
          </button>
        </div>
      </form>

      {isAnchored && quickTargets.length > 0 && (
        <div className="mt-3 flex flex-wrap items-center gap-2 text-xs text-[#4f6055]">
          <span className="text-muted">Top targets:</span>
          {quickTargets.map((target) => (
            <button
              key={target.id}
              type="button"
              onClick={() => onPickQuickTarget(target)}
              className="rounded-md border border-[#dfe5dc] bg-[#f3f6f1] px-2.5 py-1 text-xs font-medium text-[#1d4c30] transition-colors hover:border-[#245c3a] hover:bg-[#e9f1ea] cursor-pointer"
            >
              {target.label}
            </button>
          ))}
        </div>
      )}

      {!isAnchored && summary?.demoPathPair && (
        <div className="mt-3 flex flex-wrap items-center gap-2 text-xs text-[#4f6055]">
          <span>Try a verified live pair:</span>
          <button
            type="button"
            onClick={onPickDemoPair}
            className="font-semibold text-[#245c3a] hover:underline cursor-pointer"
          >
            {summary.demoPathPair.from.label} → {summary.demoPathPair.to.label}
          </button>
        </div>
      )}

      {error && (
        <p className="mt-3 text-xs font-medium text-[#8c3b23]">{error}</p>
      )}

      {result && (
        <div className="mt-4 border-t border-[#edf1eb] pt-4">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span
              className={`font-semibold ${
                result.found ? 'text-[#245c3a]' : 'text-[#8c3b23]'
              }`}
            >
              {result.found
                ? `Connected in ${result.hopCount} step${result.hopCount === 1 ? '' : 's'}`
                : 'No connection found within the step limit'}
            </span>
            <span className="text-[#4f6055]">{result.note}</span>
          </div>

          {chain && (
            <div className="mt-3 rounded-lg border border-[#e4eae1] bg-[#fcfcf7] px-3.5 py-3">
              <div
                role="list"
                aria-label="Connection chain"
                className="flex flex-wrap items-center gap-x-2 gap-y-2 text-xs sm:text-sm"
              >
                <span role="listitem">
                  {renderChainNode(
                    chain.startNode,
                    Boolean(
                      isAnchored &&
                        anchorKey &&
                        chain.startNode.id.toLowerCase() ===
                          anchorKey.toLowerCase()
                    )
                  )}
                </span>

                {chain.hops.map((hop, idx) => {
                  const relLabel = formatRelationshipLabel(
                    hop.edge.relationshipType
                  );
                  const isForward = hop.direction === 'forward';
                  const relationTitle = `${hop.edge.subjectLabel} · ${relLabel} · ${hop.edge.objectLabel}`;
                  return (
                    <Fragment key={`${hop.edge.key}-${idx}`}>
                      <span
                        title={relationTitle}
                        className="inline-flex items-center gap-1 rounded bg-[#e9f1ea] px-2 py-0.5 text-xs font-medium text-[#245c3a]"
                      >
                        {!isForward && <span aria-hidden="true">←</span>}
                        <span>{relLabel}</span>
                        {isForward && <span aria-hidden="true">→</span>}
                      </span>
                      {hop.edge.conflict && (
                        <span className="text-xs font-semibold text-[#8c3b23]">
                          (Conflict flagged)
                        </span>
                      )}
                      <span role="listitem">
                        {renderChainNode(
                          hop.nextNode,
                          Boolean(
                            isAnchored &&
                              anchorKey &&
                              hop.nextNode.id.toLowerCase() ===
                                anchorKey.toLowerCase()
                          )
                        )}
                      </span>
                    </Fragment>
                  );
                })}
              </div>

              {uniqueRoleDetails.length > 0 && (
                <p className="mt-2 text-xs leading-relaxed text-[#4f6055] line-clamp-2">
                  {uniqueRoleDetails.join(' · ')}
                </p>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
