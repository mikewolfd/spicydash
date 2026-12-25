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
import { findGlossaryUses, lookupGlossaryTerm } from '../../data/glossaryTerms';
import { GlossaryClaims } from './glossaryClaims';

const GlossaryClaimsContext = createContext<GlossaryClaims | null>(null);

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

const PANEL_EDGE_GAP_PX = 8;
const PANEL_WORD_GAP_PX = 6;
/** Long enough that a mouse crossing the page opens nothing, and that it can reach the panel. */
const HOVER_OPEN_MS = 150;
const HOVER_CLOSE_MS = 200;

type Box = Pick<DOMRect, 'left' | 'top' | 'bottom'>;

/** Where the panel goes on the screen: under its word, or above it when there is no room below. */
export function placePanel(
  word: Box,
  panel: { width: number; height: number },
  screen: { width: number; height: number }
): { left: number; top: number } {
  const maxLeft = screen.width - panel.width - PANEL_EDGE_GAP_PX;
  const below = word.bottom + PANEL_WORD_GAP_PX;
  const above = word.top - PANEL_WORD_GAP_PX - panel.height;
  const fitsBelow = below + panel.height <= screen.height - PANEL_EDGE_GAP_PX;
  return {
    left: Math.max(PANEL_EDGE_GAP_PX, Math.min(word.left, maxLeft)),
    top: fitsBelow || above < PANEL_EDGE_GAP_PX ? below : above,
  };
}

/** The panel sits in the browser's top layer, so tables and cards that cut their content do not cut it. */
function DefinitionPanel({ id, term, wordRef }: { id: string; term: string; wordRef: { current: HTMLElement | null } }) {
  const panelRef = useRef<HTMLSpanElement>(null);
  const [place, setPlace] = useState({ left: 0, top: 0 });

  useLayoutEffect(() => {
    const panel = panelRef.current;
    if (!panel) return;
    panel.showPopover?.();
    const update = () => {
      if (!wordRef.current) return;
      const { clientWidth: width, clientHeight: height } = document.documentElement;
      setPlace(placePanel(wordRef.current.getBoundingClientRect(), panel.getBoundingClientRect(), { width, height }));
    };
    update();
    window.addEventListener('resize', update);
    // Captured, so that a scrolling table or drawer counts too
    window.addEventListener('scroll', update, true);
    return () => {
      window.removeEventListener('resize', update);
      window.removeEventListener('scroll', update, true);
    };
  }, [wordRef]);

  const entry = lookupGlossaryTerm(term);
  if (!entry) return null;
  return (
    <span
      ref={panelRef}
      id={id}
      popover="manual"
      role="region"
      aria-label={`Definition of ${entry.term}`}
      style={{ left: `${place.left}px`, top: `${place.top}px` }}
      // Inside a link or a tile, a click on the explanation must not open the link
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
      }}
      className="fixed inset-auto m-0 w-72 max-w-full cursor-auto whitespace-normal rounded-md border border-line-strong bg-card p-3 text-left font-sans text-sm font-normal leading-snug text-ink-secondary shadow-sm"
    >
      <span className="block font-semibold text-ink">
        {entry.expansion ? `${entry.term}: ${entry.expansion}` : entry.term}
      </span>
      <span className="mt-1 block">{entry.definition}</span>
    </span>
  );
}

/**
 * Open and close state of one definition. A mouse opens it by resting on the word; a click or
 * tap keeps it open until the next click, a click elsewhere, or Escape.
 */
function useDefinitionState(rootRef: { current: HTMLElement | null }) {
  const [openedBy, setOpenedBy] = useState<'hover' | 'click' | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const isOpen = openedBy !== null;

  useEffect(() => () => clearTimeout(timer.current), []);
  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      // Only the definition closes, not the dialog it may be in
      e.stopPropagation();
      e.preventDefault();
      setOpenedBy(null);
    };
    const onPointerDown = (e: PointerEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpenedBy(null);
    };
    document.addEventListener('keydown', onKeyDown, true);
    document.addEventListener('pointerdown', onPointerDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown, true);
      document.removeEventListener('pointerdown', onPointerDown);
    };
  }, [isOpen, rootRef]);

  const later = (ms: number, change: () => void) => {
    clearTimeout(timer.current);
    timer.current = setTimeout(change, ms);
  };
  return {
    isOpen,
    setOpenedBy,
    toggle: () => {
      clearTimeout(timer.current);
      setOpenedBy((by) => (by === 'click' ? null : 'click'));
    },
    hoverProps: {
      // A tap also sends these events, and must not open what its click then closes
      onPointerEnter: (e: ReactPointerEvent) => {
        if (e.pointerType === 'mouse') later(HOVER_OPEN_MS, () => setOpenedBy((by) => by ?? 'hover'));
      },
      onPointerLeave: (e: ReactPointerEvent) => {
        if (e.pointerType === 'mouse') later(HOVER_CLOSE_MS, () => setOpenedBy((by) => (by === 'hover' ? null : by)));
      },
    },
  };
}

