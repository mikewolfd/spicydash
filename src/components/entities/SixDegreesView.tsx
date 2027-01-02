import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { ArrowLeftRight, Network } from 'lucide-react';
import type {
  DirectoryEntityItem,
  PublicationV2Manifest,
  RelationshipFamily,
  RelationshipGroup,
  RelationshipGroupMeta,
  SixDegreesOptions,
  SixDegreesSearchResult,
} from '../../types/spicyEntities.ts';
import { isAllowedGraphApiUrl, queryDdkGraphPaths, UnverifiedEndDateError } from '../../utils/entities/ddkGraphClient.ts';
import {
  formatEntitiesErrorForReader,
  formatEntityName,
} from '../../utils/entities/format.ts';
import { DEFAULT_MAX_HOPS as MOST_STEPS } from '../../utils/entities/graphCore.ts';
import {
  fitsInBrowser,
  hasBrowserLoadableGraphShard,
  loadableFamilies,
  loadableGroups,
  openGraphSession,
  type GraphSession,
} from '../../utils/entities/graphSession.ts';
import { isValidEntityId } from '../../utils/entities/transport.ts';
import { createEntitiesWorkerClient, type EntitiesWorkerClient } from '../../utils/entities/workerBridge.ts';
import { formatBytesCompact } from '../../utils/formatters.ts';
import { AsyncState } from '../ui/AsyncState.tsx';
import { Button } from '../ui/Button.tsx';
import { Card } from '../ui/Card.tsx';
import { ChipRow } from '../ui/ChipRow.tsx';
import { ControlRow, SelectField } from '../ui/ControlRow.tsx';
import { FilterChip } from '../ui/FilterChip.tsx';
import { Notice } from '../ui/Notice.tsx';
import { SectionHeader } from '../ui/SectionHeader.tsx';
import { GRAPH_PATHS_URL } from '../../config/catalogUrls';
import { serviceUnavailable } from '../../utils/entities/graphRequest';
import { SixDegreesResultsPanel } from './ReceiptChain';
import { PathControls, type PathLimits } from './PathControls';
import { useFiledName } from './EntityLink.tsx';
import { EntityNameBox } from './EntityNameBox.tsx';

export interface SixDegreesViewProps {
  manifest: PublicationV2Manifest | null;
  srcEntityId: string;
  dstEntityId: string;
  examples: readonly DirectoryEntityItem[];
  remoteWorkerUrl?: string;
  onUpdateQuery: (src: string, dst: string) => void;
}

/** One end of the search: what the reader typed, and the name chosen from the suggestions. */
interface PickedEnd {
  /** Empty until a name is chosen. */
  entityId: string;
  /** What the box shows. Null while the name of a linked ID is on its way. */
  text: string | null;
}

/** No kind chosen: all are searched at once, or in turn where they are too large to load together. */
const ANY_KIND: RelationshipGroup[] = [];

/** What one search went through: a chosen group, or for any kind a whole file of the release. */
type SearchedKind = Pick<RelationshipGroupMeta, 'family' | 'label'>;

const NOTHING_PICKED: PickedEnd = { entityId: '', text: '' };

const pickedFrom = (entityId: string): PickedEnd =>
  entityId ? { entityId, text: null } : NOTHING_PICKED;

function EndBox({
  id,
  label,
  end,
  examples,
  onChange,
}: {
  id: string;
  label: string;
  end: PickedEnd;
  examples: readonly DirectoryEntityItem[];
  onChange: (next: PickedEnd) => void;
}) {
  const linkedName = useFiledName(end.text === null ? end.entityId : '');
  const text =
    end.text ?? (linkedName ? formatEntityName(linkedName) : '');
  return (
    <div className="min-w-0 flex-1">
      <EntityNameBox
        id={id}
        label={label}
        value={text}
        examples={examples}
        isChosen={Boolean(end.entityId)}
        onChangeText={(typed) => {
          const pasted = typed.trim();
          onChange({ entityId: isValidEntityId(pasted) ? pasted : '', text: typed });
        }}
        onChoose={(item) =>
          onChange({ entityId: item.entityId, text: formatEntityName(item.canonicalName) })
        }
      />
    </div>
  );
}

