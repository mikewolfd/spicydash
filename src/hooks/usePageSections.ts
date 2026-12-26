import { useCallback, useEffect, useLayoutEffect, useState } from 'react';
import { flushSync } from 'react-dom';
import { jumpToElement } from '../utils/destinationModel';

export interface PageSection {
  label: string;
  heading: HTMLElement;
}

/** Section headings, and parts of a page that have a title but no heading of their own. */
const SECTION_SELECTOR = 'h2, [data-page-section]';
/** Headings of messages and windows, which are not parts of the page. */
const NOT_A_SECTION = 'nav, dialog, [role="alert"], [role="status"]';
/** A heading this far below the top of the window, just under the site header, has been reached. */
const REACHED_PX = 144;
/** Height of the site header on a phone, where it is tallest. */
const HEADER_PX = 100;

function readLabel(heading: HTMLElement): string {
  const copy = heading.cloneNode(true) as HTMLElement;
  // The explanation of a word can be open inside the heading
  copy.querySelectorAll('[popover]').forEach((panel) => panel.remove());
  return (copy.textContent ?? '').replace(/\s+/g, ' ').trim();
}

function readSections(main: Element): PageSection[] {
  return Array.from(main.querySelectorAll<HTMLElement>(SECTION_SELECTOR))
    .filter((heading) => !heading.closest(NOT_A_SECTION) && heading.checkVisibility?.() !== false)
    .map((heading) => ({ label: readLabel(heading), heading }))
    .filter(({ label }) => label !== '');
}

function sameSections(a: PageSection[], b: PageSection[]): boolean {
  return a.length === b.length && a.every((s, i) => s.heading === b[i].heading && s.label === b[i].label);
}

/** Goes to a section, and opens it first when only its title is showing. */
export function goToSection({ heading }: PageSection): void {
  const section = heading.closest('section');
  const opener = section?.querySelector<HTMLElement>('[data-opens-section]');
  if (!opener || opener.closest('section') !== section) {
    jumpToElement(heading);
    return;
  }
  const id = section?.id;
  opener.click();
  // An opened table takes the place of its closed card, and keeps the card's ID
  requestAnimationFrame(() => {
    const opened = id ? document.getElementById(id)?.querySelector<HTMLElement>(SECTION_SELECTOR) : null;
    const target = heading.isConnected ? heading : opened;
    if (target) jumpToElement(target);
  });
}

/**
 * The sections of the page around `anchorRef`, read from its headings, so no page keeps a list.
 * Also says which section is being read, and whether the anchor has scrolled off the top.
 */
export function usePageSections(anchorRef: { current: HTMLElement | null }) {
  const [sections, setSections] = useState<PageSection[]>([]);
  const [current, setCurrent] = useState<HTMLElement | null>(null);
  const [isPast, setIsPast] = useState(false);

  useLayoutEffect(() => {
    const main = anchorRef.current?.closest('main');
    if (!main) return;
    const update = () =>
      setSections((before) => {
        const now = readSections(main);
        return sameSections(before, now) ? before : now;
      });
    update();
    // Shown in the same frame as the sections it lists, so the page does not move later
    const observer = new MutationObserver(() => flushSync(update));
    observer.observe(main, { childList: true, subtree: true });
    return () => observer.disconnect();
  }, [anchorRef]);

  const locate = useCallback(() => {
    const anchor = anchorRef.current;
    if (!anchor) return;
    setIsPast(sections.length > 0 && anchor.getBoundingClientRect().bottom < HEADER_PX);
    let reached: { heading: HTMLElement; top: number } | null = null;
    for (const { heading } of sections) {
      const { top } = heading.getBoundingClientRect();
      if (top <= REACHED_PX && (!reached || top >= reached.top)) reached = { heading, top };
    }
    setCurrent(reached?.heading ?? null);
  }, [anchorRef, sections]);

  useEffect(() => {
    let frame = 0;
    const onScroll = () => {
      if (frame) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        locate();
      });
    };
    locate();
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll);
    return () => {
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
      if (frame) cancelAnimationFrame(frame);
    };
  }, [locate]);

  return { sections, current, isPast };
}
