import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { ArrowRight, ExternalLink, Search, X } from 'lucide-react';
import { TOPIC_LENSES } from '../data/insightsAndTopics';
import {
  CivicRecord,
  EntityArchetypeId,
  InsightDashboard,
  LiveSearchMatch,
  TopicLens,
} from '../types/civic';
import {
  formatDisplayRecordTitle,
  getArchetypeVisual,
  getPillarVisual,
  getTopicVisual,
} from '../utils/dataTypeVisuals';
import {
  buildDestinationHref,
  isPlainLeftClick,
} from '../utils/destinationModel';
import { fetchMultiCatalogSearch } from '../utils/multiCatalogClient';
import { detectQueryIntent } from '../utils/resolver';
import { matchesBoundaryAwareQuery } from '../utils/searchMatching';

interface SearchBarProps {
  value: string;
  onChange: (value: string) => void;
  onSubmit: (query: string) => void;
  onSelectRecord?: (record: CivicRecord) => void;
  onSelectInsight?: (insight: InsightDashboard) => void;
  onSelectTopic?: (topic: TopicLens) => void;
  onSelectArchetype?: (archetype: EntityArchetypeId, key: string) => void;
  insights?: InsightDashboard[];
  variant?: 'hero' | 'compact';
  placeholder?: string;
  autoFocus?: boolean;
}

type LiveDropdownItem =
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