function SixDegreesSearchForm({
  src,
  dst,
  groups,
  isOneKindOnly,
  allKindsBytes,
  selectedGroups,
  includeAssumedOpen,
  maxHops,
  loading,
  examples,
  onSrcChange,
  onDstChange,
  onSwap,
  onToggleGroup,
  onAnyGroup,
  onToggleAssumedOpen,
  onMaxHopsChange,
  limits,
  onLimitsChange,
  onSubmit,
}: {
  src: PickedEnd;
  dst: PickedEnd;
  groups: readonly RelationshipGroupMeta[];
  isOneKindOnly: boolean;
  allKindsBytes: number;
  selectedGroups: readonly RelationshipGroup[];
  includeAssumedOpen: boolean;
  maxHops: number;
  loading: boolean;
  examples: readonly DirectoryEntityItem[];
  onSrcChange: (next: PickedEnd) => void;
  onDstChange: (next: PickedEnd) => void;
  onSwap: () => void;
  onToggleGroup: (group: RelationshipGroup) => void;
  onAnyGroup: () => void;
  onToggleAssumedOpen: (checked: boolean) => void;
  onMaxHopsChange: (hops: number) => void;
  limits: PathLimits;
  onLimitsChange: (limits: PathLimits) => void;
  onSubmit: (event: FormEvent) => void;
}) {
  return (
    <Card as="section">
      <form onSubmit={onSubmit} className="space-y-5">
        <SectionHeader
          title="How are two names connected?"
          subtitle="Choose two names to see the shortest chain of owners, boards, clients and jobs between them. Disputed connections are never used."
        />

        <div className="flex flex-col gap-3 md:flex-row md:items-end">
          <EndBox id="se-src-picker" label="First name" end={src} examples={examples} onChange={onSrcChange} />
          <Button className="shrink-0 self-start md:self-end" onClick={onSwap}>
            <ArrowLeftRight className="h-4 w-4" aria-hidden="true" />
            <span className="md:sr-only">Swap the two names</span>
          </Button>
          <EndBox id="se-dst-picker" label="Second name" end={dst} examples={examples} onChange={onDstChange} />
        </div>

        <div className="space-y-1">
          <p className="text-xs font-semibold text-ink-secondary">Kinds of connection</p>
          <ChipRow label="Kinds of connection">
            <FilterChip label="Any kind" selected={selectedGroups.length === 0} onClick={onAnyGroup} />
            {groups.map((group) => (
              <FilterChip
                key={group.id}
                label={group.label}
                selected={selectedGroups.includes(group.id)}
                title={group.description}
                onClick={() => onToggleGroup(group.id)}
              />
            ))}
          </ChipRow>
          {isOneKindOnly && (
            <p className="max-w-prose text-xs leading-relaxed text-ink-secondary">
              “Any kind” searches one kind after another and shows the first that joins the two names. A
              search of every kind downloads over {formatBytesCompact(allKindsBytes)}.
            </p>
          )}
        </div>

        <div className="space-y-1">
          <PathControls limits={limits} onChange={onLimitsChange} />
          <ControlRow>
            <label className="inline-flex items-center gap-2 text-sm text-ink">
              <span>Most steps</span>
              <SelectField value={maxHops} onChange={(e) => onMaxHopsChange(Number(e.target.value))}>
                {Array.from({ length: MOST_STEPS }, (_, i) => i + 1).map((n) => (
                  <option key={n} value={n}>
                    {n}
                  </option>
                ))}
              </SelectField>
            </label>
            <label className="inline-flex min-h-11 items-center gap-2 text-sm text-ink sm:min-h-9 cursor-pointer">
              <input
                type="checkbox"
                className="h-4 w-4"
                checked={includeAssumedOpen}
                onChange={(e) => onToggleAssumedOpen(e.target.checked)}
              />
              <span>Include past roles and filings with no end date</span>
            </label>
          </ControlRow>
          {includeAssumedOpen && (
            <p className="max-w-prose text-xs leading-relaxed text-ink-secondary">
              The live search can include past roles. We mark roles with no reported end date
              “May have ended”. The downloaded records cover current and undated connections only.
            </p>
          )}
        </div>

        <Button type="submit" variant="primary" disabled={loading || maxHops < limits.minHops} className="max-sm:w-full">
          <Network className="h-4 w-4" aria-hidden="true" />
          <span>{loading ? 'Searching…' : 'Find the shortest connection'}</span>
        </Button>
      </form>
    </Card>
  );
}

