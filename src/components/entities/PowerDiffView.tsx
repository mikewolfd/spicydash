import { creditsOf } from '../../utils/entities/publicRecords';
import { RecordCredits } from '../ui/RecordEvidence';
import { useEffect, useId, useMemo, useState, type KeyboardEvent, type ReactNode } from 'react';
import { DEFAULT_SPICYENTITIES_ORIGIN } from '../../config/catalogUrls.ts';
import { RELATIONSHIP_GROUPS, RELATIONSHIP_LISTS, relationshipGroupOf } from '../../data/connectionGroups.ts';
import type {
  PowerDiffEdgeChange,
  PowerDiffIndexEntry,
  PowerDiffV1,
  PublicationV2Manifest,
} from '../../types/spicyEntities.ts';
import {
  formatEntitiesErrorForReader,
  formatEntityDateSpan,
  formatEntityName,
  formatEntityRelLabel,
  formatEntitySource,
  formatMergeReason,
  formatReleaseName,
} from '../../utils/entities/format.ts';
import { fetchPowerDiff, powerDiffChoices } from '../../utils/entities/powerDiff.ts';
import { countOf } from '../../utils/joinNames.ts';
import { formatRecordDate } from '../../utils/recordDates.ts';
import { AsyncState } from '../ui/AsyncState.tsx';
import { SelectField, TextInput } from '../ui/ControlRow.tsx';
import { CopyButton } from '../ui/CopyButton.tsx';
import { FilterChip } from '../ui/FilterChip.tsx';
import { Notice } from '../ui/Notice.tsx';
import { SectionHeader } from '../ui/SectionHeader.tsx';
import { StatGrid } from '../ui/StatGrid.tsx';
import { StatTile } from '../ui/StatTile.tsx';
import { StatusBadge } from '../ui/StatusBadge.tsx';
import { GlossaryText } from '../ui/TermDef.tsx';
import { ConnectionBadges, LIST_ROW_CLASS } from './ConnectionRow.tsx';
import { EntityLink, EntityLinkById } from './EntityLink.tsx';
import { EvidenceReceiptList } from './EvidenceReceiptList.tsx';
import { ListCard } from './ListCard.tsx';
import { MetaLine } from './MetaLine.tsx';

export interface PowerDiffViewProps {
  manifest: PublicationV2Manifest | null;
  latestOnly?: boolean;
  fetchImpl?: typeof fetch;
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
  { id: 'sanctions_exclusions', label: 'Sanctions and enforcement' },
  { id: 'leadership', label: 'Jobs, boards and campaigns' },
  { id: 'redirects_splits', label: 'Merged or split records' },
];

const ROWS_AT_FIRST = 10;

/** Only an unusual change needs a badge: most connections are new in the data. */
function ChangeBadge({ kind }: { kind: string }) {
  switch (kind) {
    case 'added':
      return null;
    case 'ended':
      return <StatusBadge tone="warn">No longer listed</StatusBadge>;
    case 'reopened':
      return <StatusBadge tone="info">Active again</StatusBadge>;
    case 'newly_conflicted':
      return <StatusBadge tone="err">Sources now disagree</StatusBadge>;
    default:
      return <StatusBadge>{formatEntityRelLabel(kind)}</StatusBadge>;
  }
}

/** "Subsidiary of" between two names is "subsidiary of". "SEC adviser of" keeps its capitals. */
const midSentence = (label: string): string => label.replace(/^[A-Z](?=[a-z\s])/, (first) => first.toLowerCase());

