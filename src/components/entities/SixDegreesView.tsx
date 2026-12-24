import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import {
  ArrowLeftRight,
  ArrowRight,
  Clock,
  Info,
  Network,
  ShieldCheck,
} from 'lucide-react';
import { RELATIONSHIP_FAMILIES } from '../../data/spicyEntitiesMeta.ts';
import type {
  DirectoryEntityItem,
  EvidenceReceipt,
  PathHop,
  PublicationV2Manifest,
  RelationshipFamily,
  SixDegreesSearchResult,
} from '../../types/spicyEntities.ts';
import { isPlainLeftClick } from '../../utils/destinationModel.ts';
import { loadEdgeReceipts, searchEntityShards } from '../../utils/entities/dossier.ts';
import {
  entitiesRouteHref,
  formatEntitiesErrorForReader,
  formatEntityRelLabel,
} from '../../utils/entities/format.ts';
import { buildEntitiesGraphWorkerUrl } from '../../utils/entities/graphCore.ts';
import { openGraphSession, type GraphSession } from '../../utils/entities/graphSession.ts';
import { countOf } from '../../utils/joinNames.ts';
import { isValidEntityId } from '../../utils/entities/transport.ts';
import { createEntitiesWorkerClient, type EntitiesWorkerClient } from '../../utils/entities/workerBridge.ts';
import { AsyncState } from '../ui/AsyncState.tsx';
import { Button } from '../ui/Button.tsx';
import { Card } from '../ui/Card.tsx';
import { SelectField } from '../ui/ControlRow.tsx';
import { FilterChip } from '../ui/FilterChip.tsx';
import { Notice } from '../ui/Notice.tsx';
import { StatusBadge } from '../ui/StatusBadge.tsx';
import { GlossaryText } from '../ui/TermDef.tsx';
import { EvidenceReceiptList } from './EvidenceReceiptList.tsx';

export interface SixDegreesViewProps {
  manifest: PublicationV2Manifest | null;
  manifestError: string | null;
  srcEntityId: string;
  dstEntityId: string;
  directory: readonly DirectoryEntityItem[];
  remoteWorkerUrl?: string;
  onUpdateQuery: (src: string, dst: string) => void;
  onNavigateEntity: (entityId: string) => void;
}

