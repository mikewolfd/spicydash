import { useEffect, useMemo, useRef, useState } from 'react';
import type { EntityArchetypeId } from '../types/navigation';
import type {
  InsightDashboard,
  MultiCatalogSearchResponse,
  SitePageMatch,
  TopicLens,
} from '../types/entities';
import { sanitizeExternalUrl } from '../utils/civicPrimitives';
import { findSitePages } from '../utils/sitePages';
import { classifyFetchError, type SafeErrorInfo } from '../utils/userSafeError';
import { useIsPhone } from './useMediaQuery';
import { loadSearch, readLoadedSearch } from './searchRequests';
import { useSlowLoading } from './useSlowLoading';

const MIN_QUERY_CHARS = 2;
const SUGGESTION_LIMIT = 8;
const RECORD_SUGGESTION_LIMIT = 5;

export type SearchDropdownItem =
  | {
      kind: 'archetype';
      id: string;
      title: string;
      subtitle: string;
      categoryLabel: string;
      matchHint: string;
      credits?: MultiCatalogSearchResponse['matches'][number]['credits'];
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

function topicItem(topic: TopicLens): SearchDropdownItem {
  return {
    kind: 'topic',
    id: `topic-${topic.id}`,
    title: topic.name,
    subtitle: topic.subtitle,
    categoryLabel: 'Policy topic',
    matchHint: 'Topic collection',
    topic,
  };
}

function dashboardItem(insight: InsightDashboard): SearchDropdownItem {
  return {
    kind: 'insight',
    id: `ins-${insight.id}`,
    title: insight.title,
    subtitle: insight.cardSummary || insight.cardHeadline,
    categoryLabel: insight.kicker,
    matchHint: 'Dashboard',
    insight,
  };
}

function recordItem(m: MultiCatalogSearchResponse['matches'][number]): SearchDropdownItem {
  return {
    kind: 'archetype',
    id: `live-${m.archetype}-${m.key}`,
    title: m.title,
    subtitle: m.subtitle,
    credits: m.credits,
    categoryLabel: m.archetypeLabel,
    matchHint: m.externalLabel || (m.conflictFlag ? 'Source data flag' : 'Directory record'),
    archetype: m.archetype,
    entityKey: m.key,
    isIdentifier: Boolean(m.identifierMatched),
    externalUrl: m.externalUrl,
  };
}

/** Promoted pages, then records, then the other dashboards and topics, each in the engine's order. */
function buildSearchSuggestions(
  response: MultiCatalogSearchResponse | undefined,
  insights: InsightDashboard[],
  topics: TopicLens[]
): SearchDropdownItem[] {
  if (!response) return [];
  const pagesOf = (promoted: boolean) => {
    const wanted = (page: SitePageMatch) => Boolean(page.promoted) === promoted;
    return {
      topics: findSitePages(response.topics.filter(wanted), topics).map(topicItem),
      dashboards: findSitePages(response.dashboards.filter(wanted), insights).map(dashboardItem),
    };
  };
  const first = pagesOf(true);
  const rest = pagesOf(false);
  const items = [
    ...first.topics,
    ...first.dashboards,
    ...response.matches.slice(0, RECORD_SUGGESTION_LIMIT).map(recordItem),
    ...rest.dashboards,
    ...rest.topics,
  ];
  const seen = new Set<string>();
  return items
    .filter(({ id }) => !seen.has(id) && seen.add(id))
    .slice(0, SUGGESTION_LIMIT);
}

/**
 * The search answer for the text in the box. The answer is tied to its text, so a
 * late answer to older text is never shown.
 */
function useSuggestedAnswer(trimmed: string, open: boolean) {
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
    response: current?.response,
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
  const lookup = useSuggestedAnswer(trimmed, open);
  const suggestionsSlow = useSlowLoading(lookup.isPending);
  const suggestionsError = lookup.error?.userMessage ?? null;
  const correction = lookup.response?.correction;
  const correctionLabel = correction
    ? `Showing suggestions for “${correction.correctedQuery}”`
    : null;

  const suggestions = useMemo<SearchDropdownItem[]>(
    () => buildSearchSuggestions(lookup.response, insights, topics),
    [lookup.response, insights, topics]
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
    recognizedFormat: lookup.response?.recognizedFormat ?? null,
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