function EdgeChangeRow({ change }: { change: PowerDiffEdgeChange }) {
  const { subject, object } = change;
  return (
    <li className={LIST_ROW_CLASS}>
      <EvidenceReceiptList
        locators={change.locators}
        summaryLabel="Filings"
        about={`${formatEntityName(subject.canonical_name)} and ${formatEntityName(object.canonical_name)}`}
        heading={
          <div className="min-w-0 space-y-1">
            <p className="text-sm leading-relaxed text-ink-secondary">
              <EntityLink entityId={subject.entity_id} name={subject.canonical_name} />{' '}
              <GlossaryText text={midSentence(formatEntityRelLabel(change.relationship_type))} />{' '}
              <EntityLink entityId={object.entity_id} name={object.canonical_name} />
            </p>
            <div className="flex flex-wrap gap-2 empty:hidden">
              <ChangeBadge kind={change.change_kind} />
              <ConnectionBadges assumedOpen={change.assumed_open && !change.valid_through} />
            </div>
          </div>
        }
      >
        <MetaLine
          parts={[
            (change.valid_from || change.valid_through) &&
              formatEntityDateSpan(
                change.valid_from ?? null,
                change.valid_through ?? null,
                change.is_current ?? false,
                null,
                change.asserted_by,
                Boolean(change.assumed_open)
              ),
            change.asserted_by && formatEntitySource(change.asserted_by),
          ]}
        />
      </EvidenceReceiptList>
    </li>
  );
}

/** One list for each group of connections, so that new board seats are not mixed with new campaign committees. */
function EdgeChanges({
  title,
  note,
  changes,
}: {
  title: string;
  note: string;
  changes: readonly PowerDiffEdgeChange[];
}) {
  const lists = RELATIONSHIP_LISTS.map((id) => ({
    id,
    title: RELATIONSHIP_GROUPS.find((group) => group.id === id)?.title ?? 'Other connections',
    items: changes.filter((change) => (relationshipGroupOf(change.relationship_type)?.id ?? 'other') === id),
  })).filter(({ items }) => items.length > 0);
  const shown = lists.length > 1 ? lists : [{ id: 'all', title, items: changes }];
  return (
    <div className="space-y-4">
      {lists.length > 1 && <p className="text-sm text-ink-secondary">{note}</p>}
      {shown.map((list) => (
        <ListCard
          key={list.id}
          title={list.title}
          source="the filing beside each connection"
          note={lists.length > 1 ? `${countOf(list.items.length, 'change')} listed` : note}
          items={list.items}
          initial={ROWS_AT_FIRST}
          noun={['change', 'changes']}
          emptyText="No changes of this kind match."
          renderItem={(change) => (
            <EdgeChangeRow key={`${change.change_kind}-${change.relationship_key}`} change={change} />
          )}
        />
      ))}
    </div>
  );
}

function RecordChanges({
  redirects,
  splits,
}: {
  redirects: PowerDiffV1['entities_redirected'];
  splits: PowerDiffV1['entities_split'];
}) {
  return (
    <div className="space-y-6">
      <ListCard
        title="Records merged into another"
        items={redirects}
        initial={ROWS_AT_FIRST}
        noun={['record', 'records']}
        emptyText="No records were merged between these two versions."
        renderItem={(item) => (
          <li key={`${item.superseded_id}-${item.current_id}`} className={LIST_ROW_CLASS}>
            <p className="text-xs text-ink-secondary">
              <span className="font-mono civic-id-wrap">{item.superseded_id}</span> is now part of
            </p>
            <EntityLink
              entityId={item.current_id}
              name={item.canonical_name || item.current_id}
              className="inline-flex min-h-11 items-center text-sm font-semibold sm:min-h-6"
            />
            <MetaLine parts={[item.reason && `Reason: ${formatMergeReason(item.reason)}`]} />
            {item.locators && item.locators.length > 0 && <EvidenceReceiptList locators={item.locators} />}
          </li>
        )}
      />
      <ListCard
        title="Records split into several"
        items={splits}
        initial={ROWS_AT_FIRST}
        noun={['record', 'records']}
        emptyText="No records were split between these two versions."
        renderItem={(item) => (
          <li key={item.entity_id} className={LIST_ROW_CLASS}>
            <p className="text-xs text-ink-secondary">
              {item.canonical_name ? (
                formatEntityName(item.canonical_name)
              ) : (
                <span className="font-mono civic-id-wrap">{item.entity_id}</span>
              )}{' '}
              is now
            </p>
            <div className="flex flex-wrap gap-x-4">
              {item.split_successors.map((id) => (
                <EntityLinkById
                  key={id}
                  entityId={id}
                  className="inline-flex min-h-11 items-center text-sm font-semibold sm:min-h-6"
                />
              ))}
            </div>
            <MetaLine parts={[item.reason && `Reason: ${formatMergeReason(item.reason)}`]} />
            {item.locators && item.locators.length > 0 && <EvidenceReceiptList locators={item.locators} />}
          </li>
        )}
      />
    </div>
  );
}

