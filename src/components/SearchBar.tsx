import { useId } from 'react';
import { ArrowRight, Search, X } from 'lucide-react';
import { useSearchBarState } from '../hooks/useSearchBarState';
import type { EntityArchetypeId } from '../types/navigation';
import type {
  CivicRecord,
  InsightDashboard,
  TopicLens,
} from '../types/entities';
import { SearchSuggestionRow } from './search/SearchSuggestionRow';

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
  const listboxId = useId();
  const {
    setOpen,
    containerRef,
    inputRef,
    resolvedPlaceholder,
    intent,
    suggestions,
    showDropdown,
    selectSuggestion,
    handleKeyDown,
  } = useSearchBarState({
    value,
    insights,
    placeholder,
    listboxId,
    onSubmit,
    onSelectInsight,
    onSelectTopic,
    onSelectArchetype,
  });

  const isHero = variant === 'hero';

  return (
    <div
      ref={containerRef}
      className="relative w-full"
      onKeyDown={handleKeyDown}
      onBlur={(event) => {
        if (
          event.relatedTarget &&
          !event.currentTarget.contains(event.relatedTarget)
        ) {
          setOpen(false);
        }
      }}
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          setOpen(false);
          onSubmit(value);
        }}
        role="search"
        className={`flex w-full items-center bg-white border transition-all focus-within:border-[#245c3a] focus-within:ring-2 focus-within:ring-forest ${
          isHero
            ? 'min-h-[54px] rounded-lg border-input-border pl-4 pr-2 py-1.5 shadow-[0_1px_2px_rgba(26,33,29,0.05)]'
            : 'rounded-md border-input-border px-3 py-1'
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
          placeholder={resolvedPlaceholder}
          aria-label="Search public federal records, topics, and dashboards"
          aria-controls={showDropdown ? listboxId : undefined}
          className={`w-full min-w-0 bg-transparent pr-2 text-[#1a211d] placeholder:text-muted focus:outline-none ${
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
            className="mr-1.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-muted hover:bg-[#f3f6f1] hover:text-[#1a211d] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#245c3a] cursor-pointer"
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
          role="group"
          aria-label="Matching public records, topics, and dashboards"
          className="absolute left-0 right-0 top-full z-40 mt-1.5 max-h-[50dvh] overflow-y-auto overscroll-contain rounded-lg border border-[#dfe5dc] bg-white shadow-lg"
        >
          <div className="border-b border-[#edf1eb] bg-[#fcfcf7] px-3.5 py-2 text-xs font-medium text-[#4f6055] flex items-center justify-between gap-2">
            <span>
              {intent.kind !== 'general'
                ? `Detected ${intent.label}: ${intent.normalized}`
                : 'Jump directly to a profile or dashboard'}
            </span>
            <span className="hidden sm:inline text-xs text-muted shrink-0">
              Enter for all results
            </span>
          </div>
          <ul className="divide-y divide-[#edf1eb]">
            {suggestions.map((item) => (
              <SearchSuggestionRow
                key={item.id}
                item={item}
                onSelect={selectSuggestion}
                onClose={() => setOpen(false)}
              />
            ))}
          </ul>
          <button
            type="button"
            onClick={() => {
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
