import { useEffect, useMemo, useRef, useState } from 'react';
import type { EntityArchetypeId } from '../types/navigation';
import type {
  InsightDashboard,
  LiveSearchMatch,
  TopicLens,
} from '../types/entities';
import { fetchMultiCatalogSearch } from '../utils/multiCatalogClient';
import { detectQueryIntent } from '../utils/resolver';
import { lookupSearchAlias } from '../utils/searchIntelligence';
import { matchesBoundaryAwareQuery, matchesDashboard } from '../utils/searchMatching';
import { classifyFetchError } from '../utils/userSafeError';
import { useSlowLoading } from './useSlowLoading';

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
  const [activeIndex, setActiveIndex] = useState(-1);
  const [liveMatches, setLiveMatches] = useState<LiveSearchMatch[]>([]);
  const [correctionLabel, setCorrectionLabel] = useState<string | null>(null);
  const [suggestionsLoading, setSuggestionsLoading] = useState(false);
  const [suggestionsError, setSuggestionsError] = useState<string | null>(null);
  const [suggestionsRetryable, setSuggestionsRetryable] = useState(true);
  const suggestionsSlow = useSlowLoading(suggestionsLoading);
  const [retryNonce, setRetryNonce] = useState(0);
  const [isCompactViewport, setIsCompactViewport] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth < 640 : false
  );
  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const suppressFocusOpenRef = useRef(false);
  const lastFetchedQueryRef = useRef<string>('');

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(max-width: 639px)');
    const sync = () => setIsCompactViewport(mq.matches);
    sync();
    mq.addEventListener('change', sync);
    return () => mq.removeEventListener('change', sync);
  }, []);

  const resolvedPlaceholder =
    placeholder ??
    (isCompactViewport
      ? 'Name or ID'
      : 'Name, topic, law, agency or federal ID');

  const trimmed = value.trim();
  const intent = detectQueryIntent(value);

  useEffect(() => {
    setActiveIndex(-1);
    if (!open || trimmed.length < 2) {
      if (trimmed.length < 2) {
        lastFetchedQueryRef.current = '';
        setLiveMatches([]);
        setCorrectionLabel(null);
        setSuggestionsError(null);
        setSuggestionsRetryable(true);
      }
      setSuggestionsLoading(false);
      return;
    }
    const fetchKey = `${trimmed}::${retryNonce}`;
    if (lastFetchedQueryRef.current === fetchKey) {
      setSuggestionsLoading(false);
      return;
    }
    setLiveMatches([]);
    setCorrectionLabel(null);
    setSuggestionsError(null);
    setSuggestionsRetryable(true);
    const controller = new AbortController();
    let active = true;
    setSuggestionsLoading(true);
    const timer = setTimeout(() => {
      fetchMultiCatalogSearch(trimmed, controller.signal)
        .then((res) => {
          if (!active) return;
          lastFetchedQueryRef.current = fetchKey;
          setLiveMatches(res.matches.slice(0, 6));
          setCorrectionLabel(
            res.correction
              ? `Showing suggestions for “${res.correction.correctedQuery}”`
              : null
          );
          setSuggestionsError(null);
        })
        .catch((err) => {
          if (active && !controller.signal.aborted) {
            const info = classifyFetchError(err, 'instant suggestions');
            setLiveMatches([]);
            setCorrectionLabel(null);
            setSuggestionsError(info.userMessage);
            setSuggestionsRetryable(info.retryable);
          }
        })
        .finally(() => {
          if (active && !controller.signal.aborted) {
            setSuggestionsLoading(false);
          }
        });
    }, 180);
    return () => {
      active = false;
      controller.abort();
      clearTimeout(timer);
    };
  }, [trimmed, open, retryNonce]);

  const suggestions = useMemo<SearchDropdownItem[]>(
    () => buildSearchSuggestions(trimmed, liveMatches, insights, topics),
    [trimmed, liveMatches, insights, topics]
  );

  const showDropdown =
    open &&
    trimmed.length > 0 &&
    (suggestions.length > 0 || Boolean(suggestionsError) || suggestionsSlow);
  const clampedActiveIndex =
    showDropdown && activeIndex >= 0 && activeIndex < suggestions.length
      ? activeIndex
      : -1;
  const activeOptionId =
    clampedActiveIndex >= 0
      ? `${listboxId}-opt-${clampedActiveIndex}`
      : undefined;

  const liveAnnouncement = !open || trimmed.length === 0
    ? ''
    : suggestionsError
      ? suggestionsError
      : suggestions.length > 0
        ? `${suggestions.length} ${suggestions.length === 1 ? 'suggestion' : 'suggestions'} available.${correctionLabel ? ` ${correctionLabel}.` : ''} Use up and down arrows to review.`
        : suggestionsSlow
          ? 'Still loading suggestions.'
          : trimmed.length >= 2
            ? 'No instant suggestions. Press Enter to search all records.'
            : '';

  useEffect(() => {
    function handleOutsideClick(e: MouseEvent) {
      if (
        containerRef.current &&
        !containerRef.current.contains(e.target as Node)
      ) {
        setOpen(false);
        setActiveIndex(-1);
      }
    }
    document.addEventListener('mousedown', handleOutsideClick);
    return () => document.removeEventListener('mousedown', handleOutsideClick);
  }, []);

  function selectSuggestion(item: SearchDropdownItem) {
    setOpen(false);
    setActiveIndex(-1);
    if (item.kind === 'archetype' && onSelectArchetype) {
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

  function handleKeyDown(event: React.KeyboardEvent<HTMLDivElement>) {
    if (event.key === 'Tab') {
      setOpen(false);
      setActiveIndex(-1);
      return;
    }
    if (!showDropdown) {
      if (event.key === 'ArrowDown' && trimmed.length > 0) {
        event.preventDefault();
        setOpen(true);
        setActiveIndex(0);
      }
      return;
    }
    if (event.key === 'Escape') {
      event.preventDefault();
      setOpen(false);
      setActiveIndex(-1);
      if (document.activeElement !== inputRef.current) {
        suppressFocusOpenRef.current = true;
        inputRef.current?.focus();
      }
    } else if (event.key === 'ArrowDown') {
      event.preventDefault();
      setActiveIndex((prev) => (prev + 1) % suggestions.length);
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setActiveIndex((prev) =>
        prev <= 0 ? suggestions.length - 1 : prev - 1
      );
    } else if (event.key === 'Enter' && clampedActiveIndex >= 0) {
      event.preventDefault();
      selectSuggestion(suggestions[clampedActiveIndex]);
    }
  }

  return {
    open,
    setOpen,
    activeIndex: clampedActiveIndex,
    setActiveIndex,
    activeOptionId,
    containerRef,
    inputRef,
    resolvedPlaceholder,
    intent,
    correctionLabel,
    liveAnnouncement,
    suggestions,
    suggestionsLoading,
    suggestionsSlow,
    suggestionsError,
    suggestionsRetryable,
    retrySuggestions: () => setRetryNonce((n) => n + 1),
    showDropdown,
    selectSuggestion,
    handleFocus,
    handleKeyDown,
  };
}
