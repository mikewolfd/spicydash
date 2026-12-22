import { useCallback, useEffect, useState } from 'react';

const PREFIX_SLUG_MAX_CHARS = 20;

function shortHash(text: string): string {
  let hash = 5381;
  for (let i = 0; i < text.length; i += 1) {
    hash = ((hash * 33) ^ text.charCodeAt(i)) >>> 0;
  }
  return hash.toString(36).slice(0, 5).padStart(5, '0');
}

/**
 * Converts a section or table identifier into a short, deterministic URL
 * parameter prefix (e.g., "agency-oira-rules" -> "tb_agency_oira_rules_").
 * An id that is too long, or that loses characters on the way, also gets a
 * hash of the full id, so two tables on one page do not share a prefix.
 */
export function makeWidgetParamPrefix(rawId: string, prefix = 'tb'): string {
  const fullSlug = rawId
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
  const slug = fullSlug.slice(0, PREFIX_SLUG_MAX_CHARS) || 't';
  const isLossless = slug === rawId.replace(/-/g, '_');
  return isLossless ? `${prefix}_${slug}_` : `${prefix}_${slug}_${shortHash(rawId)}_`;
}

export function readHashQueryParams(rawHash?: string): Map<string, string> {
  const out = new Map<string, string>();
  const hash =
    rawHash !== undefined
      ? rawHash
      : typeof window !== 'undefined'
        ? window.location.hash
        : '';
  const qIdx = hash.indexOf('?');
  if (qIdx < 0) return out;
  const qs = new URLSearchParams(hash.slice(qIdx + 1));
  qs.forEach((val, key) => {
    out.set(key, val);
  });
  return out;
}

export function writeHashQueryParams(
  updates: Record<string, string | null | undefined>
): void {
  if (typeof window === 'undefined') return;
  const hash = window.location.hash || '#/';
  const qIdx = hash.indexOf('?');
  const base = qIdx >= 0 ? hash.slice(0, qIdx) : hash;
  const params = new URLSearchParams(qIdx >= 0 ? hash.slice(qIdx + 1) : '');
  for (const [k, v] of Object.entries(updates)) {
    if (v === null || v === undefined || v === '') params.delete(k);
    else params.set(k, v);
  }
  const qs = params.toString().replace(/\+/g, '%20');
  const nextHash = qs ? `${base}?${qs}` : base;
  if (nextHash === window.location.hash) return;
  try {
    window.history.replaceState(window.history.state, '', nextHash);
  } catch {
    // Expected: restricted iframe fallback when replaceState is unavailable
    window.location.hash = nextHash;
  }
}

export function preserveWidgetParamsOnHash(
  nextHash: string,
  previousHash: string
): string {
  const prev = readHashQueryParams(previousHash);
  const widgetEntries: [string, string][] = [];
  prev.forEach((val, key) => {
    if (key.startsWith('tb_') || key.startsWith('tr_')) {
      widgetEntries.push([key, val]);
    }
  });
  if (widgetEntries.length === 0) return nextHash;
  const qIdx = nextHash.indexOf('?');
  const base = qIdx >= 0 ? nextHash.slice(0, qIdx) : nextHash;
  const params = new URLSearchParams(qIdx >= 0 ? nextHash.slice(qIdx + 1) : '');
  for (const [k, v] of widgetEntries) {
    if (!params.has(k)) params.set(k, v);
  }
  const qs = params.toString().replace(/\+/g, '%20');
  return qs ? `${base}?${qs}` : base;
}

/**
 * React hook for syncing short namespaced widget state (table mode/sort/filter,
 * connection tracer tab/names) with the URL hash query string so state survives
 * reload and Back/Forward without pushing extra history entries.
 */
export function useUrlWidgetParam(
  key: string,
  defaultValue = ''
): [string, (next: string) => void] {
  const readFromUrl = () => readHashQueryParams().get(key) || defaultValue;
  const [state, setState] = useState(() => ({ key, value: readFromUrl() }));
  let value = state.value;
  if (state.key !== key) {
    // The component now shows another table: take that table's value, not the old one
    value = readFromUrl();
    setState({ key, value });
  }

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const syncFromHash = () => {
      setState({ key, value: readHashQueryParams().get(key) || defaultValue });
    };
    window.addEventListener('popstate', syncFromHash);
    return () => window.removeEventListener('popstate', syncFromHash);
  }, [key, defaultValue]);

  const setValue = useCallback(
    (next: string) => {
      setState({ key, value: next });
      writeHashQueryParams({ [key]: next === defaultValue ? null : next });
    },
    [key, defaultValue]
  );

  return [value, setValue];
}
