import { useEffect, useRef, useState } from 'react';
import { Building2, UserCheck } from 'lucide-react';
import type { GraphNodeSummary } from '../../../types/graph';
import { fetchGraphNodes } from '../../../utils/multiCatalogClient';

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
        className="block text-xs font-semibold text-[#3a4a40] mb-1"
      >
        {label}
      </label>
      <input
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
        className="w-full rounded-md border border-input-border bg-[#fcfcf7] px-3 py-2 text-sm text-[#1a211d] focus:border-[#245c3a] focus:outline-none"
      />
      {open && (nodes.length > 0 || loading) && (
        <div
          role="group"
          aria-label={`${label} suggestions`}
          className="absolute left-0 right-0 top-full z-30 mt-1 max-h-64 overflow-y-auto rounded-lg border border-[#dfe5dc] bg-white shadow-lg"
        >
          {loading && nodes.length === 0 ? (
            <div className="px-3 py-2.5 text-xs text-muted">
              Searching indexed people &amp; organizations...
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
                  className="flex w-full items-center justify-between gap-2 border-b border-[#edf1eb] px-3 py-2 text-left text-xs transition-colors last:border-b-0 hover:bg-[#f3f6f1] cursor-pointer"
                >
                  <span className="flex items-center gap-2 min-w-0">
                    <span
                      className={`flex h-5 w-5 shrink-0 items-center justify-center rounded border ${
                        isOrg
                          ? 'border-[#e7c8b7] bg-[#fbf0ea] text-[#964724]'
                          : 'border-[#bdd9dc] bg-[#e8f4f5] text-[#1d5c66]'
                      }`}
                      aria-hidden="true"
                    >
                      {isOrg ? (
                        <Building2 className="h-3 w-3" />
                      ) : (
                        <UserCheck className="h-3 w-3" />
                      )}
                    </span>
                    <span className="font-medium text-[#1a211d] truncate">
                      {node.label}
                    </span>
                  </span>
                  <span className="shrink-0 font-mono text-xs text-muted tabular-nums">
                    {node.degree} {node.degree === 1 ? 'link' : 'links'}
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