const UNDERLINE = 'border-b border-dotted border-ink-muted leading-tight';

export interface TermDefProps {
  term: string;
  children?: ReactNode;
  className?: string;
}

/** A word with its dictionary definition, opened by hover, tap or keyboard. */
export function TermDef({ term, children, className = '' }: TermDefProps) {
  const entry = lookupGlossaryTerm(term);
  const panelId = useId();
  const rootRef = useRef<HTMLSpanElement>(null);
  const wordRef = useRef<HTMLSpanElement>(null);
  const { isOpen, toggle, hoverProps } = useDefinitionState(rootRef);

  if (!entry) {
    return <>{children ?? term}</>;
  }

  // The button is 44px high on phones and 24px elsewhere. Negative margins give back exactly
  // what that adds, so the words of the sentence stay as far apart as in plain text.
  return (
    <span ref={rootRef} className={`relative inline-block ${className}`.trim()} {...hoverProps}>
      <button
        type="button"
        aria-expanded={isOpen}
        aria-controls={isOpen ? panelId : undefined}
        aria-label={`${typeof children === 'string' ? children : entry.term}: ${entry.expansion ?? 'what this means'}`}
        onClick={(e) => {
          e.stopPropagation();
          toggle();
        }}
        className="group/term inline-flex min-h-11 sm:min-h-6 -my-3.5 sm:-my-1 px-2 -mx-2 items-center align-baseline text-left text-inherit font-inherit hover:text-link focus:outline-none cursor-help"
      >
        <span
          ref={wordRef}
          className={`${UNDERLINE} group-hover/term:border-accent-line group-focus-visible/term:ring-2 group-focus-visible/term:ring-accent-line`}
        >
          {children ?? entry.term}
        </span>
      </button>
      {isOpen && <DefinitionPanel id={panelId} term={entry.term} wordRef={wordRef} />}
    </span>
  );
}

/**
 * The same definition for a word inside a link or button, which cannot hold a second button.
 * It opens on hover, and while the link or button has keyboard focus. A click still does what
 * the link or button does.
 */
function TermHint({ term, children }: { term: string; children: string }) {
  const panelId = useId();
  const rootRef = useRef<HTMLSpanElement>(null);
  const { isOpen, setOpenedBy, hoverProps } = useDefinitionState(rootRef);

  useEffect(() => {
    const control = rootRef.current?.closest('a[href], button');
    if (!control) return;
    const onFocus = () => {
      if (control.matches(':focus-visible')) setOpenedBy('hover');
    };
    const onLeave = () => setOpenedBy(null);
    control.addEventListener('focus', onFocus);
    control.addEventListener('blur', onLeave);
    control.addEventListener('click', onLeave);
    return () => {
      control.removeEventListener('focus', onFocus);
      control.removeEventListener('blur', onLeave);
      control.removeEventListener('click', onLeave);
    };
  }, [setOpenedBy]);

  return (
    <span ref={rootRef} className={UNDERLINE} {...hoverProps}>
      {children}
      {isOpen && <DefinitionPanel id={panelId} term={term} wordRef={rootRef} />}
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
   * `prose` explains a term at its first mention on the page. `label` explains it every time, for
   * the name of a figure, chart or column, where a reader looks for the meaning.
   */
  as?: 'prose' | 'label';
  /** Set when the text is part of a link or button. */
  inControl?: boolean;
}

const NO_TERMS: string[] = [];

/**
 * Text with its dictionary terms explained in place. Every part of the site that shows wording
 * uses this, so no page lists its own terms.
 */
export function GlossaryText({ text, as = 'prose', inControl = false }: GlossaryTextProps) {
  const uses = useMemo(() => (text ? findGlossaryUses(text) : []), [text]);
  const explainsAll = as === 'label' || inControl;
  const owned = useOwnedTerms(explainsAll ? NO_TERMS : uses.map(({ entry }) => entry.term));
  if (!text) return null;

  const nodes: ReactNode[] = [];
  let lastIndex = 0;
  for (const { entry, token, index } of uses) {
    if (!explainsAll && !owned.has(entry.term)) continue;
    if (index > lastIndex) nodes.push(text.slice(lastIndex, index));
    const Term = inControl ? TermHint : TermDef;
    nodes.push(
      <Term key={entry.term} term={entry.term}>
        {token}
      </Term>
    );
    lastIndex = index + token.length;
  }

  if (nodes.length === 0) return <>{text}</>;
  if (lastIndex < text.length) nodes.push(text.slice(lastIndex));
  return <>{nodes}</>;
}
