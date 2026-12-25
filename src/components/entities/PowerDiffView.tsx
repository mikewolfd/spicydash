import { useEffect, useMemo, useState } from 'react';
import { ArrowRight, GitBranch, Search, ShieldAlert } from 'lucide-react';
import {
  DEFAULT_SPICYENTITIES_ORIGIN,
  SPICYENTITIES_POWER_DIFF_INDEX_URL,
} from '../../config/catalogUrls.ts';
import type {
  PowerDiffEdgeChange,
  PowerDiffIndexEntry,
  PowerDiffV1,
  PublicationV2Manifest,
} from '../../types/spicyEntities.ts';
import { isPlainLeftClick } from '../../utils/destinationModel.ts';
import {
  entitiesRouteHref,
  formatEntitiesErrorForReader,
  formatEntityRelLabel,
  formatMergeReason,
  formatReleaseName,
} from '../../utils/entities/format.ts';
import { fetchPowerDiff, fetchPowerDiffIndex } from '../../utils/entities/powerDiff.ts';
import { formatRecordDate } from '../../utils/recordDates.ts';
import { AsyncState } from '../ui/AsyncState.tsx';
import { Card } from '../ui/Card.tsx';
import { SelectField } from '../ui/ControlRow.tsx';
import { FilterChip } from '../ui/FilterChip.tsx';
import { Notice } from '../ui/Notice.tsx';
import { StatusBadge, type StatusTone } from '../ui/StatusBadge.tsx';
import { EvidenceReceiptList } from './EvidenceReceiptList.tsx';

export interface PowerDiffViewProps {
  manifest: PublicationV2Manifest | null;
  onNavigateEntity: (entityId: string) => void;
}

type DiffTabId =
  | 'ownership'
  | 'lobbying'
  | 'sanctions_exclusions'
  | 'leadership'
  | 'redirects_splits';

const DIFF_TABS: readonly { id: DiffTabId; label: string }[] = [
  { id: 'ownership', label: 'Ownership' },
  { id: 'lobbying', label: 'Lobbying and foreign agents' },
  { id: 'sanctions_exclusions', label: 'Sanctions and contract bans' },
  { id: 'leadership', label: 'Boards and officers' },
  { id: 'redirects_splits', label: 'Merged or split records' },
];

const count = (value: number): string => value.toLocaleString('en-US');

function changeKindBadge(kind: string): { label: string; tone: StatusTone } {
  switch (kind) {
    case 'added':
      return { label: 'New in the data', tone: 'ok' };
    case 'ended':
      return { label: 'Ended', tone: 'warn' };
    case 'reopened':
      return { label: 'Active again', tone: 'info' };
    case 'newly_conflicted':
      return { label: 'Sources now disagree', tone: 'err' };
    default:
      return { label: formatEntityRelLabel(kind), tone: 'neutral' };
  }
}