function resolveCandidateGraphApiUrl(
  manifest: PublicationV2Manifest,
  remoteWorkerUrl?: string
): string {
  const advertised = manifest.graphArtifacts?.graphApiUrl;
  if (advertised && isAllowedGraphApiUrl(advertised)) return advertised;
  if (remoteWorkerUrl && isAllowedGraphApiUrl(remoteWorkerUrl) && /\/(?:api\/graph|[a-z0-9-]+\/graph\/paths)\/?$/i.test(new URL(remoteWorkerUrl).pathname)) {
    return remoteWorkerUrl;
  }
  return GRAPH_PATHS_URL;
}

function buildShardQueue(
  manifest: PublicationV2Manifest,
  selectedGroups: readonly RelationshipGroup[],
  canSearchAll: boolean
): (SearchedKind | null)[] {
  const { active, familyShards } = manifest.graphArtifacts!;
  const hasOneKind = selectedGroups.length === 1;
  const kinds: SearchedKind[] =
    selectedGroups.length > 0
      ? loadableGroups(manifest).filter(({ id }) => selectedGroups.includes(id))
      : loadableFamilies(manifest).map(({ id, label }) => ({ family: id, label }));
  const queue: (SearchedKind | null)[] = kinds
    .filter(({ family }) => familyShards[family])
    .sort((a, b) => familyShards[a.family]!.topology.bytes - familyShards[b.family]!.topology.bytes);
  const useAllKinds = canSearchAll && (Boolean(active) || !hasOneKind);
  if (queue.length === 0 || useAllKinds) queue.splice(0, queue.length, null);
  return queue;
}

async function querySixDegreesPaths(
  manifest: PublicationV2Manifest,
  shardFamily: RelationshipFamily | 'all',
  shardKey: string,
  searchOptions: SixDegreesOptions,
  workerClientRef: { current: EntitiesWorkerClient | null },
  fallbackSessionRef: { current: { key: string; session: GraphSession } | null },
  nextReqId: (prefix: string) => string,
  onFirstLoadNote: () => void
): Promise<SixDegreesSearchResult> {
  if (typeof Worker !== 'undefined') {
    if (!workerClientRef.current) workerClientRef.current = createEntitiesWorkerClient();
    const client = workerClientRef.current;
    if (client.getLoadedShardKey() !== shardKey) {
      onFirstLoadNote();
      const loadRes = await client.call({
        type: 'load-manifest-shard',
        requestId: nextReqId('load'),
        shardKey,
        manifest,
        family: shardFamily,
      });
      if (loadRes.type === 'error') throw new Error(loadRes.message);
      client.setLoadedShardKey(shardKey);
    }
    const pathRes = await client.call({
      type: 'search-paths',
      requestId: nextReqId('paths'),
      shardKey,
      options: searchOptions,
    });
    if (pathRes.type === 'error') throw new Error(pathRes.message);
    if (pathRes.type === 'paths-result') return pathRes.result;
  }

  let session: GraphSession;
  if (fallbackSessionRef.current?.key === shardKey) {
    session = fallbackSessionRef.current.session;
  } else {
    session = await openGraphSession(manifest, shardFamily);
    fallbackSessionRef.current = { key: shardKey, session };
  }
  return session.findPaths(searchOptions);
}