/** The figures of a comparison. A kind of change that didn't happen has none. */
function ChangeFigures({ summary }: { summary: PowerDiffV1['summary'] }) {
  const figures: ReadonlyArray<readonly [label: string, value: number]> = [
    ['Connections added', summary.edges_added],
    ['Connections no longer listed', summary.edges_ended],
    ['Active again', summary.edges_reopened],
    ['Sources now disagree', summary.edges_newly_conflicted],
    ['Names added', summary.entities_added],
    ['Records merged', summary.entities_redirected],
    ['Records split', summary.entities_split],
  ];
  return (
    <StatGrid>
      {figures
        .filter(([, value]) => value > 0)
        .map(([label, value]) => (
          <StatTile key={label} label={label} value={value.toLocaleString('en-US')} />
        ))}
    </StatGrid>
  );
}

const releaseLabel = (release: PowerDiffV1['curr_release']): string =>
  release.published_at
    ? `${formatReleaseName(release.release_id).toLowerCase()} (${formatRecordDate(release.published_at.slice(0, 10), 'exact_day')})`
    : formatReleaseName(release.release_id).toLowerCase();

/** A receipt belongs to the full comparison, regardless of the selected tab or filter. */
function ChangeReceipt({ diff, url, sha256 }: { diff: PowerDiffV1; url: string; sha256: string }) {
  const text = [
    'File check for a list of changes',
    `From ${diff.prev_release.release_id} to ${diff.curr_release.release_id}`,
    url,
    `SHA-256 ${sha256}`,
  ].join('\n');
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-ink-secondary">
      <p className="min-w-0">File check (SHA-256): <code className="civic-id-wrap">{sha256}</code></p>
      <CopyButton size="compact" label="Copy file check" text={text} />
    </div>
  );
}

function ChangeTabs({ kinds, counts, active, select, children }: {
  kinds: typeof DIFF_TABS;
  counts: Record<DiffTabId, number>;
  active: DiffTabId;
  select: (id: DiffTabId) => void;
  children: ReactNode;
}) {
  const prefix = useId();
  function moveFocus(event: KeyboardEvent<HTMLDivElement>) {
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    const current = kinds.findIndex(({ id }) => id === active);
    const size = kinds.length;
    let next: number;
    switch (event.key) {
      case 'ArrowLeft': next = (current + size - 1) % size; break;
      case 'ArrowRight': next = (current + 1) % size; break;
      case 'Home': next = 0; break;
      case 'End': next = size - 1; break;
      default: return;
    }
    event.preventDefault();
    select(kinds[next].id);
    event.currentTarget.querySelectorAll<HTMLButtonElement>('[role="tab"]')[next].focus();
  }
  return (
    <div className="space-y-3">
      <div role="tablist" aria-label="Kinds of change" onKeyDown={moveFocus} className="flex flex-wrap gap-2">
        {kinds.map(({ id, label }) => (
          <FilterChip
            key={id}
            role="tab"
            id={`${prefix}-tab-${id}`}
            aria-controls={`${prefix}-panel-${id}`}
            tabIndex={active === id ? 0 : -1}
            selected={active === id}
            label={label}
            count={counts[id] || undefined}
            onClick={() => select(id)}
          />
        ))}
      </div>
      {kinds.map(({ id }) => (
        <div
          key={id}
          id={`${prefix}-panel-${id}`}
          role="tabpanel"
          aria-labelledby={`${prefix}-tab-${id}`}
          hidden={id !== active}
          className="space-y-4"
        >
          {id === active && children}
        </div>
      ))}
    </div>
  );
}