export function SearchBar({
  value,
  onChange,
  onSubmit,
  onSelectInsight,
  onSelectTopic,
  onSelectArchetype,
  insights = [],
  variant = 'hero',
  placeholder,
  autoFocus = false,
}: SearchBarProps) {
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const [liveMatches, setLiveMatches] = useState<LiveSearchMatch[]>([]);
  const [isCompactViewport, setIsCompactViewport] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth < 640 : false
  );
  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const listboxId = useId();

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
      : 'Agency, company, law, committee, or federal ID');

  const trimmed = value.trim();
  const lower = trimmed.toLowerCase();
  const intent = detectQueryIntent(value);

  useEffect(() => {
    setActiveIndex(-1);
    setLiveMatches([]);
    if (trimmed.length < 2) {
      return;
    }
    const controller = new AbortController();
    let active = true;
    const timer = setTimeout(() => {
      fetchMultiCatalogSearch(trimmed, controller.signal)
        .then((res) => {
          if (active) setLiveMatches(res.matches.slice(0, 5));
        })
        .catch(() => {
          if (active && !controller.signal.aborted) setLiveMatches([]);
        });
    }, 140);
    return () => {
      active = false;
      controller.abort();
      clearTimeout(timer);
    };
  }, [trimmed]);

  const suggestions = useMemo<LiveDropdownItem[]>(() => {
    if (!lower) return [];
    const items: LiveDropdownItem[] = [];

    for (const m of liveMatches.slice(0, 4)) {
      items.push({
        kind: 'archetype',
        id: `live-${m.archetype}-${m.key}`,
        title: m.title,
        subtitle: m.subtitle,
        categoryLabel: m.archetypeLabel,
        matchHint: m.externalLabel || (m.conflictFlag ? 'Conflict flagged' : 'Directory record'),
        archetype: m.archetype,
        entityKey: m.key,
        isIdentifier: Boolean(m.identifierMatched),
        externalUrl: m.externalUrl,
      });
    }

    for (const ins of insights) {
      if (items.length >= 7) break;
      if (
        matchesBoundaryAwareQuery(trimmed, {
          title: ins.title,
          subtitle: ins.cardHeadline,
          keywords: ins.searchKeywords,
        })
      ) {
        items.push({
          kind: 'insight',
          id: `ins-${ins.id}`,
          title: ins.title,
          subtitle: ins.cardHeadline || ins.cardSummary,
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
          categoryLabel: 'Policy Topic',
          matchHint: 'Cross-branch lens',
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

  function selectSuggestion(item: LiveDropdownItem) {
    setOpen(false);
    if (item.kind === 'archetype' && item.externalUrl) {
      onSubmit(value);
      return;
    }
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

  function handleKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'Escape') {
      setOpen(false);
      setActiveIndex(-1);
      return;
    }

    if (showDropdown && e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIndex((prev) => (prev + 1) % suggestions.length);
      return;
    }

    if (showDropdown && e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIndex((prev) =>
        prev <= 0 ? suggestions.length - 1 : prev - 1
      );
      return;
    }

    if (e.key === 'Enter') {
      e.preventDefault();
      if (showDropdown && activeIndex >= 0 && suggestions[activeIndex]) {
        selectSuggestion(suggestions[activeIndex]);
      } else {
        setOpen(false);
        onSubmit(value);
      }
    }
  }

  const isHero = variant === 'hero';

  return (
    <div ref={containerRef} className="relative w-full">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          setOpen(false);
          onSubmit(value);
        }}
        role="search"
        className={`flex w-full items-center bg-white border transition-all focus-within:border-[#245c3a] focus-within:ring-2 focus-within:ring-[#245c3a]/20 ${
          isHero
            ? 'min-h-[54px] rounded-lg border-[#a9b9a6] pl-4 pr-2 py-1.5 shadow-[0_1px_2px_rgba(26,33,29,0.05)]'
            : 'rounded-md border-[#bbcaba] px-3 py-1'
        }`}
      >
        <Search
          className={`shrink-0 text-[#4f6055] ${
            isHero ? 'h-4.5 w-4.5 mr-3' : 'h-4 w-4 mr-2.5'
          }`}
          aria-hidden="true"
        />

        <input
          ref={inputRef}
          type="text"
          value={value}
          autoFocus={autoFocus}
          onChange={(e) => {
            onChange(e.target.value);
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
          onKeyDown={handleKeyDown}
          placeholder={resolvedPlaceholder}
          aria-label="Search public federal records, topics, and dashboards"
          aria-autocomplete="list"
          aria-expanded={showDropdown}
          aria-controls={showDropdown ? listboxId : undefined}
          className={`w-full min-w-0 bg-transparent pr-2 text-[#1a211d] placeholder:text-[#66776c] focus:outline-none ${
            isHero ? 'text-base py-2' : 'text-sm py-1'
          }`}
        />

        {value.trim().length > 0 && (
          <button
            type="button"
            onClick={() => {
              onChange('');
              setOpen(false);
              inputRef.current?.focus();
            }}
            aria-label="Clear search query"
            className="mr-1.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-[#6c7d72] hover:bg-[#f3f6f1] hover:text-[#1a211d] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#245c3a] cursor-pointer"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        )}

        <button
          type="submit"
          className={`shrink-0 rounded-md bg-[#245c3a] font-semibold text-white transition-colors hover:bg-[#1b472c] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#245c3a] focus-visible:ring-offset-2 cursor-pointer ${
            isHero ? 'px-4 sm:px-5 py-2.5 text-sm' : 'px-3.5 py-1.5 text-xs'
          }`}
        >
          Search
        </button>
      </form>

      {showDropdown && (
        <div
          id={listboxId}
          role="listbox"
          aria-label="Matching public records, topics, and dashboards"
          className="absolute left-0 right-0 top-full z-40 mt-1.5 overflow-hidden rounded-lg border border-[#dfe5dc] bg-white shadow-lg"
        >
          <div className="border-b border-[#edf1eb] bg-[#fcfcf7] px-3.5 py-2 text-xs font-medium text-[#4f6055] flex items-center justify-between gap-2">
            <span>
              {intent.kind !== 'general'
                ? `Detected ${intent.label}: ${intent.normalized}`
                : 'Jump directly to a profile or dashboard'}
            </span>
            <span className="font-mono text-[11px] text-[#6c7d72] shrink-0">
              Enter for all results
            </span>
          </div>
          <ul className="divide-y divide-[#edf1eb]">
            {suggestions.map((item, idx) => {
              const isHighlighted = idx === activeIndex;
              const vis =
                item.kind === 'archetype'
                  ? getArchetypeVisual(item.archetype, {
                      isIdentifier: item.isIdentifier,
                    })
                  : item.kind === 'insight'
                    ? getPillarVisual(item.insight.pillar)
                    : getTopicVisual();
              const ItemIcon = vis.Icon;

              return (
                <li key={item.id} role="option" aria-selected={isHighlighted}>
                  {item.kind === 'archetype' && item.externalUrl ? (
                    <a
                      href={item.externalUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={() => setOpen(false)}
                      onMouseEnter={() => setActiveIndex(idx)}
                      className={`flex w-full items-center justify-between gap-3 px-3.5 py-2.5 text-left transition-colors ${
                        isHighlighted ? 'bg-[#f3f6f1]' : 'hover:bg-[#f3f6f1]'
                      }`}
                    >
                      <div className="flex items-start gap-2.5 min-w-0">
                        <span
                          style={{
                            backgroundColor: vis.bgHex,
                            color: vis.textHex,
                            borderColor: vis.borderHex,
                          }}
                          className="mt-0.5 inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md border"
                          aria-hidden="true"
                        >
                          <ItemIcon className="h-3.5 w-3.5" />
                        </span>
                        <div className="min-w-0">
                          <div className="truncate text-sm font-semibold text-[#1a211d]">
                            {formatDisplayRecordTitle(item.title)}
                          </div>
                          <div className="mt-0.5 flex flex-wrap items-center gap-x-1.5 text-xs text-[#6c7d72]">
                            <span
                              style={{ color: vis.textHex }}
                              className="font-semibold"
                            >
                              {item.categoryLabel}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span className="font-mono text-[11px] text-[#4f6055]">
                              {item.matchHint}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span className="truncate">{item.subtitle}</span>
                          </div>
                        </div>
                      </div>
                      <ExternalLink
                        className="h-4 w-4 shrink-0 text-[#245c3a]"
                        aria-hidden="true"
                      />
                    </a>
                  ) : (
                    <a
                      href={
                        item.kind === 'archetype'
                          ? buildDestinationHref({
                              kind: 'archetype',
                              archetype: item.archetype,
                              key: item.entityKey,
                            })
                          : item.kind === 'insight'
                            ? buildDestinationHref({
                                kind: 'dashboard',
                                insightId: item.insight.id,
                              })
                            : buildDestinationHref({
                                kind: 'topic',
                                topicId: item.topic.id,
                              })
                      }
                      onMouseDown={(e) => {
                        if (isPlainLeftClick(e)) {
                          e.preventDefault();
                        }
                      }}
                      onClick={(e) => {
                        if (!isPlainLeftClick(e)) {
                          setOpen(false);
                          return;
                        }
                        e.preventDefault();
                        selectSuggestion(item);
                      }}
                      onMouseEnter={() => setActiveIndex(idx)}
                      className={`flex w-full items-center justify-between gap-3 px-3.5 py-2.5 text-left transition-colors ${
                        isHighlighted ? 'bg-[#f3f6f1]' : 'hover:bg-[#f3f6f1]'
                      }`}
                    >
                      <div className="flex items-start gap-2.5 min-w-0">
                        <span
                          style={{
                            backgroundColor: vis.bgHex,
                            color: vis.textHex,
                            borderColor: vis.borderHex,
                          }}
                          className="mt-0.5 inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md border"
                          aria-hidden="true"
                        >
                          <ItemIcon className="h-3.5 w-3.5" />
                        </span>
                        <div className="min-w-0">
                          <div className="truncate text-sm font-semibold text-[#1a211d] underline decoration-[#245c3a]/40 underline-offset-2">
                            {formatDisplayRecordTitle(item.title)}
                          </div>
                          <div className="mt-0.5 flex flex-wrap items-center gap-x-1.5 text-xs text-[#6c7d72]">
                            <span
                              style={{ color: vis.textHex }}
                              className="font-semibold"
                            >
                              {item.categoryLabel}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span className="font-mono text-[11px] text-[#4f6055]">
                              {item.matchHint}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span className="truncate">{item.subtitle}</span>
                          </div>
                        </div>
                      </div>
                      <ArrowRight
                        className="h-4 w-4 shrink-0 text-[#6c7d72]"
                        aria-hidden="true"
                      />
                    </a>
                  )}
                </li>
              );
            })}
          </ul>
          <button
            type="button"
            onMouseDown={(e) => {
              e.preventDefault();
              setOpen(false);
              onSubmit(value);
            }}
            className="flex w-full items-center justify-between border-t border-[#dfe5dc] bg-[#fcfcf7] px-3.5 py-2.5 text-xs font-semibold text-[#245c3a] no-underline hover:bg-[#e9f1ea] cursor-pointer"
          >
            <span className="inline-flex items-center gap-1.5">
              <Search className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>Search for &ldquo;{value.trim()}&rdquo;</span>
            </span>
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      )}
    </div>
  );
}
