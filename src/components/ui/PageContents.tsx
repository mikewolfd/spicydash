import { useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { ChevronDown, ChevronUp, List } from 'lucide-react';
import { goToSection, usePageSections, type PageSection } from '../../hooks/usePageSections';

/** A page with fewer sections is short enough to scroll through. */
const MIN_SECTIONS = 4;

/** Letters of the alphabet share a row. */
const SHORT_LABEL = 3;

/** Keep desktop "On this page" on one clean line by grouping overflow items into "More". */
const MAX_INLINE_DESKTOP = 4;

const ROW_CLASS =
  'flex w-full min-h-11 sm:min-h-9 items-center py-2 text-left text-sm hover:bg-subtle cursor-pointer';

function SectionRows({
  sections,
  current,
  onChoose,
}: {
  sections: PageSection[];
  current?: HTMLElement | null;
  onChoose: (section: PageSection) => void;
}) {
  const currentRef = useRef<HTMLButtonElement>(null);
  useLayoutEffect(() => {
    currentRef.current?.scrollIntoView({ block: 'nearest' });
  }, []);
  return (
    <ol className="flex flex-wrap">
      {sections.map((section, i) => {
        const isCurrent = section.heading === current;
        const isShort = section.label.length <= SHORT_LABEL;
        return (
          <li
            key={`${i}-${section.label}`}
            className={`border-b border-line-subtle ${isShort ? 'w-1/6' : 'w-full'}`}
          >
            <button
              type="button"
              ref={isCurrent ? currentRef : undefined}
              aria-current={isCurrent ? 'location' : undefined}
              onClick={() => onChoose(section)}
              className={`${ROW_CLASS} ${isShort ? 'justify-center whitespace-nowrap' : 'px-4'} ${isCurrent ? 'bg-tint font-semibold text-link' : 'text-ink'}`}
            >
              {section.label}
            </button>
          </li>
        );
      })}
    </ol>
  );
}

/** Stays in the corner on tablet/desktop (md+) only — never occludes 390px mobile content. */
function FloatingContents({ sections, current }: { sections: PageSection[]; current: HTMLElement | null }) {
  const [isOpen, setIsOpen] = useState(false);
  const panelId = useId();
  const rootRef = useRef<HTMLDivElement>(null);
  const toggleRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      setIsOpen(false);
      toggleRef.current?.focus();
    };
    const onPointerDown = (e: PointerEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setIsOpen(false);
    };
    document.addEventListener('keydown', onKeyDown);
    document.addEventListener('pointerdown', onPointerDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('pointerdown', onPointerDown);
    };
  }, [isOpen]);

  return (
    <div
      ref={rootRef}
      className="pointer-events-none hidden md:flex fixed bottom-4 right-4 top-28 z-20 flex-col items-end justify-end gap-2 print:hidden"
    >
      {isOpen && (
        <div
          id={panelId}
          className="pointer-events-auto min-h-0 w-72 overflow-y-auto rounded-lg border border-line-strong bg-card shadow-sm"
        >
          <SectionRows
            sections={sections}
            current={current}
            onChoose={(section) => {
              setIsOpen(false);
              goToSection(section);
            }}
          />
        </div>
      )}
      <button
        ref={toggleRef}
        type="button"
        aria-expanded={isOpen}
        aria-controls={isOpen ? panelId : undefined}
        onClick={() => setIsOpen((open) => !open)}
        className="pointer-events-auto inline-flex min-h-11 shrink-0 items-center gap-2 rounded-md border border-line-strong bg-card px-3.5 text-sm font-semibold text-ink shadow-sm hover:border-accent-line hover:bg-subtle cursor-pointer"
      >
        <List className="h-4 w-4 shrink-0" aria-hidden="true" />
        <span>On this page</span>
      </button>
    </div>
  );
}

/**
 * Single-line section jump bar on desktop (grouping overflow into "More"),
 * collapsible inline accordion on phones (zero floating mobile FAB).
 */
