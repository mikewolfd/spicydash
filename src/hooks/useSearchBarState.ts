import { useEffect, useMemo, useRef, useState } from 'react';
import { TOPIC_LENSES } from '../data/insightsAndTopics';
import type { EntityArchetypeId } from '../types/navigation';
import type {
  InsightDashboard,
  LiveSearchMatch,
  TopicLens,
} from '../types/entities';
import { fetchMultiCatalogSearch } from '../utils/multiCatalogClient';
import { detectQueryIntent } from '../utils/resolver';
import { matchesBoundaryAwareQuery, matchesDashboard } from '../utils/searchMatching';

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
  placeholder?: string;
  listboxId: string;
  onSubmit: (query: string) => void;
  onSelectInsight?: (insight: InsightDashboard) => void;
  onSelectTopic?: (topic: TopicLens) => void;
  onSelectArchetype?: (archetype: EntityArchetypeId, key: string) => void;
}

export function useSearchBarState({
  value,
  insights,
  placeholder,
  listboxId,
  onSubmit,
  onSelectInsight,
  onSelectTopic,
  onSelectArchetype,
}: UseSearchBarStateOptions) {
  const [open, setOpen] = useState(false);
  const [liveMatches, setLiveMatches] = useState<LiveSearchMatch[]>([]);
  const [isCompactViewport, setIsCompactViewport] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth < 640 : false
  );
  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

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
  const lower = trimmed.toLowerCase();
  const intent = detectQueryIntent(value);

  useEffect(() => {
    setLiveMatches([]);
    if (trimmed.length < 2) return;
    const controller = new AbortController();
    let active = true;
    const timer = setTimeout(() => {
      fetchMultiCatalogSearch(trimmed, controller.signal)
        .then((res) => {
          if (active) setLiveMatches(res.matches.slice(0, 5));
        })
        .catch((err) => {
          if (active && !controller.signal.aborted) {
            console.warn('[useSearchBarState] live suggestion search failed:', err);
            setLiveMatches([]);
          }
        });
    }, 140);
    return () => {
      active = false;
      controller.abort();
      clearTimeout(timer);
    };
  }, [trimmed]);

  const suggestions = useMemo<SearchDropdownItem[]>(() => {
    if (!lower) return [];
    const items: SearchDropdownItem[] = [];

    for (const m of liveMatches.slice(0, 4)) {
      items.push({
        kind: 'archetype',
        id: `live-${m.archetype}-${m.key}`,
        title: m.title,
        subtitle: m.subtitle,
        categoryLabel: m.archetypeLabel,
        matchHint:
          m.externalLabel || (m.conflictFlag ? 'Conflict flagged' : 'Directory record'),
        archetype: m.archetype,
        entityKey: m.key,
        isIdentifier: Boolean(m.identifierMatched),
        externalUrl: m.externalUrl,
      });
    }

    for (const ins of insights) {
      if (items.length >= 7) break;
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

    for (const topic of TOPIC_LENSES) {
      if (items.length >= 7) break;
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
          categoryLabel: 'Dashboard collection',
          matchHint: 'Collection',
          topic,
        });
      }
    }

    return items.slice(0, 7);
  }, [lower, trimmed, liveMatches, insights]);

  const showDropdown = open && trimmed.length > 0 && suggestions.length > 0;

  useEffect(() => {
    function handleOutsideClick(e: MouseEvent) {
      if (
        containerRef.current &&
        !containerRef.current.contains(e.target as Node)
      ) {
        setOpen(false);
      }
    }
    document.addEventListener('mousedown', handleOutsideClick);
    return () => document.removeEventListener('mousedown', handleOutsideClick);
  }, []);

  function selectSuggestion(item: SearchDropdownItem) {
    setOpen(false);
    if (item.kind === 'archetype' && onSelectArchetype) {
      onSelectArchetype(item.archetype, item.entityKey);
    } else if (item.kind === 'insight' && onSelectInsight) {
      onSelectInsight(item.insight);
    } else if (item.kind === 'topic' && onSelectTopic) {
      onSelectTopic(item.topic);
    } else {
      onSubmit(item.title);
    }
  }

  function handleKeyDown(event: React.KeyboardEvent<HTMLDivElement>) {
    if (!showDropdown) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      inputRef.current?.focus();
      setOpen(false);
    } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      const options = Array.from(
        document
          .getElementById(listboxId)
          ?.querySelectorAll<HTMLElement>('a,button') ?? []
      );
      const current = options.indexOf(document.activeElement as HTMLElement);
      const next = current + (event.key === 'ArrowDown' ? 1 : -1);
      if (current < 0 && next < -1) options.at(-1)?.focus();
      else (options[next] ?? inputRef.current)?.focus();
    }
  }

  return {
    open,
    setOpen,
    containerRef,
    inputRef,
    resolvedPlaceholder,
    intent,
    suggestions,
    showDropdown,
    selectSuggestion,
    handleKeyDown,
  };
}
