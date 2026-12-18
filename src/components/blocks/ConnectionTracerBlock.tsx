import { Fragment, useEffect, useRef, useState } from 'react';
import { Building2, GitBranch, UserCheck } from 'lucide-react';
import {
  EntityArchetypeId,
  GraphNodeSummary,
  GraphPathResult,
} from '../../types/civic';
import { formatRelationshipLabel } from '../../utils/formatters';
import { buildOrderedPathChain } from '../../utils/graphKernel';
import {
  fetchGraphNodes,
  fetchGraphPath,
  fetchGraphSummary,
  GraphSummaryResponse,
} from '../../utils/multiCatalogClient';
import { CivicLink } from '../CivicLink';

interface ConnectionTracerBlockProps {
  /** Optional locked or pre-filled starting entity key (used in entity dossiers). */
  anchorKey?: string;
  /** Optional display title for the anchored entity. */
  anchorLabel?: string;
  /** Optional initial query to prefill the Start box in Search. */
  initialFrom?: string;
  /** Pre-computed verified nearby targets for one-click path inspection. */
  suggestedTargets?: GraphNodeSummary[];
  onOpenArchetype: (archetype: EntityArchetypeId, key: string) => void;
  /** Optional id so a top button in a dossier can scroll smoothly to this block. */
  sectionId?: string;
}

interface NodeAutocompleteInputProps {
  id: string;
  label: string;
  value: string;
  placeholder: string;
  onChangeText: (text: string) => void;
  onSelectNode: (node: GraphNodeSummary) => void;
}

function NodeAutocompleteInput({
  id,
  label,
  value,
  placeholder,
  onChangeText,
  onSelectNode,
}: NodeAutocompleteInputProps) {
  const [open, setOpen] = useState(false);
  const [nodes, setNodes] = useState<GraphNodeSummary[]>([]);
  const [loading, setLoading] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    let active = true;
    const timer = setTimeout(() => {
      setLoading(true);
      fetchGraphNodes(value, 7)
        .then((res) => {
          if (active) setNodes(res);
        })
        .catch(() => {
          if (active) setNodes([]);
        })
        .finally(() => {
          if (active) setLoading(false);
        });
    }, 140);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [value, open]);

  useEffect(() => {
    function handleOutsideClick(event: MouseEvent) {
      if (
        containerRef.current &&
        !containerRef.current.contains(event.target as Node)
      ) {
        setOpen(false);
      }
    }
    document.addEventListener('mousedown', handleOutsideClick);
    return () => document.removeEventListener('mousedown', handleOutsideClick);
  }, []);

  return (
    <div ref={containerRef} className="relative"
      onKeyDown={event => { if (event.key === 'Escape') { document.getElementById(id)?.focus(); setOpen(false); } }}
      onBlur={event => { if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) setOpen(false); }}>
      <label
        htmlFor={id}
        className="block text-xs font-semibold text-[#3a4a40] mb-1"
      >
        {label}
      </label>
      <input
        id={id}
        type="text"
        value={value}
        autoComplete="off"
        onFocus={() => setOpen(true)}
        onChange={(e) => {
          onChangeText(e.target.value);
          setOpen(true);
        }}
        placeholder={placeholder}
        className="w-full rounded-md border border-input-border bg-[#fcfcf7] px-3 py-2 text-sm text-[#1a211d] focus:border-[#245c3a] focus:outline-none"
      />
      {open && (nodes.length > 0 || loading) && (
        <div
          role="group"
          aria-label={`${label} suggestions`}
          className="absolute left-0 right-0 top-full z-30 mt-1 max-h-64 overflow-y-auto rounded-lg border border-[#dfe5dc] bg-white shadow-lg"
        >
          {loading && nodes.length === 0 ? (
            <div className="px-3 py-2.5 text-xs text-muted">
              Searching indexed people &amp; organizations...
            </div>
          ) : (
            nodes.map((node) => {
              const isOrg = node.kind.toLowerCase().includes('org');
              return (
                <button
                  key={node.id}
                  type="button"
                  onClick={() => {
                    onSelectNode(node);
                    setOpen(false);
                  }}
                  className="flex w-full items-center justify-between gap-2 border-b border-[#edf1eb] px-3 py-2 text-left text-xs transition-colors last:border-b-0 hover:bg-[#f3f6f1] cursor-pointer"
                >
                  <span className="flex items-center gap-2 min-w-0">
                    <span
                      className={`flex h-5 w-5 shrink-0 items-center justify-center rounded border ${
                        isOrg
                          ? 'border-[#e7c8b7] bg-[#fbf0ea] text-[#964724]'
                          : 'border-[#bdd9dc] bg-[#e8f4f5] text-[#1d5c66]'
                      }`}
                      aria-hidden="true"
                    >
                      {isOrg ? (
                        <Building2 className="h-3 w-3" />
                      ) : (
                        <UserCheck className="h-3 w-3" />
                      )}
                    </span>
                    <span className="font-medium text-[#1a211d] truncate">
                      {node.label}
                    </span>
                  </span>
                  <span className="shrink-0 font-mono text-xs text-muted tabular-nums">
                    {node.degree} {node.degree === 1 ? 'link' : 'links'}
                  </span>
                </button>
              );
            })
          )}
        </div>
      )}
    </div>
  );
}