export function SixDegreesView({
  manifest,
  srcEntityId,
  dstEntityId,
  examples,
  remoteWorkerUrl,
  onUpdateQuery,
}: SixDegreesViewProps) {
  const [src, setSrc] = useState(() => pickedFrom(srcEntityId));
  const [dst, setDst] = useState(() => pickedFrom(dstEntityId));
  const [userSelectedGroups, setUserSelectedGroups] = useState<RelationshipGroup[] | null>(null);
  const canSearchAll = !manifest?.graphArtifacts || fitsInBrowser(manifest, 'all');
  // The same array until the choice changes: a search runs again whenever this does.
  const selectedGroups = userSelectedGroups ?? ANY_KIND;
  const [includeAssumedOpen, setIncludeAssumedOpen] = useState(false);
  const [limits, setLimits] = useState<PathLimits>({ minHops: 1 });
  const [maxHops, setMaxHops] = useState(MOST_STEPS);
  const [loading, setLoading] = useState(false);
  const [statusNote, setStatusNote] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [result, setResult] = useState<{
    manifest: PublicationV2Manifest;
    asOfYear?: number;
    found: SixDegreesSearchResult;
    searched: readonly SearchedKind[];
  } | null>(null);
  const groups = loadableGroups(manifest);
  const browserCanLoad = manifest?.graphArtifacts ? hasBrowserLoadableGraphShard(manifest) : true;

  const workerClientRef = useRef<EntitiesWorkerClient | null>(null);
  const fallbackSessionRef = useRef<{ key: string; session: GraphSession } | null>(null);
  const liveAbortRef = useRef<AbortController | null>(null);
  const reqSeqRef = useRef(0);
  const searchSeqRef = useRef(0);

  useEffect(() => {
    // Keeps the text of a name that the reader just chose.
    setSrc((prev) => (prev.entityId === srcEntityId ? prev : pickedFrom(srcEntityId)));
    setDst((prev) => (prev.entityId === dstEntityId ? prev : pickedFrom(dstEntityId)));
  }, [srcEntityId, dstEntityId]);

  useEffect(() => {
    setUserSelectedGroups(null);
  }, [manifest?.releaseId]);

  useEffect(() => {
    return () => {
      liveAbortRef.current?.abort();
      workerClientRef.current?.reset('SixDegreesView unmounted');
      workerClientRef.current = null;
    };
  }, []);

  function toggleGroup(group: RelationshipGroup) {
    setUserSelectedGroups((prev) => {
      const base = prev ?? selectedGroups;
      if (!canSearchAll) return [group];
      return base.includes(group) ? base.filter((id) => id !== group) : [...base, group];
    });
  }

  const runSearch = useCallback(
    async (srcId: string, dstId: string) => {
      const searchSeq = ++searchSeqRef.current;
      setResult(null);
      setStatusNote(null);
      const cleanSrc = srcId.trim();
      const cleanDst = dstId.trim();
      if (!isValidEntityId(cleanSrc) || !isValidEntityId(cleanDst)) {
        setLoading(false);
        setErrorMsg('Choose both names from the suggestions that appear as you type.');
        return;
      }
      if (!manifest) {
        setLoading(false);
        setErrorMsg('The data is still loading. Try again in a moment.');
        return;
      }

      setLoading(true);
      setErrorMsg(null);

      const candidateGraphApiUrl = resolveCandidateGraphApiUrl(manifest, remoteWorkerUrl);
      const searchOptions = {
        ...limits,
        strictTransit: true,
        srcEntityId: cleanSrc,
        dstEntityId: cleanDst,
        maxHops,
        includeAssumedOpen,
        relationshipGroups: selectedGroups.length > 0 ? selectedGroups : undefined,
      };

      let endDateUnverified = false;
      try {
        liveAbortRef.current?.abort();
        const liveController = new AbortController();
        liveAbortRef.current = liveController;
        const liveFound = await queryDdkGraphPaths(candidateGraphApiUrl, searchOptions, { signal: liveController.signal })
          .catch((err: unknown) => {
            // A dated search cannot use the current release. Never retry a privacy refusal.
            if (!serviceUnavailable(err) || limits.asOfYear !== undefined || !manifest.graphArtifacts) throw err;
            endDateUnverified = err instanceof UnverifiedEndDateError;
            console.warn('[SixDegreesView] Using the published graph', {
              errorClass: err instanceof Error ? err.name : 'UnknownError',
            });
            return null;
          });
        if (liveController.signal.aborted || searchSeq !== searchSeqRef.current) return;
        if (liveFound) {
          setResult({ manifest, asOfYear: limits.asOfYear, found: liveFound, searched: [] });
          return;
        }
        const queue = buildShardQueue(manifest, selectedGroups, canSearchAll);
        const searched: SearchedKind[] = [];
        for (const kind of queue) {
          const shardFamily = kind?.family ?? 'all';
          const found = await querySixDegreesPaths(
            manifest,
            shardFamily,
            `${manifest.releaseId}:${manifest.lockSha256}:${shardFamily}`,
            kind ? { ...searchOptions, relationshipFamilies: [kind.family] } : searchOptions,
            workerClientRef,
            fallbackSessionRef,
            (prefix) => `${prefix}-${++reqSeqRef.current}`,
            () => setStatusNote(kind ? `Loading “${kind.label}”…` : 'Loading the connections…')
          );
          if (searchSeq !== searchSeqRef.current) return;
          if (kind) searched.push(kind);
          setResult({ manifest, found, searched: [...searched] });
          if (found.paths.length > 0) break;
        }
        setStatusNote(null);
      } catch (err) {
        if (searchSeq !== searchSeqRef.current) return;
        workerClientRef.current?.setLoadedShardKey(null);
        setResult(null);
        setStatusNote(null);
        if (endDateUnverified || err instanceof UnverifiedEndDateError) {
          setErrorMsg('End date unverified. Try again without past roles and filings with no end date.');
        } else if (limits.asOfYear !== undefined && serviceUnavailable(err)) {
          setErrorMsg('A search by year needs the live service. Try again later or choose Current to search the downloaded records.');
        } else {
          setErrorMsg(formatEntitiesErrorForReader(err, 'this search'));
        }
      } finally {
        if (searchSeq === searchSeqRef.current) setLoading(false);
      }
    },
    [manifest, selectedGroups, maxHops, includeAssumedOpen, remoteWorkerUrl, limits]
  );

  useEffect(() => {
    if (manifest && isValidEntityId(srcEntityId) && isValidEntityId(dstEntityId)) {
      void runSearch(srcEntityId, dstEntityId);
    }
  }, [manifest, srcEntityId, dstEntityId, runSearch]);

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    const isPair = Boolean(src.entityId && dst.entityId);
    const isNewPair = src.entityId !== srcEntityId || dst.entityId !== dstEntityId;
    // A new pair goes into the address, and the search follows from there.
    if (isPair && isNewPair) onUpdateQuery(src.entityId, dst.entityId);
    if (!isPair || !manifest || !isNewPair) void runSearch(src.entityId, dst.entityId);
  }

  return (
    <div className="space-y-6">
      <SixDegreesSearchForm
        src={src}
        dst={dst}
        groups={groups}
        isOneKindOnly={!canSearchAll}
        allKindsBytes={loadableFamilies(manifest).reduce(
          (bytes, { id }) => bytes + (manifest?.graphArtifacts?.familyShards[id]?.topology.bytes ?? 0),
          0
        )}
        selectedGroups={selectedGroups}
        includeAssumedOpen={includeAssumedOpen}
        maxHops={maxHops}
        loading={loading}
        examples={examples}
        onSrcChange={setSrc}
        onDstChange={setDst}
        onSwap={() => {
          setSrc(dst);
          setDst(src);
        }}
        onToggleGroup={toggleGroup}
        onAnyGroup={() => setUserSelectedGroups(null)}
        onToggleAssumedOpen={setIncludeAssumedOpen}
        limits={limits}
        onLimitsChange={(next) => {
          setLimits(next);
          setMaxHops((prev) => Math.max(prev, next.minHops));
          if (next.asOfYear !== undefined) setUserSelectedGroups(null);
        }}
        onMaxHopsChange={(n) => setMaxHops(Math.max(n, limits.minHops))}
        onSubmit={handleSubmit}
      />

      {!browserCanLoad && !errorMsg && (
        <Notice tone="info" role="note" title="This version is too large for browser search">
          <p className="text-sm">
            The connection files in this version exceed the browser memory limit, so multi-step path
            searches need a server connection. You can still look up any company, agency or public
            official directly in “Look up a name”.
          </p>
        </Notice>
      )}

      {errorMsg && (
        <AsyncState
          kind="failed"
          subject="this search"
          title={errorMsg.startsWith('Choose both') ? 'Two names are needed' : 'The search did not finish'}
          detail={errorMsg}
          retryable={false}
        />
      )}

      {statusNote && (
        <AsyncState kind="loading" title={statusNote} subject="connections" variant="rows" rows={2} />
      )}

      {result && result.manifest === manifest && !loading &&
        result.found.srcEntityId === src.entityId && result.found.dstEntityId === dst.entityId && (
        <SixDegreesResultsPanel
          asOfYear={result.asOfYear}
          result={result.found}
          searched={result.searched}
          maxHops={maxHops}
          manifest={result.manifest}
          canRetryAllFilters={!includeAssumedOpen}
          onRetryAllFilters={() => {
            setIncludeAssumedOpen(true);
            setUserSelectedGroups(null);
            setMaxHops(MOST_STEPS);
          }}
        />
      )}
    </div>
  );
}