function EdgeChangeRow({
  change,
  destructiveTone,
  onNavigateEntity,
}: {
  change: PowerDiffEdgeChange;
  destructiveTone: boolean;
  onNavigateEntity: (id: string) => void;
}) {
  const badge = changeKindBadge(change.change_kind);
  const isAlert = destructiveTone || Boolean(change.conflict);
  return (
    <li
      className={`rounded-md border p-3.5 ${
        isAlert ? 'border-err-line bg-err-bg' : 'border-line bg-card'
      }`}
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5 text-sm">
          <StatusBadge
            tone={badge.tone}
            icon={
              change.change_kind === 'newly_conflicted' ? (
                <ShieldAlert className="h-3 w-3" aria-hidden="true" />
              ) : undefined
            }
          >
            {badge.label}
          </StatusBadge>
          <a
            href={entitiesRouteHref({ entityId: change.subject.entity_id })}
            className="font-semibold text-link hover:underline underline-offset-2"
            onClick={(e) => {
              if (!isPlainLeftClick(e)) return;
              e.preventDefault();
              onNavigateEntity(change.subject.entity_id);
            }}
          >
            {change.subject.canonical_name}
          </a>
          <span className="font-medium text-ink-secondary">
            {formatEntityRelLabel(change.relationship_type)}
          </span>
          <ArrowRight className="h-3.5 w-3.5 text-ink-muted shrink-0" aria-hidden="true" />
          <a
            href={entitiesRouteHref({ entityId: change.object.entity_id })}
            className="font-semibold text-link hover:underline underline-offset-2"
            onClick={(e) => {
              if (!isPlainLeftClick(e)) return;
              e.preventDefault();
              onNavigateEntity(change.object.entity_id);
            }}
          >
            {change.object.canonical_name}
          </a>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <StatusBadge tone="ok">Official filing</StatusBadge>
          {change.assumed_open && <StatusBadge tone="warn">May have ended</StatusBadge>}
        </div>
      </div>

      <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-ink-secondary">
        <code className="font-mono text-ink-muted civic-id-wrap">{change.subject.entity_id}</code>
        <span aria-hidden="true">→</span>
        <code className="font-mono text-ink-muted civic-id-wrap">{change.object.entity_id}</code>
        {change.valid_from && (
          <>
            <span aria-hidden="true">·</span>
            <span>From {formatRecordDate(change.valid_from)}</span>
          </>
        )}
        {change.valid_through && (
          <>
            <span aria-hidden="true">·</span>
            <span>Through {formatRecordDate(change.valid_through)}</span>
          </>
        )}
      </div>

      <EvidenceReceiptList locators={change.locators} basis="primary" />
    </li>
  );
}

