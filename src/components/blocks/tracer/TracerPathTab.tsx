import { useState } from 'react';
import { GitBranch } from 'lucide-react';
import type {
  GraphNodeSummary,
  GraphPathResult,
} from '../../../types/graph';
import { formatRelationshipLabel } from '../../../utils/formatters';
import { buildOrderedPathChain } from '../../../utils/graphKernel';
import type { GraphSummaryResponse } from '../../../utils/multiCatalogClient';
import { AsyncState } from '../../ui/AsyncState';
import { Button } from '../../ui/Button';
import { CardWell } from '../../ui/Card';
import { SelectField } from '../../ui/ControlRow';
import { PathControls, type PathLimits } from '../../entities/PathControls';
import { ReceiptChain } from '../../entities/ReceiptChain';
import { TracerNodeAutocomplete } from './TracerNodeAutocomplete';
import {
  TracerNodeLink,
  type NodeDestinations,
} from './TracerNodeLink';

interface TracerPathTabProps {
  isAnchored: boolean;
  anchorKey?: string;
  fromValue: string;
  toValue: string;
  maxHops: number;
  limits?: PathLimits;
  onLimitsChange?: (value: PathLimits) => void;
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
  isCurrentAnchor: boolean,
  destinations: NodeDestinations | undefined
) {
  if (isCurrentAnchor) {
    return <span className="font-semibold text-ink">{node.label}</span>;
  }
  return (
    <TracerNodeLink node={node} destinations={destinations} className="font-semibold" />
  );
}

/**
 * The answer to show, or none: an earlier answer must not stay under a new error,
 * during a new search, or once the reader has changed either name.
 */
function useCurrentResult(
  result: TracerPathTabProps['result'],
  loading: boolean,
  error: string | null
) {
  const [outdatedResult, setOutdatedResult] = useState<TracerPathTabProps['result']>(null);
  const isCurrent = Boolean(result) && result !== outdatedResult && !loading && !error;
  return {
    currentResult: isCurrent ? result : null,
    markOutdated: () => setOutdatedResult(result),
  };
}

/** Role notes along the path, without repeats and notes contained in a longer one. */
function distinctRoleDetails(chain: NonNullable<ReturnType<typeof buildOrderedPathChain>>) {
  const roleDetails = chain.hops
    .map((h) => h.edge.roleDetail?.trim())
    .filter((d): d is string => Boolean(d));
  return roleDetails.filter((detail, i) => {
    const lower = detail.toLowerCase();
    return !roleDetails.some(
      (other, j) =>
        i !== j &&
        other.length >= detail.length &&
        other.toLowerCase().includes(lower) &&
        (other.length > detail.length || j < i)
    );
  });
}

function PathAnswer({
  result,
  maxHops,
  anchorKey,
}: {
  result: GraphPathResult;
  maxHops: number;
  anchorKey?: string;
}) {
  if (result.receipts) return <ReceiptChain result={result.receipts} manifest={result.manifest ?? null} maxHops={maxHops} />;
  const chain = buildOrderedPathChain(result);
  const uniqueRoleDetails = chain ? distinctRoleDetails(chain) : [];
  const isAnchor = (nodeId: string) =>
    Boolean(anchorKey) && nodeId.toLowerCase() === anchorKey?.toLowerCase();

  return (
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
          <h3 className="mb-2 font-semibold">Documented path</h3>
          <div
            role="list"
            aria-label="Connection chain"
            className="grid grid-cols-1 gap-3 text-sm wrap-anywhere"
          >
            <span role="listitem">
              {renderChainNode(
                chain.startNode,
                isAnchor(chain.startNode.id),
                result.destinations
              )}
            </span>

            {chain.hops.map((hop, idx) => {
              const relLabel = formatRelationshipLabel(
                hop.edge.relationshipType
              );
              const targetIsCongress = /\b(?:congress|senate|house of representatives)\b/i.test(hop.edge.objectLabel);
              const displayRel =
                hop.edge.relationshipType === 'lobbied_agency' && targetIsCongress
                  ? 'Lobbied Congress'
                  : relLabel;
              const relationTitle = `${hop.edge.subjectLabel} · ${displayRel} · ${hop.edge.objectLabel}`;
              return (
                <div role="listitem" className="rounded-md border border-l-4 border-line bg-card p-3" key={`${hop.edge.key}-${idx}`}>
                  <p title={relationTitle} className="text-xs text-ink-secondary">
                    {hop.edge.subjectLabel} · {displayRel} · {hop.edge.objectLabel}
                  </p>
                  {renderChainNode(hop.nextNode, isAnchor(hop.nextNode.id), result.destinations)}
                </div>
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
  );
}

export function TracerPathTab({
  isAnchored,
  anchorKey,
  fromValue,
  toValue,
  maxHops,
  limits,
  onLimitsChange,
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
  const { currentResult, markOutdated } = useCurrentResult(result, loading, error);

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
              busy={loading}
              onChangeText={(text) => {
                markOutdated();
                onFromTextChange(text);
              }}
              onSelectNode={(node) => {
                markOutdated();
                onSelectFromNode(node);
              }}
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
            busy={loading}
            onChangeText={(text) => {
              markOutdated();
              onToTextChange(text);
            }}
            onSelectNode={(node) => {
              markOutdated();
              onSelectToNode(node);
            }}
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
            <option value={5}>Up to 5 steps</option>
            <option value={6}>Up to 6 steps</option>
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
        {limits && onLimitsChange && (
          <div className="md:col-span-12"><PathControls limits={limits} onChange={onLimitsChange} /></div>
        )}
      </form>

      {isAnchored && quickTargets.length > 0 && (
        <div className="mt-3 flex flex-wrap items-center gap-2 text-xs text-ink-secondary">
          <span className="text-ink-muted">Top targets:</span>
          {quickTargets.map((target) => (
            <Button
              key={target.id}
              variant="secondary"
              size="compact"
              disabled={loading}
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
            disabled={loading}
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

      {currentResult && (
        <PathAnswer
          result={currentResult}
          maxHops={maxHops}
          anchorKey={isAnchored ? anchorKey : undefined}
        />
      )}
    </div>
  );
}
