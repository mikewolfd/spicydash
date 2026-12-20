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
import { Button } from './ui/Button';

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
  submitVariant?: 'primary' | 'secondary';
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
  submitVariant,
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
  const resolvedSubmitVariant = submitVariant ?? (isHero ? 'primary' : 'secondary');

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
        className={`flex w-full items-center bg-card border border-line-strong transition-colors focus-within:border-accent-line ${
          isHero
            ? 'min-h-14 rounded-lg pl-4 pr-1.5 py-1.5 shadow-xs'
            : 'min-h-11 sm:min-h-9 rounded-md pl-3 pr-1 py-1'
        }`}
      >
        <Search
          className={`shrink-0 text-ink-secondary ${
            isHero ? 'h-5 w-5 mr-3' : 'h-4 w-4 mr-2'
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
          className={`w-full min-w-0 min-h-11 sm:min-h-0 bg-transparent pr-2 text-ink placeholder:text-ink-muted focus:outline-none ${
            isHero ? 'text-base py-1.5' : 'text-base sm:text-sm py-1'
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
            className="mr-1 flex h-11 w-11 sm:h-8 sm:w-8 shrink-0 items-center justify-center rounded-md text-ink-muted hover:bg-subtle hover:text-ink cursor-pointer"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        )}

        <Button
          type="submit"
          variant={resolvedSubmitVariant}
          size={isHero ? 'hero' : 'default'}
          className="shrink-0"
        >
          Search
        </Button>
      </form>

      {showDropdown && (
        <div
          id={listboxId}
          role="group"
          aria-label="Matching public records, topics, and dashboards"
          className="absolute left-0 right-0 top-full z-40 mt-1.5 max-h-96 overflow-y-auto overscroll-contain rounded-lg border border-line bg-card shadow-sm"
        >
          <div className="border-b border-line-subtle bg-paper px-3.5 py-2 text-xs font-medium text-ink-secondary flex items-center justify-between gap-2">
            <span>
              {intent.kind !== 'general'
                ? `Detected ${intent.label}: ${intent.normalized}`
                : 'Jump directly to a profile or dashboard'}
            </span>
            <span className="hidden sm:inline text-xs text-ink-muted shrink-0">
              Enter for all results
            </span>
          </div>
          <ul className="divide-y divide-line-subtle">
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
            className="flex min-h-11 sm:min-h-9 w-full items-center justify-between border-t border-line bg-paper px-3.5 py-2 text-xs font-semibold text-link no-underline hover:bg-tint cursor-pointer"
          >
            <span className="inline-flex items-center gap-1.5">
              <Search className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>Search for &ldquo;{value.trim()}&rdquo;</span>
            </span>
            <ArrowRight className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          </button>
        </div>
      )}
    </div>
  );
}
