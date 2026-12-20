import { useEffect, useRef, useState } from 'react';
import { Building2, UserCheck } from 'lucide-react';
import type { GraphNodeSummary } from '../../../types/graph';
import { fetchGraphNodes } from '../../../utils/multiCatalogClient';
import { TextInput } from '../../ui/ControlRow';

interface TracerNodeAutocompleteProps {
  id: string;
  label: string;
  value: string;
  placeholder: string;
  onChangeText: (text: string) => void;
  onSelectNode: (node: GraphNodeSummary) => void;
}

export function TracerNodeAutocomplete({
  id,
  label,
  value,
  placeholder,
  onChangeText,
  onSelectNode,
}: TracerNodeAutocompleteProps) {
  const [open, setOpen] = useState(false);
  const [nodes, setNodes] = useState<GraphNodeSummary[]>([]);
  const [loading, setLoading] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    let active = true;
    const timer = setTimeout(() => {
      setLoading(true);
      fetchGraphNodes(value, 7)
        .then((res) => {
          if (active) setNodes(res);
        })
        .catch((err) => {
          console.warn('[TracerNodeAutocomplete] node lookup failed:', err);
          if (active) setNodes([]);
        })
        .finally(() => {
          if (active) setLoading(false);
        });
    }, 140);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [value, open]);

  useEffect(() => {
    function handleOutsideClick(event: MouseEvent) {
      if (
        containerRef.current &&
        !containerRef.current.contains(event.target as Node)
      ) {
        setOpen(false);
      }
    }
    document.addEventListener('mousedown', handleOutsideClick);
    return () => document.removeEventListener('mousedown', handleOutsideClick);
  }, []);

  return (
    <div
      ref={containerRef}
      className="relative"
      onKeyDown={(event) => {
        if (event.key === 'Escape') {
          document.getElementById(id)?.focus();
          setOpen(false);
        }
      }}
      onBlur={(event) => {
        if (
          event.relatedTarget &&
          !event.currentTarget.contains(event.relatedTarget)
        ) {
          setOpen(false);
        }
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
        value={value}
        autoComplete="off"
        onFocus={() => setOpen(true)}
        onChange={(e) => {
          onChangeText(e.target.value);
          setOpen(true);
        }}
        placeholder={placeholder}
        className="w-full"
      />
      {open && (nodes.length > 0 || loading) && (
        <div
          role="group"
          aria-label={`${label} suggestions`}
          className="absolute left-0 right-0 top-full z-30 mt-1 max-h-64 overflow-y-auto rounded-md border border-line bg-card shadow-sm"
        >
          {loading && nodes.length === 0 ? (
            <div className="px-3 py-2.5 text-xs text-ink-muted">
              Searching indexed people and organizations...
            </div>
          ) : (
            nodes.map((node) => {
              const isOrg = node.kind.toLowerCase().includes('org');
              return (
                <button
                  key={node.id}
                  type="button"
                  onClick={() => {
                    onSelectNode(node);
                    setOpen(false);
                  }}
                  className="flex min-h-11 sm:min-h-9 w-full items-center justify-between gap-2 border-b border-line-subtle px-3 py-2 text-left text-xs transition-colors last:border-b-0 hover:bg-subtle cursor-pointer"
                >
                  <span className="flex items-center gap-2 min-w-0">
                    <span
                      className="flex h-5 w-5 shrink-0 items-center justify-center rounded-sm border border-line bg-subtle text-ink-secondary"
                      aria-hidden="true"
                    >
                      {isOrg ? (
                        <Building2 className="h-3.5 w-3.5" />
                      ) : (
                        <UserCheck className="h-3.5 w-3.5" />
                      )}
                    </span>
                    <span className="font-medium text-ink truncate">
                      {node.label}
                    </span>
                  </span>
                  <span className="shrink-0 text-xs text-ink-muted">
                    <span className="font-mono tabular-nums">{node.degree}</span>{' '}
                    {node.degree === 1 ? 'link' : 'links'}
                  </span>
                </button>
              );
            })
          )}
        </div>
      )}
    </div>
  );
}
