import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from 'react';
import { X } from 'lucide-react';
import { findGlossaryUses, lookupGlossaryTerm } from '../../data/glossaryTerms';
import { GlossaryClaims } from './glossaryClaims';
import {
  computePopoverPosition,
  MOBILE_SHEET_MAX_WIDTH_PX,
  POPOVER_OFFSET_PX,
  POPOVER_SHIFT_PADDING_PX,
} from './popoverPosition';

const GlossaryClaimsContext = createContext<GlossaryClaims | null>(null);
const GlossarySuppressedContext = createContext<boolean>(false);

/** Suppresses glossary dotted underlines inside headings, interactive controls, legends, or footers. */
export function GlossarySuppressedProvider({ children }: { children: ReactNode }) {
  return (
    <GlossarySuppressedContext.Provider value={true}>
      {children}
    </GlossarySuppressedContext.Provider>
  );
}

/**
 * Scopes first-use glossary wrapping to a single page view so each unfamiliar
 * acronym is explained once at its first visible occurrence (CL-UX-1 UX-30).
 * A new `resetKey` starts a new page view.
 */
export function GlossaryPageProvider({
  resetKey = '',
  children,
}: {
  resetKey?: string;
  children: ReactNode;
}) {
  const claimsRef = useRef<{ key: string; claims: GlossaryClaims } | null>(null);
  if (claimsRef.current?.key !== resetKey) {
    claimsRef.current = { key: resetKey, claims: new GlossaryClaims() };
  }
  return (
    <GlossaryClaimsContext.Provider value={claimsRef.current.claims}>
      {children}
    </GlossaryClaimsContext.Provider>
  );
}

/** Long enough that a mouse crossing the page opens nothing, and that it can reach the panel. */
const HOVER_OPEN_MS = 150;
const HOVER_CLOSE_MS = 200;

type Box = Pick<DOMRect, 'left' | 'top' | 'bottom'> & { right?: number };

/** Backwards-compatible wrapper around `computePopoverPosition` with offset(8), flip(), shift(16). */
export function placePanel(
  word: Box,
  panel: { width: number; height: number },
  screen: { width: number; height: number }
): { left: number; top: number } {
  const result = computePopoverPosition(
    { left: word.left, right: word.right ?? word.left, top: word.top, bottom: word.bottom },
    panel,
    screen,
    { offset: POPOVER_OFFSET_PX, padding: POPOVER_SHIFT_PADDING_PX }
  );
  return { left: result.left, top: result.top };
}

function isNarrowViewport(): boolean {
  if (typeof window === 'undefined') return false;
  if (typeof window.matchMedia === 'function') {
    if (window.matchMedia(`(max-width: ${MOBILE_SHEET_MAX_WIDTH_PX}px)`).matches) return true;
  }
  return window.innerWidth > 0 && window.innerWidth <= MOBILE_SHEET_MAX_WIDTH_PX;
}

