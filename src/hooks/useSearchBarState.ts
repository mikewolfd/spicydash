import { useEffect, useMemo, useRef, useState } from 'react';
import type { EntityArchetypeId } from '../types/navigation';
import type {
  InsightDashboard,
  LiveSearchMatch,
  MultiCatalogSearchResponse,
  TopicLens,
} from '../types/entities';
import { sanitizeExternalUrl } from '../utils/civicPrimitives';
import { detectQueryIntent } from '../utils/resolver';
import { lookupSearchAlias } from '../utils/searchIntelligence';
import { matchesBoundaryAwareQuery, matchesDashboard } from '../utils/searchMatching';
import { classifyFetchError, type SafeErrorInfo } from '../utils/userSafeError';
import { useIsPhone } from './useMediaQuery';
import { loadSearch, readLoadedSearch } from './searchRequests';
import { useSlowLoading } from './useSlowLoading';

const MIN_QUERY_CHARS = 2;
const NO_MATCHES: LiveSearchMatch[] = [];

export type SearchDropdownItem =
  | {
      kind: 'archetype';
      id: string;
      title: string;
      subtitle: string;
      categoryLabel: string;
      matchHint: string;
      archetype: EntityArchetypeId;
      entityKey: string;
      isIdentifier?: boolean;
      externalUrl?: string;
    }
  | {
      kind: 'insight';
      id: string;
      title: string;
      subtitle: string;
      categoryLabel: string;
      matchHint: string;
      insight: InsightDashboard;
    }
  | {
      kind: 'topic';
      id: string;
      title: string;
      subtitle: string;
      categoryLabel: string;
      matchHint: string;
      topic: TopicLens;
    };

export interface UseSearchBarStateOptions {
  value: string;
  insights: InsightDashboard[];
  topics?: TopicLens[];
  placeholder?: string;
  listboxId: string;
  onSubmit: (query: string) => void;
  onSelectInsight?: (insight: InsightDashboard) => void;
  onSelectTopic?: (topic: TopicLens) => void;
  onSelectArchetype?: (archetype: EntityArchetypeId, key: string, displayName?: string) => void;
}

function buildSearchSuggestions(
  trimmed: string,
  liveMatches: LiveSearchMatch[],
  insights: InsightDashboard[],
  topics: TopicLens[]
): SearchDropdownItem[] {
  if (!trimmed) return [];
  const items: SearchDropdownItem[] = [];
  const alias = lookupSearchAlias(trimmed);

  // Promote mapped CRS policy-area aliases first (e.g. "climate change" -> Environmental Protection)
  if (alias) {
    for (const t of alias.targets) {
      if (t.topicId) {
        const topic = topics.find((tl) => tl.id === t.topicId);
        if (topic && !items.some((x) => x.id === `topic-${topic.id}`)) {
          items.push({
            kind: 'topic',
            id: `topic-${topic.id}`,
            title: topic.name,
            subtitle: topic.subtitle,
            categoryLabel: 'Policy topic',
            matchHint: 'Topic collection',
            topic,
          });
        }
      }
      if (t.insightId) {
        const ins = insights.find((i) => i.id === t.insightId);
        if (ins && !items.some((x) => x.id === `ins-${ins.id}`)) {
          items.push({
            kind: 'insight',
            id: `ins-${ins.id}`,
            title: ins.title,
            subtitle: ins.cardSummary || ins.cardHeadline,
            categoryLabel: ins.kicker,
            matchHint: 'Dashboard',
            insight: ins,
          });
        }
      }
    }
  }

  for (const m of liveMatches.slice(0, 5)) {
    if (items.length >= 8) break;
    const id = `live-${m.archetype}-${m.key}`;
    if (items.some((x) => x.id === id)) continue;
    items.push({
      kind: 'archetype',
      id,
      title: m.title,
      subtitle: m.subtitle,
      categoryLabel: m.archetypeLabel,
      matchHint:
        m.externalLabel || (m.conflictFlag ? 'Source data flag' : 'Directory record'),
      archetype: m.archetype,
      entityKey: m.key,
      isIdentifier: Boolean(m.identifierMatched),
      externalUrl: m.externalUrl,
    });
  }

  for (const ins of insights) {
    if (items.length >= 8) break;
    if (items.some((x) => x.id === `ins-${ins.id}`)) continue;
    if (matchesDashboard(trimmed, ins)) {
      items.push({
        kind: 'insight',
        id: `ins-${ins.id}`,
        title: ins.title,
        subtitle: ins.cardSummary || ins.cardHeadline,
        categoryLabel: ins.kicker,
        matchHint: 'Dashboard',
        insight: ins,
      });
    }
  }

  for (const topic of topics) {
    if (items.length >= 8) break;
    if (items.some((x) => x.id === `topic-${topic.id}`)) continue;
    if (
      matchesBoundaryAwareQuery(trimmed, {
        title: topic.name,
        subtitle: topic.subtitle,
        keywords: topic.keywords,
      })
    ) {
      items.push({
        kind: 'topic',
        id: `topic-${topic.id}`,
        title: topic.name,
        subtitle: topic.subtitle,
        categoryLabel: 'Policy topic',
        matchHint: 'Topic collection',
        topic,
      });
    }
  }

  return items.slice(0, 8);
}

