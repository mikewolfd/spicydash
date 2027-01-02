import { useEffect, useState } from 'react';
import { Building2, UserCheck } from 'lucide-react';
import type { GraphNodeSummary } from '../../../types/graph';
import { fetchGraphNodes } from '../../../utils/multiCatalogClient';
import { SuggestionBox } from '../../ui/SuggestionBox';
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
  const isOpen = open && !busy;
  const lookup = useNodeLookup(value, isOpen);

  const seenIds = new Set<string>();
  const uniqueNodes = lookup.nodes.filter((node) => {
    if (seenIds.has(node.id)) return false;
    seenIds.add(node.id);
    return true;
  });
  const labelCounts = new Map<string, number>();
  for (const node of uniqueNodes) {
    const key = node.label.trim().toLowerCase();
    labelCounts.set(key, (labelCounts.get(key) ?? 0) + 1);
  }

  return (
    <SuggestionBox
      id={id}
      label={label}
      value={value}
      placeholder={placeholder}
      busy={busy}
      open={open}
      onOpenChange={setOpen}
      message={describeLookup(lookup, value)}
      suggestions={uniqueNodes.map((node) => {
        const isDuplicate = (labelCounts.get(node.label.trim().toLowerCase()) ?? 0) > 1;
        const shortId = node.id.includes(':') ? node.id.split(':')[1].slice(0, 8) : node.id.slice(0, 8);
        return {
          id: node.id,
          label: node.label,
          Icon: isOrganizationKind(node.kind) ? Building2 : UserCheck,
          detail: (
            <>
              {isDuplicate && <span>{node.kind} · ID {shortId} · </span>}
              <span className="font-mono tabular-nums">{node.degree}</span>{' '}
              {node.degree === 1 ? 'link' : 'links'}
            </>
          ),
        };
      })}
      onChangeText={onChangeText}
      onChoose={(nodeId) => {
        const node = uniqueNodes.find((found) => found.id === nodeId);
        if (node) onSelectNode(node);
      }}
    />
  );
}