/** Renders a clamped desktop popover with caret + close button, or a dismissible mobile bottom sheet. */
function DefinitionPanel({
  id,
  term,
  wordRef,
  onClose,
}: {
  id: string;
  term: string;
  wordRef: { current: HTMLElement | null };
  onClose: () => void;
}) {
  const panelRef = useRef<HTMLSpanElement>(null);
  const [isMobile, setIsMobile] = useState(isNarrowViewport);
  const [place, setPlace] = useState({ left: 16, top: 16, side: 'bottom' as 'bottom' | 'top', caretLeft: 24 });

  useLayoutEffect(() => {
    const update = () => {
      const mobile = isNarrowViewport();
      setIsMobile(mobile);
      if (mobile) return;
      const panel = panelRef.current;
      const word = wordRef.current;
      if (!panel || !word) return;
      panel.showPopover?.();
      const { clientWidth: width, clientHeight: height } = document.documentElement;
      const vw = width || window.innerWidth;
      const vh = height || window.innerHeight;
      setPlace(
        computePopoverPosition(word.getBoundingClientRect(), panel.getBoundingClientRect(), {
          width: vw,
          height: vh,
        })
      );
    };
    update();
    window.addEventListener('resize', update);
    window.addEventListener('scroll', update, true);
    return () => {
      window.removeEventListener('resize', update);
      window.removeEventListener('scroll', update, true);
    };
  }, [wordRef]);

  const entry = lookupGlossaryTerm(term);
  if (!entry) return null;

  if (isMobile) {
    return (
      <span
        data-testid="glossary-bottom-sheet"
        className="fixed inset-0 z-50 flex items-end justify-center bg-ink/40"
        onClick={(e) => {
          e.stopPropagation();
          onClose();
        }}
      >
        <span
          id={id}
          role="dialog"
          aria-modal="false"
          aria-label={`Definition of ${entry.term}`}
          onClick={(e) => e.stopPropagation()}
          className="block w-full max-w-lg rounded-t-lg border-t border-line-strong bg-card p-5 pb-7 text-left font-sans text-sm leading-relaxed text-ink-secondary shadow-sm"
        >
          <span className="flex items-start justify-between gap-3">
            <span className="block font-semibold text-base text-ink">
              {entry.expansion ? `${entry.term}: ${entry.expansion}` : entry.term}
            </span>
            <button
              type="button"
              onClick={onClose}
              aria-label={`Close definition of ${entry.term}`}
              className="inline-flex h-11 w-11 -mr-2 -mt-2 shrink-0 items-center justify-center rounded-md text-ink-secondary hover:bg-subtle hover:text-ink cursor-pointer"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </span>
          <span className="mt-2 block">{entry.definition}</span>
        </span>
      </span>
    );
  }

  return (
    <span
      ref={panelRef}
      id={id}
      popover="manual"
      role="region"
      aria-label={`Definition of ${entry.term}`}
      style={{ left: `${place.left}px`, top: `${place.top}px` }}
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
      }}
      className="fixed inset-auto m-0 w-72 max-w-full cursor-auto whitespace-normal rounded-md border border-line-strong bg-card p-3 pr-8 text-left font-sans text-sm font-normal leading-snug text-ink-secondary shadow-sm"
    >
      <span
        aria-hidden="true"
        style={{ left: `${place.caretLeft}px` }}
        className={`pointer-events-none absolute h-2.5 w-2.5 -translate-x-1/2 rotate-45 border-line-strong bg-card ${
          place.side === 'bottom' ? '-top-1.5 border-l border-t' : '-bottom-1.5 border-r border-b'
        }`}
      />
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          onClose();
        }}
        aria-label={`Close definition of ${entry.term}`}
        className="absolute right-1 top-1 inline-flex h-7 w-7 items-center justify-center rounded-sm text-ink-muted hover:bg-subtle hover:text-ink cursor-pointer"
      >
        <X className="h-3.5 w-3.5" aria-hidden="true" />
      </button>
      <span className="block font-semibold text-ink">
        {entry.expansion ? `${entry.term}: ${entry.expansion}` : entry.term}
      </span>
      <span className="mt-1 block">{entry.definition}</span>
    </span>
  );
}

/**
 * Open and close state of one definition. A mouse opens it by resting on the word; a click or
 * tap keeps it open until the next click, a click elsewhere, Escape, or route navigation.
 */
function useDefinitionState(rootRef: { current: HTMLElement | null }) {
  const [openedBy, setOpenedBy] = useState<'hover' | 'click' | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const isOpen = openedBy !== null;

  useEffect(() => () => clearTimeout(timer.current), []);
  useEffect(() => {
    if (!isOpen) return;
    const close = () => setOpenedBy(null);
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.stopPropagation();
      e.preventDefault();
      close();
    };
    const onPointerDown = (e: PointerEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) close();
    };
    document.addEventListener('keydown', onKeyDown, true);
    document.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('hashchange', close);
    return () => {
      document.removeEventListener('keydown', onKeyDown, true);
      document.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('hashchange', close);
    };
  }, [isOpen, rootRef]);

  const later = (ms: number, change: () => void) => {
    clearTimeout(timer.current);
    timer.current = setTimeout(change, ms);
  };
  return {
    isOpen,
    close: () => {
      clearTimeout(timer.current);
      setOpenedBy(null);
    },
    toggle: () => {
      clearTimeout(timer.current);
      setOpenedBy((by) => (by === 'click' ? null : 'click'));
    },
    hoverProps: {
      onPointerEnter: (e: ReactPointerEvent) => {
        if (e.pointerType === 'mouse') later(HOVER_OPEN_MS, () => setOpenedBy((by) => by ?? 'hover'));
      },
      onPointerLeave: (e: ReactPointerEvent) => {
        if (e.pointerType === 'mouse') later(HOVER_CLOSE_MS, () => setOpenedBy((by) => (by === 'hover' ? null : by)));
      },
    },
  };
}

const BANNED_GLOSSARY_ANCESTORS = 'h1, h2, h3, button, a, [role="tab"], [role="button"], legend, footer';

const UNDERLINE = 'border-b border-dotted border-ink-muted';

export interface TermDefProps {
  term: string;
  children?: ReactNode;
  className?: string;
}

