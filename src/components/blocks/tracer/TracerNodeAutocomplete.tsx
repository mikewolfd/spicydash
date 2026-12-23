import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { Building2, UserCheck } from 'lucide-react';
import type { GraphNodeSummary } from '../../../types/graph';
import { fetchGraphNodes } from '../../../utils/multiCatalogClient';
import { TextInput } from '../../ui/ControlRow';
import { isOrganizationKind } from './TracerNodeLink';

const LOOKUP_DELAY_MS = 140;
const MAX_SUGGESTIONS = 7;

type LookupState =
  | { status: 'idle' | 'loading' | 'failed'; nodes: [] }
  | { status: 'done'; nodes: GraphNodeSummary[] };

const IDLE: LookupState = { status: 'idle', nodes: [] };

interface TracerNodeAutocompleteProps {
  id: string;
  label: string;
  value: string;
  placeholder: string;
  /** While a search runs the box keeps focus but cannot be changed. */
  busy?: boolean;
  onChangeText: (text: string) => void;
  onSelectNode: (node: GraphNodeSummary) => void;
}

function useNodeLookup(value: string, open: boolean): LookupState {
  const [lookup, setLookup] = useState<LookupState>(IDLE);
  useEffect(() => {
    if (!open) {
      setLookup(IDLE);
      return;
    }
    const controller = new AbortController();
    const timer = setTimeout(() => {
      setLookup({ status: 'loading', nodes: [] });
      fetchGraphNodes(value, MAX_SUGGESTIONS)
        .then((nodes) => {
          if (!controller.signal.aborted) setLookup({ status: 'done', nodes });
        })
        .catch((err) => {
          if (controller.signal.aborted) return;
          console.warn('[TracerNodeAutocomplete] node lookup failed:', err);
          setLookup({ status: 'failed', nodes: [] });
        });
    }, LOOKUP_DELAY_MS);
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [value, open]);
  return lookup;
}

function describeLookup(lookup: LookupState, value: string): string {
  switch (lookup.status) {
    case 'loading':
      return 'Searching indexed people and organizations…';
    case 'failed':
      return 'Suggestions are unavailable right now. You can still type a full name and search.';
    case 'done': {
      const count = lookup.nodes.length;
      if (count > 0) {
        return `${count} ${count === 1 ? 'suggestion' : 'suggestions'}. Use the arrow keys to choose one.`;
      }
      return value.trim()
        ? `No indexed match for “${value.trim()}”. Check the spelling or try a shorter name.`
        : 'Type a name to search.';
    }
    default:
      return '';
  }
}

export function TracerNodeAutocomplete({
  id,
  label,
  value,
  placeholder,
  busy = false,
  onChangeText,
  onSelectNode,
}: TracerNodeAutocompleteProps) {
  const [open, setOpen] = useState(false);
  const [highlight, setHighlight] = useState<{ nodes: GraphNodeSummary[]; index: number } | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const isOpen = open && !busy;
  const lookup = useNodeLookup(value, isOpen);
  const { nodes } = lookup;
  // Kept with its list, so a new list starts without one. Resetting it afterwards could undo a key press.
  const activeIndex = highlight?.nodes === nodes ? highlight.index : -1;
  const setActiveIndex = (index: number) => setHighlight({ nodes, index });
  const listboxId = `${id}-listbox`;
  const statusId = `${id}-status`;
  const showList = isOpen && nodes.length > 0;
  const message = isOpen ? describeLookup(lookup, value) : '';
  const optionId = (idx: number) => `${listboxId}-option-${idx}`;

  useEffect(() => {
    function handleOutsideClick(event: MouseEvent) {
      if (!containerRef.current?.contains(event.target as Node)) setOpen(false);
    }
    document.addEventListener('mousedown', handleOutsideClick);
    return () => document.removeEventListener('mousedown', handleOutsideClick);
  }, []);

  function choose(node: GraphNodeSummary) {
    onSelectNode(node);
    setOpen(false);
  }

  function handleKeyDown(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'Escape' && isOpen) {
      e.preventDefault();
      setOpen(false);
      return;
    }
    if (e.key === 'Enter' && showList && nodes[activeIndex]) {
      e.preventDefault();
      choose(nodes[activeIndex]);
      return;
    }
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    e.preventDefault();
    if (!isOpen) {
      setOpen(true);
      return;
    }
    if (nodes.length === 0) return;
    const step = e.key === 'ArrowDown' ? 1 : -1;
    const start = activeIndex < 0 && step < 0 ? 0 : activeIndex;
    setActiveIndex((start + step + nodes.length) % nodes.length);
  }

  return (
    <div
      ref={containerRef}
      className="relative"
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false);
      }}
    >
      <label
        htmlFor={id}
        className="block text-xs font-semibold text-ink-secondary mb-1"
      >
        {label}
      </label>
      <TextInput
        id={id}
        type="text"
        role="combobox"
        aria-autocomplete="list"
        aria-expanded={showList}
        aria-controls={listboxId}
        aria-activedescendant={showList && activeIndex >= 0 ? optionId(activeIndex) : undefined}
        aria-describedby={statusId}
        value={value}
        autoComplete="off"
        readOnly={busy}
        onFocus={() => setOpen(true)}
        onKeyDown={handleKeyDown}
        onChange={(e) => {
          onChangeText(e.target.value);
          setOpen(true);
        }}
        placeholder={placeholder}
        className="w-full"
      />
      {showList && (
        <ul
          id={listboxId}
          role="listbox"
          aria-label={`${label} suggestions`}
          className="absolute left-0 right-0 top-full z-30 mt-1 max-h-64 overflow-y-auto rounded-md border border-line bg-card shadow-sm"
        >
          {nodes.map((node, idx) => (
            <SuggestionOption
              key={node.id}
              id={optionId(idx)}
              node={node}
              isActive={idx === activeIndex}
              onHover={() => setActiveIndex(idx)}
              onChoose={() => choose(node)}
            />
          ))}
        </ul>
      )}
      <div
        id={statusId}
        role="status"
        className={
          message && !showList
            ? 'absolute left-0 right-0 top-full z-30 mt-1 rounded-md border border-line bg-card px-3 py-2.5 text-xs text-ink-secondary shadow-sm'
            : 'sr-only'
        }
      >
        {message}
      </div>
    </div>
  );
}

function SuggestionOption({
  id,
  node,
  isActive,
  onHover,
  onChoose,
}: {
  id: string;
  node: GraphNodeSummary;
  isActive: boolean;
  onHover: () => void;
  onChoose: () => void;
}) {
  const Icon = isOrganizationKind(node.kind) ? Building2 : UserCheck;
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
        <span className="font-medium text-ink truncate">{node.label}</span>
      </span>
      <span className="shrink-0 text-xs text-ink-muted">
        <span className="font-mono tabular-nums">{node.degree}</span>{' '}
        {node.degree === 1 ? 'link' : 'links'}
      </span>
    </li>
  );
}
