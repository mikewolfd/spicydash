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
  type ReactNode,
} from 'react';
import {
  GLOSSARY_TOKEN_REGEX,
  lookupGlossaryTerm,
} from '../../data/glossaryTerms';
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

/**
 * Horizontal shift (px, zero or negative unless the word itself starts off
 * screen) that keeps a panel anchored to its word inside the viewport.
 */
export function computePanelShift(
  panelLeft: number,
  panelWidth: number,
  viewportWidth: number
): number {
  const maxLeft = viewportWidth - panelWidth - PANEL_EDGE_GAP_PX;
  const targetLeft = Math.max(PANEL_EDGE_GAP_PX, Math.min(panelLeft, maxLeft));
  return targetLeft - panelLeft;
}

export interface TermDefProps {
  term: string;
  children?: ReactNode;
  className?: string;
}

/**
 * Accessible inline glossary definition triggered by tap, click, or keyboard.
 * Closes on Escape or outside click and announces state to screen readers.
 */
export function TermDef({ term, children, className = '' }: TermDefProps) {
  const entry = lookupGlossaryTerm(term);
  const [open, setOpen] = useState(false);
  const popoverId = useId();
  const rootRef = useRef<HTMLSpanElement>(null);
  const panelRef = useRef<HTMLSpanElement>(null);
  const [panelShift, setPanelShift] = useState(0);

  useLayoutEffect(() => {
    if (!open) return;
    const placePanel = () => {
      const root = rootRef.current;
      const panel = panelRef.current;
      if (!root || !panel) return;
      setPanelShift(
        computePanelShift(
          root.getBoundingClientRect().left,
          panel.getBoundingClientRect().width,
          document.documentElement.clientWidth
        )
      );
    };
    placePanel();
    window.addEventListener('resize', placePanel);
    return () => window.removeEventListener('resize', placePanel);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        setOpen(false);
      }
    };
    const onPointerDown = (e: PointerEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('keydown', onKeyDown);
    document.addEventListener('pointerdown', onPointerDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('pointerdown', onPointerDown);
    };
  }, [open]);

  if (!entry) {
    return <>{children ?? term}</>;
  }

  // The word keeps its own size in the sentence. The ::after box widens only the area that
  // answers a tap: 44px on phones, 24px elsewhere.
  return (
    <span ref={rootRef} className={`relative inline ${className}`.trim()}>
      <button
        type="button"
        aria-expanded={open}
        aria-controls={open ? popoverId : undefined}
        aria-label={`${typeof children === 'string' ? children : entry.term}: ${entry.expansion}`}
        onClick={(e) => {
          e.stopPropagation();
          setOpen((prev) => !prev);
        }}
        className="relative align-baseline text-inherit font-inherit hover:text-link focus:outline-none focus:ring-2 focus:ring-accent-line rounded-sm cursor-help after:absolute after:left-1/2 after:top-1/2 after:h-11 after:w-11 after:min-w-full after:-translate-x-1/2 after:-translate-y-1/2 sm:after:h-6 sm:after:w-6 after:content-['']"
      >
        <span className="border-b border-dotted border-ink-muted hover:border-accent-line leading-tight">
          {children ?? entry.term}
        </span>
      </button>
      {open && (
        <span
          ref={panelRef}
          id={popoverId}
          style={{ left: panelShift }}
          role="region"
          aria-label={`Definition of ${entry.term}`}
          className="absolute top-full z-40 mt-1.5 w-64 max-w-xs rounded-md border border-line-strong bg-card p-3 text-left text-xs leading-snug text-ink shadow-sm"
        >
          <span className="block font-semibold text-ink">
            {entry.term} — {entry.expansion}
          </span>
          <span className="mt-1 block text-ink-secondary font-normal">
            {entry.definition}
          </span>
        </span>
      )}
    </span>
  );
}

interface GlossaryMatch {
  termKey: string;
  token: string;
  term: string;
  index: number;
}

/** First use of each glossary term in `text`, skipping terms it already spells out. */
function findGlossaryMatches(text: string): GlossaryMatch[] {
  const lowerText = text.toLowerCase();
  const found = new Map<string, GlossaryMatch>();
  for (const match of text.matchAll(GLOSSARY_TOKEN_REGEX)) {
    const entry = lookupGlossaryTerm(match[0]);
    if (!entry || lowerText.includes(entry.expansion.toLowerCase())) continue;
    const termKey = entry.term.toUpperCase();
    if (found.has(termKey)) continue;
    found.set(termKey, {
      termKey,
      token: match[0],
      term: entry.term,
      index: match.index,
    });
  }
  return [...found.values()];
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

/**
 * Wraps the first visible occurrence of any Section 8.1 acronym in plain prose
 * with `<TermDef>`. Leaves already-expanded mentions untouched.
 */
export function GlossaryText({ text }: { text: string }) {
  const matches = useMemo(() => (text ? findGlossaryMatches(text) : []), [text]);
  const owned = useOwnedTerms(matches.map((m) => m.termKey));
  if (!text) return null;

  const nodes: ReactNode[] = [];
  let lastIndex = 0;
  for (const match of matches) {
    if (!owned.has(match.termKey)) continue;
    if (match.index > lastIndex) nodes.push(text.slice(lastIndex, match.index));
    nodes.push(
      <TermDef key={match.termKey} term={match.term}>
        {match.token}
      </TermDef>
    );
    lastIndex = match.index + match.token.length;
  }

  if (nodes.length === 0) return <>{text}</>;
  if (lastIndex < text.length) nodes.push(text.slice(lastIndex));
  return <>{nodes}</>;
}