/** A word in body prose with its dictionary definition, opened by hover, tap, or keyboard. */
export function TermDef({ term, children, className = '' }: TermDefProps) {
  const suppressed = useContext(GlossarySuppressedContext);
  const entry = lookupGlossaryTerm(term);
  const panelId = useId();
  const probeRef = useRef<HTMLSpanElement>(null);
  const rootRef = useRef<HTMLSpanElement>(null);
  const wordRef = useRef<HTMLSpanElement>(null);
  const [canTrigger, setCanTrigger] = useState(false);
  const { isOpen, close, toggle, hoverProps } = useDefinitionState(rootRef);

  useLayoutEffect(() => {
    if (suppressed || !entry || canTrigger) return;
    if (probeRef.current && !probeRef.current.closest(BANNED_GLOSSARY_ANCESTORS)) {
      setCanTrigger(true);
    }
  }, [suppressed, entry, canTrigger]);

  if (suppressed || !entry) {
    return <>{children ?? term}</>;
  }

  if (!canTrigger) {
    return <span ref={probeRef}>{children ?? entry.term}</span>;
  }

  return (
    <span ref={rootRef} className={`relative inline ${className}`.trim()} {...hoverProps}>
      <button
        type="button"
        data-glossary-trigger="true"
        aria-expanded={isOpen}
        aria-controls={isOpen ? panelId : undefined}
        aria-label={`${typeof children === 'string' ? children : entry.term}: ${entry.expansion ?? 'what this means'}`}
        onClick={(e) => {
          e.stopPropagation();
          toggle();
        }}
        className="group/term inline p-0 align-baseline text-left text-inherit font-inherit hover:text-link focus:outline-none cursor-help"
      >
        <span
          ref={wordRef}
          className={`${UNDERLINE} group-hover/term:border-accent-line group-focus-visible/term:ring-2 group-focus-visible/term:ring-accent-line`}
        >
          {children ?? entry.term}
        </span>
      </button>
      {isOpen && <DefinitionPanel id={panelId} term={entry.term} wordRef={wordRef} onClose={close} />}
    </span>
  );
}

const NO_CLAIMS_SUBSCRIPTION = () => () => undefined;

/**
 * Which of `terms` this component instance should explain. Outside a page
 * provider every instance explains its own terms.
 */
function useOwnedTerms(terms: string[]): Set<string> {
  const claims = useContext(GlossaryClaimsContext);
  const instanceId = useId();
  const termsKey = terms.join('|');

  useLayoutEffect(() => {
    claims?.setTerms(instanceId, termsKey ? termsKey.split('|') : []);
  }, [claims, instanceId, termsKey]);
  useLayoutEffect(() => () => claims?.release(instanceId), [claims, instanceId]);

  const readOwned = useCallback(
    () => (claims ? claims.ownedBy(instanceId) : termsKey),
    [claims, instanceId, termsKey]
  );
  const owned = useSyncExternalStore(
    claims?.subscribe ?? NO_CLAIMS_SUBSCRIPTION,
    readOwned,
    readOwned
  );
  return useMemo(() => new Set(owned.split('|')), [owned]);
}

export interface GlossaryTextProps {
  text: string;
  /**
   * `prose` explains a term at its first mention on the page. `label` explains it every time
   * when placed outside headings, buttons, links, tabs, legends, and footers.
   */
  as?: 'prose' | 'label';
  /** When true, strictly suppresses glossary triggers/underlines (WCAG 4.1.2). */
  inControl?: boolean;
}

const NO_TERMS: string[] = [];

/**
 * Body-prose text with its dictionary terms explained in place.
 * Never renders dotted underlines or nested buttons inside controls, headings, legends, or footers.
 */
export function GlossaryText({ text, as = 'prose', inControl = false }: GlossaryTextProps) {
  const suppressed = useContext(GlossarySuppressedContext);
  const probeRef = useRef<HTMLSpanElement>(null);
  const [allowedInParent, setAllowedInParent] = useState(false);

  useLayoutEffect(() => {
    if (suppressed || inControl || !text || allowedInParent) return;
    if (probeRef.current && !probeRef.current.closest(BANNED_GLOSSARY_ANCESTORS)) {
      setAllowedInParent(true);
    }
  }, [suppressed, inControl, text, allowedInParent]);

  const active = Boolean(text && !inControl && !suppressed && allowedInParent);
  const uses = useMemo(() => (active ? findGlossaryUses(text) : []), [active, text]);
  const explainsAll = as === 'label';
  const owned = useOwnedTerms(active && !explainsAll ? uses.map(({ entry }) => entry.term) : NO_TERMS);

  if (!text) return null;
  if (inControl || suppressed) return <>{text}</>;
  if (!allowedInParent) return <span ref={probeRef}>{text}</span>;

  const nodes: ReactNode[] = [];
  let lastIndex = 0;
  for (const { entry, token, index } of uses) {
    if (!explainsAll && !owned.has(entry.term)) continue;
    if (index > lastIndex) nodes.push(text.slice(lastIndex, index));
    nodes.push(
      <TermDef key={entry.term} term={entry.term}>
        {token}
      </TermDef>
    );
    lastIndex = index + token.length;
  }

  if (nodes.length === 0) return <>{text}</>;
  if (lastIndex < text.length) nodes.push(text.slice(lastIndex));
  return <>{nodes}</>;
}
