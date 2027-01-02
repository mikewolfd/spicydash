import { useEffect, useLayoutEffect, useMemo, useState } from 'react';
import type { LiveSearchMatch, MultiCatalogSearchResponse } from '../types/entities';
import { crossCatalogMirrorKey, retainSearchEvidence, searchResultKey } from '../utils/ddkSearchMerge';
import { recheckSearchResponse } from '../utils/multiCatalogClient';

export function pinnedResultKey(match: LiveSearchMatch) {
  return crossCatalogMirrorKey(match) ?? searchResultKey(match);
}

/** Preserve the painted prefix. Rows below it can still follow the newest ranking. */
export function reconcilePinnedRows(
  pinned: LiveSearchMatch[], ranked: LiveSearchMatch[], windowFull = false
) {
  if (!pinned.length) return { matches: ranked, newCount: 0 };
  const byKey = new Map<string, number[]>();
  ranked.forEach((match, index) => {
    const key = pinnedResultKey(match);
    const positions = byKey.get(key) ?? [];
    positions.push(index);
    byKey.set(key, positions);
  });
  const used = new Set<number>();
  const matches: LiveSearchMatch[] = [];
  let last = -1;
  for (const previous of pinned) {
    const positions = byKey.get(pinnedResultKey(previous));
    // Expanded editions can share a mirror key. Prefer the very same edition when present.
    const exact = positions?.findIndex((i) => searchResultKey(ranked[i]) === searchResultKey(previous)) ?? -1;
    const index = positions?.splice(Math.max(0, exact), 1)[0];
    if (index === undefined) {
      // A full result window can push a still-public row past the retrieval limit.
      if (windowFull && !positions) {
        matches.push(previous);
        last = ranked.length;
      }
      continue;
    }
    used.add(index);
    last = Math.max(last, index);
    matches.push(retainSearchEvidence(ranked[index], previous));
  }
  let newCount = 0;
  ranked.forEach((match, index) => {
    if (used.has(index)) return;
    if (index < last) newCount++;
    else matches.push(match);
  });
  return { matches, newCount };
}

interface PaintedFrame {
  key: string;
  ready: boolean;
  pins: LiveSearchMatch[];
}

const emptyFrame = (key: string): PaintedFrame => ({ key, ready: false, pins: [] });

const SCROLL_PIN_THRESHOLD_PX = 120;

function isScrolledDown(): boolean {
  return typeof window !== 'undefined' && window.scrollY > SCROLL_PIN_THRESHOLD_PX;
}

export function useProgressivePinnedResults(
  requestKey: string, response: MultiCatalogSearchResponse | undefined, limit: number, graceMs = 180
) {
  const [frame, setFrame] = useState(() => emptyFrame(requestKey));
  if (frame.key !== requestKey) setFrame(emptyFrame(requestKey));
  const waiting = Boolean(response?.livePending && !frame.ready);
  useEffect(() => {
    if (!waiting) return;
    const timer = setTimeout(() => setFrame({ key: requestKey, ready: true, pins: [] }), graceMs);
    return () => clearTimeout(timer);
  }, [waiting, requestKey, graceMs]);

  const display = useMemo(() => {
    if (!response || waiting || frame.key !== requestKey) return { matches: [], newCount: 0 };
    // Auto-merge streaming results smoothly while the reader is at the top of the page.
    // Only pin painted rows when the user has scrolled down, avoiding mid-read jumps.
    if (!isScrolledDown()) return { matches: response.matches, newCount: 0 };
    // A withdrawal takes precedence over pinning, even if a full batch displaced that row.
    const pins = recheckSearchResponse({ ...response, matches: frame.pins }).matches;
    return reconcilePinnedRows(pins, response.matches, response.windowFull);
  }, [frame, requestKey, response, waiting]);

  useLayoutEffect(() => {
    if (!response?.livePending || waiting || frame.key !== requestKey) return;
    if (!isScrolledDown()) {
      if (frame.pins.length > 0) setFrame({ key: requestKey, ready: true, pins: [] });
      return;
    }
    const pins = display.matches.slice(0, limit);
    if (pins.length !== frame.pins.length ||
        pins.some((row, i) => searchResultKey(row) !== searchResultKey(frame.pins[i]))) {
      setFrame({ key: requestKey, ready: true, pins });
    }
  }, [display, frame, limit, requestKey, response, waiting]);

  return {
    waiting,
    progressive: frame.ready,
    ...display,
    applyRanking: () => setFrame({ key: requestKey, ready: true, pins: [] }),
  };
}