function PowerDiffRedirectsPanel({
  redirects,
  splits,
  onNavigateEntity,
}: {
  redirects: PowerDiffV1['entities_redirected'];
  splits: PowerDiffV1['entities_split'];
  onNavigateEntity: (entityId: string) => void;
}) {
  return (
    <div className="space-y-6">
      <section className="space-y-3">
        <h3 className="font-editorial text-lg text-ink">Records merged into another ({redirects.length})</h3>
        {redirects.length === 0 ? (
          <p className="text-sm text-ink-secondary">No records were merged between these two versions.</p>
        ) : (
          <ul className="space-y-2.5">
            {redirects.map((item) => (
              <li
                key={`${item.superseded_id}-${item.current_id}`}
                className="rounded-md border border-line bg-card p-3.5 space-y-1.5"
              >
                <div className="flex flex-wrap items-center gap-2 text-sm">
                  <StatusBadge tone="info" icon={<GitBranch className="h-3 w-3" aria-hidden="true" />}>
                    Now part of
                  </StatusBadge>
                  <code className="font-mono text-xs text-ink-muted civic-id-wrap">{item.superseded_id}</code>
                  <ArrowRight className="h-3.5 w-3.5 text-ink-muted" aria-hidden="true" />
                  <a
                    href={entitiesRouteHref({ entityId: item.current_id })}
                    className="font-semibold text-link hover:underline underline-offset-2"
                    onClick={(e) => {
                      if (!isPlainLeftClick(e)) return;
                      e.preventDefault();
                      onNavigateEntity(item.current_id);
                    }}
                  >
                    {item.canonical_name || item.current_id}
                  </a>
                  <code className="font-mono text-xs text-ink-muted civic-id-wrap">{item.current_id}</code>
                </div>
                {item.reason && <p className="text-xs text-ink-secondary">Reason: {formatMergeReason(item.reason)}</p>}
                {item.locators && item.locators.length > 0 && (
                  <EvidenceReceiptList locators={item.locators} basis="primary" />
                )}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="space-y-3">
        <h3 className="font-editorial text-lg text-ink">Records split into several ({splits.length})</h3>
        {splits.length === 0 ? (
          <p className="text-sm text-ink-secondary">No records were split between these two versions.</p>
        ) : (
          <ul className="space-y-2.5">
            {splits.map((item) => (
              <li key={item.entity_id} className="rounded-md border border-line bg-card p-3.5 space-y-1.5">
                <div className="flex flex-wrap items-center gap-2 text-sm">
                  <StatusBadge tone="warn">Split</StatusBadge>
                  <code className="font-mono text-xs text-ink civic-id-wrap">{item.entity_id}</code>
                  {item.entity_kind && (
                    <span className="text-xs text-ink-muted">({formatEntityRelLabel(item.entity_kind).toLowerCase()})</span>
                  )}
                  <ArrowRight className="h-3.5 w-3.5 text-ink-muted" aria-hidden="true" />
                  <div className="flex flex-wrap gap-1.5">
                    {item.split_successors.map((succ) => (
                      <a
                        key={succ}
                        href={entitiesRouteHref({ entityId: succ })}
                        className="rounded-sm border border-line bg-subtle px-2 py-0.5 font-mono text-xs text-link hover:border-accent-line hover:underline underline-offset-2 civic-id-wrap"
                        onClick={(e) => {
                          if (!isPlainLeftClick(e)) return;
                          e.preventDefault();
                          onNavigateEntity(succ);
                        }}
                      >
                        {succ}
                      </a>
                    ))}
                  </div>
                </div>
                {item.reason && <p className="text-xs text-ink-secondary">Reason: {formatMergeReason(item.reason)}</p>}
                {item.locators && item.locators.length > 0 && (
                  <EvidenceReceiptList locators={item.locators} basis="primary" />
                )}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

function PowerDiffSummaryAndToolbar({
  diff,
  activeTab,
  tabCounts,
  filterQuery,
  onSelectTab,
  onFilterChange,
}: {
  diff: PowerDiffV1;
  activeTab: DiffTabId;
  tabCounts: Record<DiffTabId, number>;
  filterQuery: string;
  onSelectTab: (tab: DiffTabId) => void;
  onFilterChange: (next: string) => void;
}) {
  return (
    <>
      <Card padding="compact" className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="space-y-1 min-w-0">
          <span className="text-xs font-semibold text-ink-muted">Versions compared</span>
          <p className="flex flex-wrap items-center gap-1.5 text-xs text-ink civic-id-wrap">
            <span title={diff.prev_release.release_id}>{formatReleaseName(diff.prev_release.release_id)}</span>
            <ArrowRight className="h-3.5 w-3.5 text-ink-muted shrink-0" aria-hidden="true" />
            <span title={diff.curr_release.release_id}>{formatReleaseName(diff.curr_release.release_id)}</span>
          </p>
        </div>
        <div className="space-y-1">
          <span className="text-xs font-semibold text-ink-muted">Connections</span>
          <p className="text-xs text-ink-secondary tabular-nums">
            {count(diff.summary.edges_added)} new in the data · {count(diff.summary.edges_ended)} ended ·{' '}
            {count(diff.summary.edges_reopened)} active again · {count(diff.summary.edges_newly_conflicted)} that
            sources now disagree on
          </p>
        </div>
        <div className="space-y-1">
          <span className="text-xs font-semibold text-ink-muted">Organizations and people</span>
          <p className="text-xs text-ink-secondary tabular-nums">
            {count(diff.summary.entities_added)} new in the data · {count(diff.summary.entities_redirected)} merged ·{' '}
            {count(diff.summary.entities_split)} split
          </p>
        </div>
      </Card>

      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2" role="tablist" aria-label="Kinds of change">
          {DIFF_TABS.map((tab) => (
            <FilterChip
              key={tab.id}
              role="tab"
              label={tab.label}
              count={tabCounts[tab.id]}
              selected={activeTab === tab.id}
              onClick={() => onSelectTab(tab.id)}
            />
          ))}
        </div>

        <div className="flex items-center gap-2 rounded-md border border-line-strong bg-card px-3 h-10 lg:w-72 shrink-0">
          <Search className="h-4 w-4 text-ink-muted shrink-0" aria-hidden="true" />
          <label htmlFor="se-diff-filter-input" className="sr-only">
            Filter changes by name or ID
          </label>
          <input
            id="se-diff-filter-input"
            type="search"
            value={filterQuery}
            onChange={(e) => onFilterChange(e.target.value)}
            placeholder="Filter by name or ID…"
            className="w-full bg-card text-sm text-ink focus:outline-none"
          />
        </div>
      </div>
    </>
  );
}

export function PowerDiffView({ manifest, onNavigateEntity }: PowerDiffViewProps) {
  const [entries, setEntries] = useState<PowerDiffIndexEntry[]>([]);
  const [selectedUrl, setSelectedUrl] = useState('');
  const [diff, setDiff] = useState<PowerDiffV1 | null>(null);
  const [activeTab, setActiveTab] = useState<DiffTabId>('ownership');
  const [filterQuery, setFilterQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const indexUrl = manifest?.powerDiff?.indexUrl ?? SPICYENTITIES_POWER_DIFF_INDEX_URL;
  const expectedOrigin = useMemo(() => {
    try {
      return new URL(indexUrl).origin;
    } catch {
      // Expected: fall back to the default SpicyEntities catalog origin.
      return DEFAULT_SPICYENTITIES_ORIGIN;
    }
  }, [indexUrl]);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setErrorMsg(null);

    fetchPowerDiffIndex(indexUrl, { signal: controller.signal })
      .then((idx) => {
        if (controller.signal.aborted) return;
        setEntries(idx.entries);
        if (idx.entries.length > 0) setSelectedUrl(idx.entries[0].url);
        else if (manifest?.powerDiff?.latestUrl) setSelectedUrl(manifest.powerDiff.latestUrl);
        else setLoading(false);
      })
      .catch((err) => {
        if (controller.signal.aborted) return;
        if (manifest?.powerDiff?.latestUrl) {
          setEntries([]);
          setSelectedUrl(manifest.powerDiff.latestUrl);
        } else {
          setErrorMsg(formatEntitiesErrorForReader(err, 'the list of changes'));
          setLoading(false);
        }
      });

    return () => controller.abort();
  }, [indexUrl, manifest]);

  useEffect(() => {
    if (!selectedUrl) return;
    const controller = new AbortController();
    const selectedEntry = entries.find((e) => e.url === selectedUrl);
    setLoading(true);
    setErrorMsg(null);

    const expectedSha256 =
      selectedEntry?.sha256 ??
      (selectedUrl === manifest?.powerDiff?.latestUrl ? manifest?.powerDiff?.latestSha256 : undefined);

    fetchPowerDiff(selectedUrl, expectedOrigin, { signal: controller.signal, expectedSha256 })
      .then((payload) => {
        if (!controller.signal.aborted) {
          setDiff(payload);
          setLoading(false);
        }
      })
      .catch((err) => {
        if (!controller.signal.aborted) {
          setDiff(null);
          setErrorMsg(formatEntitiesErrorForReader(err, 'this list of changes'));
          setLoading(false);
        }
      });

    return () => controller.abort();
  }, [selectedUrl, entries, expectedOrigin, manifest]);

  const tabCounts = useMemo<Record<DiffTabId, number>>(() => {
    if (!diff) {
      return {
        ownership: 0,
        lobbying: 0,
        sanctions_exclusions: 0,
        leadership: 0,
        redirects_splits: 0,
      };
    }
    return {
      ownership: diff.summary.ownership_changes,
      lobbying: diff.summary.lobbying_changes,
      sanctions_exclusions: diff.summary.sanctions_exclusions_changes,
      leadership: diff.summary.leadership_changes,
      redirects_splits: diff.summary.entities_redirected + diff.summary.entities_split,
    };
  }, [diff]);

  const normalizedFilter = filterQuery.trim().toLowerCase();

  const filteredBucketRows = useMemo(() => {
    if (!diff || activeTab === 'redirects_splits') return [];
    const list = diff.buckets[activeTab] ?? [];
    if (!normalizedFilter) return list;
    return list.filter(
      (item) =>
        item.subject.canonical_name.toLowerCase().includes(normalizedFilter) ||
        item.subject.entity_id.toLowerCase().includes(normalizedFilter) ||
        item.object.canonical_name.toLowerCase().includes(normalizedFilter) ||
        item.object.entity_id.toLowerCase().includes(normalizedFilter) ||
        item.relationship_type.toLowerCase().includes(normalizedFilter)
    );
  }, [diff, activeTab, normalizedFilter]);

  const filteredRedirects = useMemo(() => {
    if (!diff) return [];
    if (!normalizedFilter) return diff.entities_redirected;
    return diff.entities_redirected.filter(
      (r) =>
        r.superseded_id.toLowerCase().includes(normalizedFilter) ||
        r.current_id.toLowerCase().includes(normalizedFilter) ||
        (r.canonical_name ?? '').toLowerCase().includes(normalizedFilter)
    );
  }, [diff, normalizedFilter]);

  const filteredSplits = useMemo(() => {
    if (!diff) return [];
    if (!normalizedFilter) return diff.entities_split;
    return diff.entities_split.filter(
      (s) =>
        s.entity_id.toLowerCase().includes(normalizedFilter) ||
        s.split_successors.some((id) => id.toLowerCase().includes(normalizedFilter)) ||
        (s.canonical_name ?? '').toLowerCase().includes(normalizedFilter) ||
        (s.entity_kind ?? '').toLowerCase().includes(normalizedFilter)
    );
  }, [diff, normalizedFilter]);

  return (
    <div className="space-y-6">
      <Card as="section" className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div className="space-y-1.5 min-w-0">
          <p className="text-xs font-semibold text-ink-muted">Power-Diff</p>
          <h2 className="font-editorial font-normal text-xl sm:text-2xl text-ink">
            What changed since the last version
          </h2>
          <p className="max-w-2xl text-sm text-ink-secondary leading-relaxed">
            Owners, lobbying, sanctions and board members that differ between two versions of our data.
            “New in the data” can mean that something just happened, or that we just added its source.
          </p>
        </div>

        {entries.length > 0 && (
          <label className="min-w-0 max-w-full space-y-1 text-xs font-semibold text-ink-secondary">
            <span className="block">Compare versions</span>
            <SelectField
              className="w-full max-w-full min-w-0"
              value={selectedUrl}
              onChange={(e) => setSelectedUrl(e.target.value)}
            >
              {entries.map((entry) => (
                <option key={entry.url} value={entry.url}>
                  {formatReleaseName(entry.prevReleaseId)} → {formatReleaseName(entry.currReleaseId)}
                </option>
              ))}
            </SelectField>
          </label>
        )}
      </Card>

      {loading && (
        <AsyncState
          kind="loading"
          subject="the list of changes"
          variant="cards"
          rows={3}
        />
      )}

      {errorMsg && !loading && (
        <Notice tone="warn" title="The list of changes did not load">
          <p className="text-sm">{errorMsg}</p>
        </Notice>
      )}

      {diff && !loading && (
        <div className="space-y-5">
          <PowerDiffSummaryAndToolbar
            diff={diff}
            activeTab={activeTab}
            tabCounts={tabCounts}
            filterQuery={filterQuery}
            onSelectTab={setActiveTab}
            onFilterChange={setFilterQuery}
          />

          <section role="tabpanel" className="space-y-4">
            {activeTab !== 'redirects_splits' ? (
              filteredBucketRows.length === 0 ? (
                <Card>
                  <p className="text-sm text-ink-secondary">
                    No changes of this kind match.
                  </p>
                </Card>
              ) : (
                <ul className="space-y-2.5">
                  {filteredBucketRows.map((change) => (
                    <EdgeChangeRow
                      key={`${change.change_kind}-${change.relationship_key}`}
                      change={change}
                      destructiveTone={activeTab === 'sanctions_exclusions'}
                      onNavigateEntity={onNavigateEntity}
                    />
                  ))}
                </ul>
              )
            ) : (
              <PowerDiffRedirectsPanel
                redirects={filteredRedirects}
                splits={filteredSplits}
                onNavigateEntity={onNavigateEntity}
              />
            )}
          </section>
        </div>
      )}
    </div>
  );
}
