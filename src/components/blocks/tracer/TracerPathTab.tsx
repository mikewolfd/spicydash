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
import { AsyncState } from '../../ui/AsyncState';
import { Button } from '../../ui/Button';
import { CardWell } from '../../ui/Card';
import { SelectField } from '../../ui/ControlRow';
import { StatusBadge } from '../../ui/StatusBadge';
import { TracerNodeAutocomplete } from './TracerNodeAutocomplete';

interface TracerPathTabProps {
  isAnchored: boolean;
  anchorKey?: string;
  fromValue: string;
  toValue: string;
  maxHops: number;
  loading: boolean;
  slow?: boolean;
  result: GraphPathResult | null;
  error: string | null;
  errorRetryable?: boolean;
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
    return <span className="font-semibold text-ink">{node.label}</span>;
  }
  return (
    <CivicLink
      text={node.label}
      explicitArchetype={archetypeForNodeKind(node.kind, { label: node.label })}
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
  slow = false,
  result,
  error,
  errorRetryable = true,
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
              label="First person or organization"
              value={fromValue}
              placeholder="Pick or type a person, agency, or organization…"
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
                ? 'Target person, company, agency, or committee'
                : 'Second person or organization'
            }
            value={toValue}
            placeholder="Type to pick a person or organization…"
            onChangeText={onToTextChange}
            onSelectNode={onSelectToNode}
          />
        </div>

        <div className="md:col-span-2">
          <label
            htmlFor="conn-hops-select"
            className="block text-xs font-semibold text-ink-secondary mb-1"
          >
            Max steps
          </label>
          <SelectField
            id="conn-hops-select"
            value={maxHops}
            onChange={(e) => onMaxHopsChange(Number(e.target.value))}
            className="w-full"
          >
            <option value={2}>Up to 2 steps</option>
            <option value={3}>Up to 3 steps</option>
            <option value={4}>Up to 4 steps</option>
          </SelectField>
        </div>

        <div className={isAnchored ? 'md:col-span-3' : 'md:col-span-2'}>
          <Button
            type="submit"
            variant="secondary"
            disabled={
              loading || !toValue.trim() || (!isAnchored && !fromValue.trim())
            }
            className="w-full"
          >
            <GitBranch className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{loading ? 'Tracing…' : 'Find connection'}</span>
          </Button>
        </div>
      </form>

      {isAnchored && quickTargets.length > 0 && (
        <div className="mt-3 flex flex-wrap items-center gap-2 text-xs text-ink-secondary">
          <span className="text-ink-muted">Top targets:</span>
          {quickTargets.map((target) => (
            <Button
              key={target.id}
              variant="secondary"
              size="compact"
              onClick={() => onPickQuickTarget(target)}
            >
              {target.label}
            </Button>
          ))}
        </div>
      )}

      {!isAnchored && summary?.demoPathPair && (
        <div className="mt-3 flex flex-wrap items-center gap-2 text-xs text-ink-secondary">
          <span>Try a verified live pair:</span>
          <button
            type="button"
            onClick={onPickDemoPair}
            className="min-h-11 sm:min-h-6 inline-flex items-center font-semibold text-link hover:underline cursor-pointer"
          >
            {summary.demoPathPair.from.label} → {summary.demoPathPair.to.label}
          </button>
        </div>
      )}

      {slow && !error && (
        <div className="mt-3">
          <AsyncState kind="slow" subject="this connection path" variant="rows" rows={2} />
        </div>
      )}

      {error && (
        <div className="mt-3">
          <AsyncState
            kind="failed"
            subject="this connection path"
            title="Could not trace this connection"
            detail={error}
            retryable={errorRetryable}
            onRetry={() => onRunTrace()}
            retryLabel="Try again"
            compact
          />
        </div>
      )}

      {result && (
        <div className="mt-4 border-t border-line-subtle pt-4">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span
              className={`font-semibold ${
                result.found ? 'text-ok-ink' : 'text-err-ink'
              }`}
            >
              {result.found
                ? `Connected in ${result.hopCount} step${result.hopCount === 1 ? '' : 's'}`
                : 'No connection found within the step limit'}
            </span>
            <span className="text-ink-secondary">{result.note}</span>
          </div>

          {chain && (
            <CardWell className="mt-3">
              <div
                role="list"
                aria-label="Connection chain"
                className="flex flex-wrap items-center gap-x-2 gap-y-2 text-sm"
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
                      <StatusBadge tone="ok" title={relationTitle}>
                        {!isForward && <span aria-hidden="true">←</span>}
                        <span>{relLabel}</span>
                        {isForward && <span aria-hidden="true">→</span>}
                      </StatusBadge>
                      {hop.edge.conflict && (
                        <StatusBadge tone="info">Source disagreement</StatusBadge>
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
                <p className="mt-2 text-xs leading-relaxed text-ink-secondary">
                  {uniqueRoleDetails.join(' · ')}
                </p>
              )}
            </CardWell>
          )}
        </div>
      )}
    </div>
  );
}