export function PowerDiffView(props: PowerDiffViewProps) {
  // A release change invalidates the selection, even if the next index fails.
  const { manifest, latestOnly } = props;
  return <PowerDiffPanel key={JSON.stringify([manifest?.releaseId, manifest?.powerDiff, latestOnly])} {...props} />;
}

function PowerDiffPanel({ manifest, latestOnly, fetchImpl }: PowerDiffViewProps) {
  const [entries, setEntries] = useState<PowerDiffIndexEntry[]>([]);
  const [selectedUrl, setSelectedUrl] = useState('');
  const [loaded, setLoaded] = useState<{ url: string; diff: PowerDiffV1; sha256?: string } | null>(null);
  const diff = loaded?.url === selectedUrl ? loaded.diff : null;
  const [chosenTab, setActiveTab] = useState<DiffTabId | null>(null);
  const [filterQuery, setFilterQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const expectedOrigin = manifest?.origin ?? DEFAULT_SPICYENTITIES_ORIGIN;
  const pointer = manifest?.powerDiff;
  useEffect(() => {
    const controller = new AbortController();
    if (latestOnly) {
      if (pointer?.latestUrl && pointer.latestSha256) setSelectedUrl(pointer.latestUrl);
      else {
        setErrorMsg('No verified comparison available.');
        setLoading(false);
      }
      return;
    }
    powerDiffChoices(pointer, expectedOrigin, { signal: controller.signal, fetchImpl })
      .then((choices) => {
        if (controller.signal.aborted) return;
        setEntries(choices.entries);
        setSelectedUrl(choices.selectedUrl);
      })
      .catch((err) => {
        if (controller.signal.aborted) return;
        setErrorMsg(formatEntitiesErrorForReader(err, 'the list of changes'));
        setLoading(false);
      });
    return () => controller.abort();
  }, [expectedOrigin, pointer, latestOnly, fetchImpl]);

  useEffect(() => {
    if (!selectedUrl) return;
    const controller = new AbortController();
    const selectedEntry = entries.find((e) => e.url === selectedUrl);
    setLoading(true);
    setLoaded(null);
    setErrorMsg(null);

    const expectedSha256 =
      selectedEntry?.sha256 ??
      (selectedUrl === pointer?.latestUrl ? pointer?.latestSha256 : undefined);

    fetchPowerDiff(selectedUrl, expectedOrigin, { signal: controller.signal, expectedSha256, fetchImpl })
      .then((payload) => {
        if (!controller.signal.aborted) {
          // Only a successful fetch has checked this digest against the response bytes.
          setLoaded({ url: selectedUrl, diff: payload, sha256: expectedSha256 });
          setActiveTab(null);
          setLoading(false);
        }
      })
      .catch((err) => {
        if (!controller.signal.aborted) {
          setLoaded(null);
          setErrorMsg(formatEntitiesErrorForReader(err, 'this list of changes'));
          setLoading(false);
        }
      });

    return () => controller.abort();
  }, [selectedUrl, entries, expectedOrigin, pointer, fetchImpl]);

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

  /** Lobbying also explains which links are still under review. */
  const kinds = DIFF_TABS.filter(({ id }) => id === 'lobbying' || tabCounts[id] > 0);

  const activeTab = chosenTab ?? kinds.find(({ id }) => tabCounts[id] > 0)?.id ?? 'lobbying';
  const normalizedFilter = filterQuery.trim().toLowerCase();

  const filteredBucketRows = useMemo(() => {
    if (!diff || activeTab === 'redirects_splits') return [];
    const list = diff.buckets[activeTab] ?? [];
    if (!normalizedFilter) return list;
    return list.filter(
      (item) =>
        item.subject.canonical_name.toLowerCase().includes(normalizedFilter) ||
        item.object.canonical_name.toLowerCase().includes(normalizedFilter) ||
        formatEntityRelLabel(item.relationship_type).toLowerCase().includes(normalizedFilter)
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

  const activeKind = DIFF_TABS.find(({ id }) => id === activeTab) ?? DIFF_TABS[0];
  const listed = diff && activeTab !== 'redirects_splits' ? (diff.buckets[activeTab] ?? []).length : 0;

  return (
    <div className="space-y-6">
      <SectionHeader
        title="What changed since the last version"
        subtitle={`${
          diff
            ? `The data went from ${releaseLabel(diff.prev_release)} to ${releaseLabel(diff.curr_release)}. `
            : ''
        }“Added” can mean a connection is new or we added a source. “No longer listed” can mean a source stopped reporting the connection even if it continues.`}
        action={
          entries.length > 1 && (
            <SelectField
              aria-label="Versions to compare"
              className="max-w-full"
              value={selectedUrl}
              onChange={(e) => setSelectedUrl(e.target.value)}
            >
              {entries.map((entry) => (
                <option key={entry.url} value={entry.url}>
                  {formatReleaseName(entry.prevReleaseId)} to {formatReleaseName(entry.currReleaseId).toLowerCase()}
                </option>
              ))}
            </SelectField>
          )
        }
      />

      {loading && <AsyncState kind="loading" subject="the list of changes" variant="cards" rows={3} />}

      {errorMsg && !loading && (
        <Notice tone="warn" title="The change feed is unavailable">
          <p>{errorMsg}</p>
        </Notice>
      )}

      {diff && !loading && (
        <>
          {!latestOnly && entries.length === 0 && (
            <p role="status" className="text-sm text-ink-secondary">
              The change history is unavailable. Showing the latest verified comparison only.
            </p>
          )}
          <RecordCredits credits={creditsOf(diff, manifest?.attrGroups)} />
          <ChangeFigures summary={diff.summary} />
          {loaded?.sha256 && <ChangeReceipt diff={diff} url={loaded.url} sha256={loaded.sha256} />}

          <ChangeTabs kinds={kinds} counts={tabCounts} active={activeTab} select={setActiveTab}>
            <TextInput
              type="search"
              aria-label="Filter this list by name"
              placeholder="Filter this list by name"
              value={filterQuery}
              onChange={(e) => setFilterQuery(e.target.value)}
              className="w-full sm:max-w-sm"
            />
            {activeTab === 'lobbying' && (
              <p role="note" className="rounded-md bg-warn-bg px-3 py-2 text-sm text-warn-ink">
                We link to Senate filings under the Lobbying Disclosure Act (LDA). An “affiliated organization”
                under section 4(b)(3) helped fund and direct a client’s lobbying. We hold back only those links
                while we check them against other filings.
              </p>
            )}
            {activeTab === 'redirects_splits' ? (
              <RecordChanges redirects={filteredRedirects} splits={filteredSplits} />
            ) : (
              <EdgeChanges
                key={`${selectedUrl}-${activeTab}-${normalizedFilter}`}
                title={activeKind.label}
                note={describeChanges({
                  total: tabCounts[activeTab],
                  listed,
                  matching: normalizedFilter ? filteredBucketRows.length : null,
                })}
                changes={filteredBucketRows}
              />
            )}
          </ChangeTabs>
        </>
      )}
    </div>
  );
}

/** How much of the changes the list holds. The data has only the first of each kind. */
function describeChanges({
  total,
  listed,
  matching,
}: {
  total: number;
  listed: number;
  /** Null without a filter. */
  matching: number | null;
}): string {
  const all = countOf(total, 'change');
  const held = listed < total ? `${all}. This list holds the first ${listed.toLocaleString('en-US')}.` : `${all}.`;
  return matching === null ? held : `${held} ${matching.toLocaleString('en-US')} of them match your filter.`;
}