function EntityPicker({
  id,
  label,
  value,
  placeholder,
  directory,
  manifest,
  onChange,
}: {
  id: string;
  label: string;
  value: string;
  placeholder: string;
  directory: readonly DirectoryEntityItem[];
  manifest: PublicationV2Manifest | null;
  onChange: (next: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [shardHits, setShardHits] = useState<DirectoryEntityItem[]>([]);

  const localHits = useMemo(() => {
    const q = value.trim().toLowerCase();
    if (!q) return directory.slice(0, 6);
    const out: DirectoryEntityItem[] = [];
    for (const item of directory) {
      if (item.entityId.toLowerCase().includes(q) || item.canonicalName.toLowerCase().includes(q)) {
        out.push(item);
        if (out.length >= 8) break;
      }
    }
    return out;
  }, [directory, value]);

  useEffect(() => {
    const q = value.trim();
    if (!open || !manifest?.searchEntities || q.length < 3 || localHits.length >= 6) {
      setShardHits([]);
      return;
    }
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      searchEntityShards(manifest, q, { signal: controller.signal, limit: 8 })
        .then((res) => {
          if (!controller.signal.aborted) setShardHits(res);
        })
        .catch(() => {
          // Expected: autocomplete shard search is optional enhancement.
          if (!controller.signal.aborted) setShardHits([]);
        });
    }, 240);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [open, manifest, value, localHits.length]);

  const hits = useMemo(() => {
    if (shardHits.length === 0) return localHits;
    const seen = new Set(localHits.map((h) => h.entityId));
    const merged = [...localHits];
    for (const h of shardHits) {
      if (!seen.has(h.entityId)) {
        seen.add(h.entityId);
        merged.push(h);
      }
      if (merged.length >= 10) break;
    }
    return merged;
  }, [localHits, shardHits]);

  return (
    <div className="relative flex-1 min-w-0 space-y-1">
      <label htmlFor={id} className="block text-xs font-semibold text-ink-secondary">
        {label}
      </label>
      <input
        id={id}
        type="text"
        value={value}
        placeholder={placeholder}
        autoComplete="off"
        role="combobox"
        aria-expanded={open && hits.length > 0}
        aria-controls={open && hits.length > 0 ? `${id}-listbox` : undefined}
        aria-autocomplete="list"
        className="w-full min-h-11 sm:min-h-0 sm:h-10 rounded-md border border-line-strong bg-card px-3 text-sm text-ink focus:border-accent-line"
        onFocus={() => setOpen(true)}
        onBlur={() => window.setTimeout(() => setOpen(false), 160)}
        onChange={(e) => {
          onChange(e.target.value);
          setOpen(true);
        }}
      />
      {open && hits.length > 0 && (
        <ul
          id={`${id}-listbox`}
          role="listbox"
          aria-label={`${label} suggestions`}
          className="absolute left-0 right-0 z-20 mt-1 max-h-64 overflow-y-auto divide-y divide-line-subtle rounded-md border border-line bg-card shadow-sm"
        >
          {hits.map((hit) => (
            <li key={hit.entityId} role="presentation">
              <button
                type="button"
                role="option"
                aria-selected={hit.entityId === value}
                className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-xs hover:bg-subtle cursor-pointer"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => {
                  onChange(hit.entityId);
                  setOpen(false);
                }}
              >
                <span className="flex items-center gap-1.5 font-medium text-ink truncate">
                  <span className="truncate">{hit.canonicalName}</span>
                  {hit.isTier2Ref && <StatusBadge tone="warn" inControl>Less certain</StatusBadge>}
                </span>
                <code className="shrink-0 font-mono text-ink-muted">{hit.entityId}</code>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function HopCard({
  hop,
  manifest,
  onNavigateEntity,
}: {
  hop: PathHop;
  manifest: PublicationV2Manifest | null;
  onNavigateEntity: (id: string) => void;
}) {
  const [receiptOpen, setReceiptOpen] = useState(false);
  const [receipts, setReceipts] = useState<EvidenceReceipt[] | null>(null);
  const [loadingReceipts, setLoadingReceipts] = useState(false);

  async function toggleReceipts() {
    const nextOpen = !receiptOpen;
    setReceiptOpen(nextOpen);
    if (nextOpen && receipts === null && manifest) {
      setLoadingReceipts(true);
      try {
        const loaded = await loadEdgeReceipts(
          manifest,
          hop.fromEntityId,
          hop.toEntityId,
          hop.relationshipType
        );
        setReceipts(loaded);
      } catch {
        // Expected: fall back to empty receipt list when episode shard is unreachable.
        setReceipts([]);
      } finally {
        setLoadingReceipts(false);
      }
    }
  }

  return (
    <li className="rounded-md border border-line bg-subtle p-3 space-y-2">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-2.5">
        <a
          href={entitiesRouteHref({ entityId: hop.fromEntityId })}
          className="flex flex-col min-w-0 rounded-md border border-line-subtle bg-card px-3 py-2 hover:border-accent-line"
          onClick={(e) => {
            if (!isPlainLeftClick(e)) return;
            e.preventDefault();
            onNavigateEntity(hop.fromEntityId);
          }}
        >
          <strong className="text-sm font-semibold text-link hover:underline underline-offset-2">
            {hop.fromName}
          </strong>
          <code className="font-mono text-xs text-ink-muted">{hop.fromEntityId}</code>
        </a>

        <button
          type="button"
          className="inline-flex min-h-10 flex-wrap items-center justify-center gap-1.5 rounded-md border border-line-strong bg-card px-3 py-1.5 text-xs font-semibold text-ink hover:border-accent-line hover:bg-tint cursor-pointer"
          aria-expanded={receiptOpen}
          onClick={() => void toggleReceipts()}
          title="See the filings behind this connection"
        >
          <span>{formatEntityRelLabel(hop.relationshipType, hop.direction === 1 ? undefined : 'object')}</span>
          {hop.direction === 1 ? (
            <ArrowRight className="h-3.5 w-3.5 text-link" aria-hidden="true" />
          ) : (
            <ArrowLeftRight className="h-3.5 w-3.5 text-link" aria-hidden="true" />
          )}
          <StatusBadge tone={hop.assumedOpen ? 'warn' : 'ok'} inControl>
            {hop.assumedOpen ? 'May have ended' : 'Current'}
          </StatusBadge>
        </button>

        <a
          href={entitiesRouteHref({ entityId: hop.toEntityId })}
          className="flex flex-col min-w-0 rounded-md border border-line-subtle bg-card px-3 py-2 hover:border-accent-line"
          onClick={(e) => {
            if (!isPlainLeftClick(e)) return;
            e.preventDefault();
            onNavigateEntity(hop.toEntityId);
          }}
        >
          <strong className="text-sm font-semibold text-link hover:underline underline-offset-2">
            {hop.toName}
          </strong>
          <code className="font-mono text-xs text-ink-muted">{hop.toEntityId}</code>
        </a>
      </div>

      {receiptOpen && (
        <div className="rounded-md bg-card px-3 pb-2.5 pt-1 border border-line-subtle">
          {loadingReceipts ? (
            <p className="py-2 text-xs text-ink-secondary">Loading the filings…</p>
          ) : (
            <EvidenceReceiptList
              receipts={receipts ?? []}
              basis="primary"
              defaultOpen
              emptyLabel="We could not find the filing for this connection in the data loaded here."
            />
          )}
        </div>
      )}
    </li>
  );
}

function SixDegreesResultsPanel({
  result,
  maxHops,
  manifest,
  onNavigateEntity,
}: {
  result: SixDegreesSearchResult;
  maxHops: number;
  manifest: PublicationV2Manifest | null;
  onNavigateEntity: (entityId: string) => void;
}) {
  return (
    <section className="space-y-4" aria-live="polite">
      <Card padding="compact" className="space-y-2">
        <div className="flex flex-wrap items-center gap-2">
          <StatusBadge tone={result.tierUsed ? 'ok' : 'neutral'}>
            {result.tierUsed
              ? `Skips names with over ${result.hubCapUsed?.toLocaleString('en-US')} connections`
              : 'No connection found'}
          </StatusBadge>
          <StatusBadge tone={result.mode === 'strict_links' ? 'info' : 'warn'}>
            {result.mode === 'strict_links' ? 'Current connections only' : 'Includes roles that may have ended'}
          </StatusBadge>
          <StatusBadge tone="neutral" icon={<Clock className="h-3 w-3" aria-hidden="true" />}>
            <span className="tabular-nums">{result.elapsedMs.toFixed(1)} ms</span>
          </StatusBadge>
        </div>
        <p className="text-sm text-ink-secondary"><GlossaryText text={result.hubCapExplanation} /></p>
      </Card>

      {result.paths.length === 0 ? (
        <Card className="space-y-2">
          <h3 className="font-editorial text-lg text-ink">
            <GlossaryText text={`No connection found within ${countOf(maxHops, 'step')}`} />
          </h3>
          <p className="text-sm text-ink-secondary">
            Try more kinds of connection, or allow more steps. The search never uses connections that
            sources disagree on, or companies that own each other in a loop.
          </p>
        </Card>
      ) : (
        <ol className="space-y-4">
          {result.paths.map((path, idx) => (
            <li key={`${path.entityIds.join('->')}-${idx}`}>
              <Card as="div" padding="compact" className="space-y-3">
                <header className="flex flex-wrap items-center justify-between gap-2 border-b border-line-subtle pb-2.5 text-xs">
                  <div className="flex flex-wrap items-center gap-2">
                    <StatusBadge tone="info">Route {idx + 1}</StatusBadge>
                    <span className="font-semibold text-ink tabular-nums">
                      {countOf(path.hops, 'step')}
                    </span>
                    <span
                      className="text-ink-muted tabular-nums"
                      title="A low score means that the names in between have few other connections, so the link says more"
                    >
                      Score {path.pathWeight.toFixed(2)} (lower is better)
                    </span>
                  </div>
                  <span className="text-ink-muted">
                    Choose a connection to see its filings
                  </span>
                </header>

                {path.hops === 0 ? (
                  <p className="text-sm text-ink-secondary">
                    Both names are the same record (
                    <code className="font-mono text-xs">{path.entityIds[0]}</code>).
                  </p>
                ) : (
                  <ol className="space-y-2.5">
                    {path.hopsDetail.map((hop, hopIdx) => (
                      <HopCard
                        key={`${hop.edgeIdx}-${hopIdx}`}
                        hop={hop}
                        manifest={manifest}
                        onNavigateEntity={onNavigateEntity}
                      />
                    ))}
                  </ol>
                )}
              </Card>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}

function SixDegreesSearchForm({
  srcInput,
  dstInput,
  selectedFamilies,
  includeAssumedOpen,
  maxHops,
  loading,
  directory,
  manifest,
  onSrcChange,
  onDstChange,
  onSwap,
  onToggleFamily,
  onToggleAssumedOpen,
  onMaxHopsChange,
  onSubmit,
}: {
  srcInput: string;
  dstInput: string;
  selectedFamilies: readonly RelationshipFamily[];
  includeAssumedOpen: boolean;
  maxHops: number;
  loading: boolean;
  directory: readonly DirectoryEntityItem[];
  manifest: PublicationV2Manifest | null;
  onSrcChange: (next: string) => void;
  onDstChange: (next: string) => void;
  onSwap: () => void;
  onToggleFamily: (fam: RelationshipFamily) => void;
  onToggleAssumedOpen: (checked: boolean) => void;
  onMaxHopsChange: (hops: number) => void;
  onSubmit: (event: FormEvent) => void;
}) {
  return (
    <Card as="section">
      <form onSubmit={onSubmit} className="space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="text-xs font-semibold text-ink-muted">
              Six degrees of power
            </p>
            <h2 className="font-editorial font-normal text-xl sm:text-2xl text-ink">
              How are two names connected?
            </h2>
          </div>
          <StatusBadge tone="ok" icon={<ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />}>
            Disputed connections are never used
          </StatusBadge>
        </div>

        <div className="flex flex-col md:flex-row md:items-end gap-3">
          <EntityPicker
            id="se-src-picker"
            label="First name"
            value={srcInput}
            placeholder="Type a company, agency or person"
            directory={directory}
            manifest={manifest}
            onChange={onSrcChange}
          />
          <Button
            variant="secondary"
            aria-label="Swap the two names"
            className="self-start md:self-end shrink-0"
            onClick={onSwap}
          >
            <ArrowLeftRight className="h-4 w-4" aria-hidden="true" />
            <span className="md:sr-only">Swap</span>
          </Button>
          <EntityPicker
            id="se-dst-picker"
            label="Second name"
            value={dstInput}
            placeholder="Type a company, agency or person"
            directory={directory}
            manifest={manifest}
            onChange={onDstChange}
          />
        </div>

        <fieldset className="space-y-2">
          <legend className="text-xs font-semibold text-ink-secondary">
            Kinds of connection
          </legend>
          <div className="flex flex-wrap gap-2">
            {RELATIONSHIP_FAMILIES.map((fam) => (
              <FilterChip
                key={fam.id}
                label={fam.label}
                selected={selectedFamilies.includes(fam.id)}
                title={fam.description}
                onClick={() => onToggleFamily(fam.id)}
              />
            ))}
          </div>
        </fieldset>

        <div className="flex flex-wrap items-center justify-between gap-4 border-t border-line-subtle pt-4">
          <div className="flex flex-wrap items-center gap-4">
            <label className="inline-flex items-center gap-2 text-sm text-ink cursor-pointer">
              <input
                type="checkbox"
                checked={includeAssumedOpen}
                onChange={(e) => onToggleAssumedOpen(e.target.checked)}
              />
              <span>
                Include company roles that may have ended
              </span>
            </label>

            <label className="inline-flex items-center gap-2 text-sm text-ink-secondary">
              <span>Most steps allowed</span>
              <SelectField
                value={maxHops}
                onChange={(e) => onMaxHopsChange(Number(e.target.value))}
              >
                {[1, 2, 3, 4, 5, 6].map((n) => (
                  <option key={n} value={n}>
                    {countOf(n, 'step')}
                  </option>
                ))}
              </SelectField>
            </label>
          </div>

          <Button type="submit" variant="primary" disabled={loading}>
            <Network className="h-4 w-4" aria-hidden="true" />
            <span>{loading ? 'Searching…' : 'Find the shortest connection'}</span>
          </Button>
        </div>

        {includeAssumedOpen && (
          <Notice tone="info" role="note">
            <span className="inline-flex items-start gap-1.5 text-xs">
              <Info className="h-3.5 w-3.5 mt-0.5 shrink-0" aria-hidden="true" />
              <span>
                This adds officers and directors from SEC insider filings that report no end date. They are
                treated as current, but some may have left, so each one is marked “May have ended”.
              </span>
            </span>
          </Notice>
        )}
      </form>
    </Card>
  );
}

export function SixDegreesView({
  manifest,
  manifestError,
  srcEntityId,
  dstEntityId,
  directory,
  remoteWorkerUrl,
  onUpdateQuery,
  onNavigateEntity,
}: SixDegreesViewProps) {
  const [srcInput, setSrcInput] = useState(srcEntityId);
  const [dstInput, setDstInput] = useState(dstEntityId);
  const [selectedFamilies, setSelectedFamilies] = useState<RelationshipFamily[]>(['lobbying_fara']);
  const [includeAssumedOpen, setIncludeAssumedOpen] = useState(false);
  const [maxHops, setMaxHops] = useState(6);
  const [loading, setLoading] = useState(false);
  const [statusNote, setStatusNote] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [proxyEndpoint, setProxyEndpoint] = useState<string | null>(null);
  const [result, setResult] = useState<SixDegreesSearchResult | null>(null);

  const workerClientRef = useRef<EntitiesWorkerClient | null>(null);
  const fallbackSessionRef = useRef<{ key: string; session: GraphSession } | null>(null);
  const reqSeqRef = useRef(0);
  const searchSeqRef = useRef(0);

  useEffect(() => {
    setSrcInput(srcEntityId);
    setDstInput(dstEntityId);
  }, [srcEntityId, dstEntityId]);

  useEffect(() => {
    return () => {
      workerClientRef.current?.reset('SixDegreesView unmounted');
      workerClientRef.current = null;
    };
  }, []);

  function toggleFamily(fam: RelationshipFamily) {
    setSelectedFamilies((prev) =>
      prev.includes(fam) ? prev.filter((f) => f !== fam) : [...prev, fam]
    );
  }

  const runSearch = useCallback(
    async (src: string, dst: string) => {
      const searchSeq = ++searchSeqRef.current;
      const cleanSrc = src.trim();
      const cleanDst = dst.trim();
      if (!isValidEntityId(cleanSrc) || !isValidEntityId(cleanDst)) {
        setProxyEndpoint(null);
        setErrorMsg(
          'Choose both names from the suggestions that appear as you type, or paste their IDs from this site.'
        );
        return;
      }
      if (!manifest) {
        setProxyEndpoint(null);
        setErrorMsg('The data is still loading. Try again in a moment.');
        return;
      }
      if (!manifest.graphArtifacts) {
        setProxyEndpoint(null);
        setErrorMsg('This version of the data does not include what this search needs.');
        return;
      }

      setLoading(true);
      setErrorMsg(null);
      setProxyEndpoint(null);
      setStatusNote(null);

      const shardFamily: RelationshipFamily | 'all' =
        selectedFamilies.length === 1 && manifest.graphArtifacts.familyShards[selectedFamilies[0]]
          ? selectedFamilies[0]
          : 'all';
      const shardKey = `${manifest.releaseId}:${shardFamily}`;

      const searchOptions = {
        srcEntityId: cleanSrc,
        dstEntityId: cleanDst,
        maxHops,
        includeAssumedOpen,
        relationshipFamilies: selectedFamilies.length > 0 ? selectedFamilies : undefined,
      };

      try {
        if (typeof Worker !== 'undefined') {
          if (!workerClientRef.current) workerClientRef.current = createEntitiesWorkerClient();
          const client = workerClientRef.current;
          if (client.getLoadedShardKey() !== shardKey) {
            setStatusNote('Loading the connections. The first search can take a minute…');
            const loadRes = await client.call({
              type: 'load-manifest-shard',
              requestId: `load-${++reqSeqRef.current}`,
              shardKey,
              manifest,
              family: shardFamily,
            });
            if (searchSeq !== searchSeqRef.current) return;
            if (loadRes.type === 'error') throw new Error(loadRes.message);
            client.setLoadedShardKey(shardKey);
          }
          const pathRes = await client.call({
            type: 'search-paths',
            requestId: `paths-${++reqSeqRef.current}`,
            shardKey,
            options: searchOptions,
          });
          if (searchSeq !== searchSeqRef.current) return;
          if (pathRes.type === 'error') throw new Error(pathRes.message);
          if (pathRes.type === 'paths-result') {
            setResult(pathRes.result);
            setStatusNote(null);
            setLoading(false);
            return;
          }
        }

        let session: GraphSession;
        if (fallbackSessionRef.current?.key === shardKey) {
          session = fallbackSessionRef.current.session;
        } else {
          session = await openGraphSession(manifest, shardFamily);
          if (searchSeq !== searchSeqRef.current) return;
          fallbackSessionRef.current = { key: shardKey, session };
        }
        if (searchSeq !== searchSeqRef.current) return;
        const found = await session.findPaths(searchOptions);
        if (searchSeq !== searchSeqRef.current) return;
        setResult(found);
        setStatusNote(null);
      } catch (err) {
        if (searchSeq !== searchSeqRef.current) return;
        workerClientRef.current?.setLoadedShardKey(null);
        let nextProxyEndpoint: string | null = null;
        if (remoteWorkerUrl) {
          try {
            nextProxyEndpoint = buildEntitiesGraphWorkerUrl(
              remoteWorkerUrl,
              manifest.graphArtifacts.topology.path
            );
          } catch {
            // Expected: invalid optional remoteWorkerUrl is ignored.
          }
        }
        setProxyEndpoint(nextProxyEndpoint);
        setErrorMsg(formatEntitiesErrorForReader(err, 'this search'));
      } finally {
        if (searchSeq === searchSeqRef.current) setLoading(false);
      }
    },
    [manifest, selectedFamilies, maxHops, includeAssumedOpen, remoteWorkerUrl]
  );

  useEffect(() => {
    if (manifest && isValidEntityId(srcEntityId) && isValidEntityId(dstEntityId)) {
      void runSearch(srcEntityId, dstEntityId);
    }
  }, [manifest, srcEntityId, dstEntityId, runSearch]);

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    const s = srcInput.trim();
    const d = dstInput.trim();
    const validPair = isValidEntityId(s) && isValidEntityId(d);
    const propsWillChange = s !== srcEntityId || d !== dstEntityId;
    if (propsWillChange) onUpdateQuery(s, d);
    if (!validPair || !manifest || !propsWillChange) void runSearch(s, d);
  }

  return (
    <div className="space-y-6">
      <SixDegreesSearchForm
        srcInput={srcInput}
        dstInput={dstInput}
        selectedFamilies={selectedFamilies}
        includeAssumedOpen={includeAssumedOpen}
        maxHops={maxHops}
        loading={loading}
        directory={directory}
        manifest={manifest}
        onSrcChange={setSrcInput}
        onDstChange={setDstInput}
        onSwap={() => {
          setSrcInput(dstInput);
          setDstInput(srcInput);
        }}
        onToggleFamily={toggleFamily}
        onToggleAssumedOpen={setIncludeAssumedOpen}
        onMaxHopsChange={setMaxHops}
        onSubmit={handleSubmit}
      />

      {manifestError && (
        <AsyncState
          kind="failed"
          subject="the public records"
          title="The data did not load"
          detail={manifestError}
          retryable={false}
        />
      )}

      {errorMsg && (
        <AsyncState
          kind="failed"
          subject="this search"
          title="The search did not finish"
          detail={errorMsg}
          retryable={false}
        >
          {proxyEndpoint && (
            <p className="mt-2 text-xs text-ink-secondary">
              A search across several kinds of connection can also use this address:{' '}
              <code className="font-mono break-all">{proxyEndpoint}</code>
            </p>
          )}
        </AsyncState>
      )}

      {statusNote && (
        <AsyncState kind="loading" title={statusNote} subject="connections" variant="rows" rows={2} />
      )}

      {result && !loading && (
        <SixDegreesResultsPanel
          result={result}
          maxHops={maxHops}
          manifest={manifest}
          onNavigateEntity={onNavigateEntity}
        />
      )}
    </div>
  );
}