/**
 * Record matches for the text in the box. The answer is tied to its text, so a
 * late answer to older text is never shown.
 */
function useSuggestedRecords(trimmed: string, open: boolean) {
  const [answer, setAnswer] = useState<{
    query: string;
    response?: MultiCatalogSearchResponse;
    error?: SafeErrorInfo;
  } | null>(null);
  const current = useMemo(() => {
    if (answer?.query === trimmed) return answer;
    const loaded = trimmed.length >= MIN_QUERY_CHARS ? readLoadedSearch(trimmed) : undefined;
    return loaded ? { query: trimmed, response: loaded } : null;
  }, [answer, trimmed]);
  const isPending = open && trimmed.length >= MIN_QUERY_CHARS && current === null;

  useEffect(() => {
    if (!isPending) return;
    let active = true;
    const timer = setTimeout(() => {
      loadSearch(trimmed)
        .then((response) => {
          if (active) setAnswer({ query: trimmed, response });
        })
        .catch((err: unknown) => {
          console.warn('[useSearchBarState] suggestions failed:', err);
          if (active) {
            setAnswer({ query: trimmed, error: classifyFetchError(err, 'instant suggestions') });
          }
        });
    }, 180);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [trimmed, isPending]);

  return {
    matches: current?.response?.matches ?? NO_MATCHES,
    correction: current?.response?.correction ?? null,
    error: current?.error ?? null,
    isPending,
    retry: () => setAnswer(null),
  };
}

/** Text for the screen-reader status line under the search box. */
function buildLiveAnnouncement(args: {
  hasText: boolean;
  canLookUp: boolean;
  count: number;
  error: string | null;
  isPending: boolean;
  isSlow: boolean;
  correctionLabel: string | null;
}): string {
  if (!args.hasText) return '';
  if (args.error) return args.error;
  if (args.count > 0) {
    const noun = args.count === 1 ? 'suggestion' : 'suggestions';
    const correction = args.correctionLabel ? ` ${args.correctionLabel}.` : '';
    return `${args.count} ${noun} available.${correction} Use up and down arrows to review.`;
  }
  if (args.isPending) return args.isSlow ? 'Still loading suggestions.' : 'Looking for suggestions.';
  return args.canLookUp ? 'No instant suggestions. Press Enter to search all records.' : '';
}

export function useSearchBarState({
  value,
  insights,
  topics = [],
  placeholder,
  listboxId,
  onSubmit,
  onSelectInsight,
  onSelectTopic,
  onSelectArchetype,
}: UseSearchBarStateOptions) {
  const [open, setOpen] = useState(false);
  const [activeId, setActiveId] = useState<string | null>(null);
  const isPhone = useIsPhone();
  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const suppressFocusOpenRef = useRef(false);

  const resolvedPlaceholder =
    placeholder ?? (isPhone ? 'Name or ID' : 'Name, topic, law, agency or federal ID');

  const trimmed = value.trim();
  const intent = detectQueryIntent(value);
  const lookup = useSuggestedRecords(trimmed, open);
  const suggestionsSlow = useSlowLoading(lookup.isPending);
  const suggestionsError = lookup.error?.userMessage ?? null;
  const correctionLabel = lookup.correction
    ? `Showing suggestions for “${lookup.correction.correctedQuery}”`
    : null;

  const suggestions = useMemo<SearchDropdownItem[]>(
    () => buildSearchSuggestions(trimmed, lookup.matches, insights, topics),
    [trimmed, lookup.matches, insights, topics]
  );

  const showDropdown =
    open &&
    trimmed.length > 0 &&
    (suggestions.length > 0 || Boolean(suggestionsError) || suggestionsSlow);
  const showListbox = showDropdown && suggestions.length > 0;
  // The highlight follows the item, not its row, so rows arriving above it cannot swap it
  const activeIndex =
    showListbox && activeId ? suggestions.findIndex((item) => item.id === activeId) : -1;
  const activeOptionId = activeIndex >= 0 ? `${listboxId}-opt-${activeIndex}` : undefined;

  const liveAnnouncement = buildLiveAnnouncement({
    hasText: open && trimmed.length > 0,
    canLookUp: trimmed.length >= MIN_QUERY_CHARS,
    count: suggestions.length,
    error: suggestionsError,
    isPending: lookup.isPending,
    isSlow: suggestionsSlow,
    correctionLabel,
  });

  function close() {
    setOpen(false);
    setActiveId(null);
  }

  useEffect(() => {
    function handleOutsideClick(e: MouseEvent) {
      if (
        containerRef.current &&
        !containerRef.current.contains(e.target as Node)
      ) {
        setOpen(false);
        setActiveId(null);
      }
    }
    document.addEventListener('mousedown', handleOutsideClick);
    return () => document.removeEventListener('mousedown', handleOutsideClick);
  }, []);

  function selectSuggestion(item: SearchDropdownItem) {
    close();
    if (item.kind === 'archetype' && item.externalUrl) {
      // The same place a click on this row goes to
      if (item.externalUrl.startsWith('#/')) window.location.hash = item.externalUrl;
      else {
        const url = sanitizeExternalUrl(item.externalUrl);
        if (url) window.open(url, '_blank', 'noopener,noreferrer');
      }
    } else if (item.kind === 'archetype' && onSelectArchetype) {
      onSelectArchetype(item.archetype, item.entityKey, item.title);
    } else if (item.kind === 'insight' && onSelectInsight) {
      onSelectInsight(item.insight);
    } else if (item.kind === 'topic' && onSelectTopic) {
      onSelectTopic(item.topic);
    } else {
      onSubmit(item.title);
    }
  }

  function handleFocus() {
    if (suppressFocusOpenRef.current) {
      suppressFocusOpenRef.current = false;
      return;
    }
    setOpen(true);
  }

  function moveHighlight(step: 1 | -1) {
    if (suggestions.length === 0) return;
    const from = activeIndex < 0 && step === -1 ? 0 : activeIndex;
    const next = (from + step + suggestions.length) % suggestions.length;
    setActiveId(suggestions[next].id);
  }

  function handleKeyDown(event: React.KeyboardEvent<HTMLDivElement>) {
    if (event.key === 'Tab') {
      close();
      return;
    }
    if (!showDropdown) {
      if (event.key === 'ArrowDown' && trimmed.length > 0) {
        event.preventDefault();
        setOpen(true);
        setActiveId(suggestions[0]?.id ?? null);
      }
      return;
    }
    if (event.key === 'Escape') {
      event.preventDefault();
      close();
      if (document.activeElement !== inputRef.current) {
        suppressFocusOpenRef.current = true;
        inputRef.current?.focus();
      }
    } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      moveHighlight(event.key === 'ArrowDown' ? 1 : -1);
    } else if (event.key === 'Enter' && activeIndex >= 0) {
      event.preventDefault();
      selectSuggestion(suggestions[activeIndex]);
    }
  }

  return {
    openList: () => setOpen(true),
    close,
    activeIndex,
    setActiveId,
    activeOptionId,
    containerRef,
    inputRef,
    resolvedPlaceholder,
    intent,
    correctionLabel,
    liveAnnouncement,
    suggestions,
    suggestionsSlow,
    suggestionsError,
    suggestionsRetryable: lookup.error?.retryable ?? true,
    retrySuggestions: lookup.retry,
    showDropdown,
    showListbox,
    selectSuggestion,
    handleFocus,
    handleKeyDown,
  };
}