export function PageContents({ action, children }: { action?: ReactNode; children?: ReactNode }) {
  const navRef = useRef<HTMLElement>(null);
  const listId = useId();
  const moreMenuId = useId();
  const moreRef = useRef<HTMLDivElement>(null);
  const { sections, current, isPast } = usePageSections(navRef);
  const [isOpen, setIsOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const isShown = sections.length >= MIN_SECTIONS;

  useEffect(() => {
    if (!moreOpen) return;
    const onPointerDown = (e: PointerEvent) => {
      if (!moreRef.current?.contains(e.target as Node)) setMoreOpen(false);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMoreOpen(false);
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [moreOpen]);

  const inlineSections = sections.length > MAX_INLINE_DESKTOP + 1 ? sections.slice(0, MAX_INLINE_DESKTOP) : sections;
  const overflowSections = sections.length > MAX_INLINE_DESKTOP + 1 ? sections.slice(MAX_INLINE_DESKTOP) : [];

  return (
    <nav
      ref={navRef}
      aria-label="On this page"
      hidden={!isShown}
      className={`border-y border-line print:hidden ${children ? 'py-3' : 'sm:py-3'}`}
    >
      {isShown && (
        <>
          {!children && (
            <div className="sm:hidden">
              <button
                type="button"
                aria-expanded={isOpen}
                aria-controls={isOpen ? listId : undefined}
                onClick={() => setIsOpen((open) => !open)}
                className="flex w-full min-h-12 items-center justify-between gap-3 text-left text-sm cursor-pointer"
              >
                <span>
                  <span className="font-semibold text-ink">On this page</span>{' '}
                  <span className="text-ink-secondary">{sections.length} sections</span>
                </span>
                {isOpen ? (
                  <ChevronUp className="h-4 w-4 shrink-0 text-link" aria-hidden="true" />
                ) : (
                  <ChevronDown className="h-4 w-4 shrink-0 text-link" aria-hidden="true" />
                )}
              </button>
              {isOpen && (
                <div id={listId} className="border-t border-line-subtle">
                  <SectionRows
                    sections={sections}
                    onChoose={(section) => {
                      setIsOpen(false);
                      goToSection(section);
                    }}
                  />
                </div>
              )}
            </div>
          )}
          <div className="flex items-center justify-between gap-4">
            <div
              className={`${
                children
                  ? 'flex flex-wrap gap-2'
                  : 'hidden sm:flex min-w-0 flex-nowrap items-center gap-x-5 overflow-visible'
              } items-center text-sm`}
            >
              <span className="shrink-0 font-semibold text-ink whitespace-nowrap">On this page</span>
              {children ?? (
                <>
                  {inlineSections.map((section, i) => {
                    const isShortLabel = section.label.length <= 28;
                    return (
                      <button
                        key={`${i}-${section.label}`}
                        type="button"
                        title={section.label}
                        onClick={() => goToSection(section)}
                        className={`inline-flex min-h-7 items-center text-left text-link underline-offset-2 hover:underline cursor-pointer ${
                          isShortLabel
                            ? 'shrink-0 whitespace-nowrap'
                            : 'min-w-0 max-w-80 shrink'
                        }`}
                      >
                        <span className={isShortLabel ? 'whitespace-nowrap' : 'truncate'}>
                          {section.label}
                        </span>
                      </button>
                    );
                  })}
                  {overflowSections.length > 0 && (
                    <div ref={moreRef} className="relative shrink-0">
                      <button
                        type="button"
                        aria-expanded={moreOpen}
                        aria-controls={moreOpen ? moreMenuId : undefined}
                        onClick={() => setMoreOpen((open) => !open)}
                        className="inline-flex min-h-7 items-center gap-1 rounded-sm border border-line bg-card px-2 text-xs font-semibold text-ink-secondary hover:border-accent-line hover:text-link whitespace-nowrap cursor-pointer"
                      >
                        <span>More ({overflowSections.length})</span>
                        <ChevronDown className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      </button>
                      {moreOpen && (
                        <div
                          id={moreMenuId}
                          className="absolute left-0 top-full z-30 mt-1.5 w-64 max-h-80 overflow-y-auto rounded-lg border border-line-strong bg-card shadow-sm"
                        >
                          <SectionRows
                            sections={overflowSections}
                            current={current}
                            onChoose={(section) => {
                              setMoreOpen(false);
                              goToSection(section);
                            }}
                          />
                        </div>
                      )}
                    </div>
                  )}
                </>
              )}
            </div>
            {action && <div className="shrink-0 max-sm:pb-3">{action}</div>}
          </div>
          {isPast && <FloatingContents sections={sections} current={current} />}
        </>
      )}
    </nav>
  );
}