export function ConnectionTracerBlock({
  anchorKey,
  anchorLabel,
  initialFrom,
  suggestedTargets = [],
  onOpenArchetype: _onOpenArchetype,
  sectionId,
}: ConnectionTracerBlockProps) {
  const isAnchored = Boolean(anchorKey);
  const [fromValue, setFromValue] = useState(
    anchorLabel || anchorKey || initialFrom || ''
  );
  const [fromNodeId, setFromNodeId] = useState<string | null>(
    anchorKey ?? null
  );
  const [toValue, setToValue] = useState('');
  const [toNodeId, setToNodeId] = useState<string | null>(null);
  const [maxHops, setMaxHops] = useState(4);
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<GraphPathResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [summary, setSummary] = useState<GraphSummaryResponse | null>(null);

  useEffect(() => {
    if (anchorKey) {
      setFromValue(anchorLabel || anchorKey);
      setFromNodeId(anchorKey);
      setToValue('');
      setToNodeId(null);
      setResult(null);
      setError(null);
    } else if (initialFrom !== undefined) {
      setFromValue(initialFrom);
      setFromNodeId(null);
    }
  }, [anchorKey, anchorLabel, initialFrom]);

  useEffect(() => {
    let active = true;
    fetchGraphSummary()
      .then((res) => {
        if (active) setSummary(res);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  async function runTrace(overrideFrom?: string, overrideTo?: string) {
    const start = (
      overrideFrom ??
      (isAnchored ? anchorKey : fromNodeId || fromValue) ??
      ''
    ).trim();
    const target = (overrideTo ?? toNodeId ?? toValue).trim();
    if (!start || !target) return;
    setLoading(true);
    setError(null);
    try {
      const res = await fetchGraphPath(start, target, maxHops);
      setResult(res);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to trace connection'
      );
    } finally {
      setLoading(false);
    }
  }

  return (
    <section
      id={sectionId}
      className="rounded-xl border border-[#dfe5dc] bg-white p-5 sm:p-6"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-2 pb-4 border-b border-[#edf1eb]">
        <div>
          <h2 className="font-editorial font-normal text-xl sm:text-2xl text-[#1a211d]">
            {isAnchored
              ? `Trace how ${anchorLabel || anchorKey} connects to another entity`
              : 'Trace how two people or organizations connect'}
          </h2>
          <p className="mt-1 text-xs sm:text-sm text-[#4f6055]">
            Instant bidirectional search across the pre-compiled public-record
            graph (skipping generic super-hubs by default).
          </p>
        </div>
        {summary && (
          <span className="font-mono text-xs text-muted tabular-nums">
            {summary.nodeCount
              ? `${summary.nodeCount.toLocaleString('en-US')} indexed entities · `
              : ''}
            {summary.totalEdges.toLocaleString('en-US')} verified links
          </span>
        )}
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          runTrace();
        }}
        className="mt-4 grid grid-cols-1 md:grid-cols-12 gap-3 items-end"
      >
        {!isAnchored && (
          <div className="md:col-span-4">
            <NodeAutocompleteInput
              id="conn-from-input"
              label="First Person or Organization"
              value={fromValue}
              placeholder="Pick or type a person, agency, or org..."
              onChangeText={(text) => {
                setFromValue(text);
                setFromNodeId(null);
              }}
              onSelectNode={(node) => {
                setFromValue(node.label);
                setFromNodeId(node.id);
              }}
            />
          </div>
        )}

        <div className={isAnchored ? 'md:col-span-7' : 'md:col-span-4'}>
          <NodeAutocompleteInput
            id="conn-to-input"
            label={
              isAnchored
                ? 'Target Person, Company, Agency, or Committee'
                : 'Second Person or Organization'
            }
            value={toValue}
            placeholder="Type to pick from indexed entities..."
            onChangeText={(text) => {
              setToValue(text);
              setToNodeId(null);
            }}
            onSelectNode={(node) => {
              setToValue(node.label);
              setToNodeId(node.id);
              if (isAnchored && anchorKey) {
                runTrace(anchorKey, node.id);
              }
            }}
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
            onChange={(e) => setMaxHops(Number(e.target.value))}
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

      {isAnchored && suggestedTargets.length > 0 && (
        <div className="mt-3 flex flex-wrap items-center gap-2 text-xs text-[#4f6055]">
          <span className="text-muted">Verified 2-step targets:</span>
          {suggestedTargets.slice(0, 4).map((target) => (
            <button
              key={target.id}
              type="button"
              onClick={() => {
                setToValue(target.label);
                setToNodeId(target.id);
                runTrace(anchorKey, target.id);
              }}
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
            onClick={() => {
              const f = summary.demoPathPair.from.id;
              const t = summary.demoPathPair.to.id;
              setFromValue(summary.demoPathPair.from.label);
              setFromNodeId(f);
              setToValue(summary.demoPathPair.to.label);
              setToNodeId(t);
              runTrace(f, t);
            }}
            className="font-semibold text-[#245c3a] hover:underline cursor-pointer"
          >
            {summary.demoPathPair.from.label} →{' '}
            {summary.demoPathPair.to.label}
          </button>
        </div>
      )}

      {error && (
        <p className="mt-3 text-xs font-medium text-[#8c3b23]">{error}</p>
      )}

      {result && (() => {
        const chain = buildOrderedPathChain(result);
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

        const renderChainNode = (
          node: { id: string; label: string; kind: string },
          isCurrentAnchor: boolean
        ) => {
          if (isCurrentAnchor) {
            return (
              <span className="font-semibold text-[#1a211d]">{node.label}</span>
            );
          }
          return (
            <CivicLink
              text={node.label}
              explicitArchetype={
                node.kind.toLowerCase().includes('org')
                  ? 'corporate-family'
                  : 'lobbyist-witness'
              }
              explicitKey={node.id}
              className="font-semibold"
            />
          );
        };

        return (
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
        );
      })()}
    </section>
  );
}
