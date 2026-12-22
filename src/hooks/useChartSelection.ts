import { useRef, useState } from 'react';
import type { KeyboardEvent, MouseEvent } from 'react';

function isInteractiveChild(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) return false;
  return Boolean(target.closest('a[href], button'));
}

function nextIndexForKey(key: string, idx: number, count: number): number | null {
  switch (key) {
    case 'ArrowRight':
    case 'ArrowDown':
      return (idx + 1) % count;
    case 'ArrowLeft':
    case 'ArrowUp':
      return (idx - 1 + count) % count;
    case 'Home':
      return 0;
    case 'End':
      return count - 1;
    default:
      return null;
  }
}

/**
 * Selection for charts whose bars, dots or rows open the detail panel. A click,
 * Enter or Space toggles an item, the arrow, Home and End keys move between
 * items, and Escape clears the selection.
 */
export function useChartSelection<T extends HTMLElement | SVGElement = HTMLButtonElement>(
  count: number
) {
  const [selectedIdx, setSelectedIdx] = useState<number | null>(null);
  const itemRefs = useRef<Array<T | null>>([]);
  // The chart can get fewer items while one is selected.
  const activeIdx = selectedIdx !== null && selectedIdx < count ? selectedIdx : null;

  const clear = () => setSelectedIdx(null);
  const toggle = (idx: number) => setSelectedIdx((prev) => (prev === idx ? null : idx));

  function handleKeyDown(e: KeyboardEvent, idx: number) {
    if (e.key === 'Escape') {
      e.preventDefault();
      clear();
      return;
    }
    if (e.key === 'Enter' || e.key === ' ') {
      // A button turns these keys into a click by itself.
      if (isInteractiveChild(e.target)) return;
      e.preventDefault();
      toggle(idx);
      return;
    }
    const nextIdx = nextIndexForKey(e.key, idx, count);
    if (nextIdx === null) return;
    e.preventDefault();
    setSelectedIdx(nextIdx);
    itemRefs.current[nextIdx]?.focus();
  }

  return {
    activeIdx,
    clear,
    /** For the element that takes focus: the bar's button or the point's group. */
    itemProps: (idx: number) => ({
      ref: (el: T | null) => {
        itemRefs.current[idx] = el;
      },
      'data-chart-item-idx': idx,
      'aria-pressed': activeIdx === idx,
      onClick: () => toggle(idx),
      onKeyDown: (e: KeyboardEvent) => handleKeyDown(e, idx),
    }),
    /** For the row around an item, so that a click beside the bar selects it too. */
    rowProps: (idx: number) => ({
      onClick: (e: MouseEvent) => {
        if (!isInteractiveChild(e.target)) toggle(idx);
      },
    }),
  };
}
