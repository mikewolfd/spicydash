import { useEffect, useRef, useState, type ComponentType, type KeyboardEvent, type ReactNode } from 'react';
import { TextInput } from './ControlRow';

export interface Suggestion {
  id: string;
  label: string;
  /** What tells names that look the same apart, such as the number of connections. */
  detail: ReactNode;
  Icon: ComponentType<{ className?: string }>;
}

interface SuggestionBoxProps {
  id: string;
  label: string;
  /** Set when a heading beside the box already says what it is for. */
  hideLabel?: boolean;
  value: string;
  placeholder: string;
  inputSize?: 'default' | 'hero';
  /** While a search runs the box keeps focus but cannot be changed. */
  busy?: boolean;
  open: boolean;
  suggestions: readonly Suggestion[];
  /** What the list holds or why there is none. Read out, and shown when there is no list. */
  message: string;
  onOpenChange: (open: boolean) => void;
  onChangeText: (text: string) => void;
  onChoose: (id: string) => void;
}

/** A text box that suggests names while the reader types. Arrow keys, Enter and Escape work in it. */
export function SuggestionBox({
  id,
  label,
  hideLabel = false,
  value,
  placeholder,
  inputSize,
  busy = false,
  open,
  suggestions,
  message,
  onOpenChange,
  onChangeText,
  onChoose,
}: SuggestionBoxProps) {
  const [highlight, setHighlight] = useState<{ list: string; index: number } | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const isOpen = open && !busy;
  // Kept with its list, so a new list starts without one. Resetting it afterwards could undo a key press.
  const list = suggestions.map((suggestion) => suggestion.id).join('|');
  const activeIndex = highlight?.list === list ? highlight.index : -1;
  const setActiveIndex = (index: number) => setHighlight({ list, index });
  const listboxId = `${id}-listbox`;
  const statusId = `${id}-status`;
  const showList = isOpen && suggestions.length > 0;
  const shownMessage = isOpen ? message : '';
  const optionId = (idx: number) => `${listboxId}-option-${idx}`;

  useEffect(() => {
    if (!open) return;
    function handleOutsideClick(event: MouseEvent) {
      if (!containerRef.current?.contains(event.target as Node)) onOpenChange(false);
    }
    document.addEventListener('mousedown', handleOutsideClick);
    return () => document.removeEventListener('mousedown', handleOutsideClick);
  }, [open, onOpenChange]);

  function choose(chosen: string) {
    onChoose(chosen);
    setHighlight(null);
    onOpenChange(false);
  }

  function handleKeyDown(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'Escape' && isOpen) {
      e.preventDefault();
      onOpenChange(false);
      return;
    }
    if (e.key === 'Enter' && showList && suggestions[activeIndex]) {
      e.preventDefault();
      choose(suggestions[activeIndex].id);
      return;
    }
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    e.preventDefault();
    if (!isOpen) {
      onOpenChange(true);
      return;
    }
    if (suggestions.length === 0) return;
    const step = e.key === 'ArrowDown' ? 1 : -1;
    const start = activeIndex < 0 && step < 0 ? 0 : activeIndex;
    setActiveIndex((start + step + suggestions.length) % suggestions.length);
  }

  return (
    <div
      ref={containerRef}
      className="relative"
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) onOpenChange(false);
      }}
    >
      <label
        htmlFor={id}
        className={hideLabel ? 'sr-only' : 'block text-xs font-semibold text-ink-secondary mb-1'}
      >
        {label}
      </label>
      <TextInput
        id={id}
        type="text"
        role="combobox"
        inputSize={inputSize}
        aria-autocomplete="list"
        aria-expanded={showList}
        aria-controls={showList ? listboxId : undefined}
        aria-activedescendant={showList && activeIndex >= 0 ? optionId(activeIndex) : undefined}
        aria-describedby={statusId}
        value={value}
        autoComplete="off"
        readOnly={busy}
        onFocus={() => onOpenChange(true)}
        onKeyDown={handleKeyDown}
        onChange={(e) => {
          onChangeText(e.target.value);
          onOpenChange(true);
        }}
        placeholder={placeholder}
        className="w-full"
      />
      {showList && (
        <ul
          id={listboxId}
          role="listbox"
          aria-label={`${label} suggestions`}
          className="absolute left-0 right-0 top-full z-30 mt-1 max-h-80 overflow-y-auto rounded-md border border-line bg-card shadow-sm"
        >
          {suggestions.map((suggestion, idx) => (
            <SuggestionOption
              key={suggestion.id}
              id={optionId(idx)}
              suggestion={suggestion}
              isActive={idx === activeIndex}
              onHover={() => setActiveIndex(idx)}
              onChoose={() => choose(suggestion.id)}
            />
          ))}
        </ul>
      )}
      <div
        id={statusId}
        role="status"
        className={
          shownMessage && !showList
            ? 'absolute left-0 right-0 top-full z-30 mt-1 rounded-md border border-line bg-card px-3 py-2.5 text-xs text-ink-secondary shadow-sm'
            : 'sr-only'
        }
      >
        {shownMessage}
      </div>
    </div>
  );
}

function SuggestionOption({
  id,
  suggestion: { label, detail, Icon },
  isActive,
  onHover,
  onChoose,
}: {
  id: string;
  suggestion: Suggestion;
  isActive: boolean;
  onHover: () => void;
  onChoose: () => void;
}) {
  return (
    <li
      id={id}
      role="option"
      aria-selected={isActive}
      onMouseEnter={onHover}
      // Keeps focus in the text box, so the list does not close before the click lands.
      onMouseDown={(e) => e.preventDefault()}
      onClick={onChoose}
      className={`flex min-h-11 sm:min-h-9 w-full items-center justify-between gap-2 border-b border-line-subtle px-3 py-2 text-left text-xs transition-colors last:border-b-0 cursor-pointer ${
        isActive ? 'bg-subtle' : 'hover:bg-subtle'
      }`}
    >
      <span className="flex items-center gap-2 min-w-0">
        <span
          className="flex h-5 w-5 shrink-0 items-center justify-center rounded-sm border border-line bg-subtle text-ink-secondary"
          aria-hidden="true"
        >
          <Icon className="h-3.5 w-3.5" />
        </span>
        <span className="font-medium text-ink line-clamp-2">{label}</span>
      </span>
      <span className="shrink-0 text-xs text-ink-muted">{detail}</span>
    </li>
  );
}
