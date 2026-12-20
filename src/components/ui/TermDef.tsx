import {
  createContext,
  useContext,
  useEffect,
  useId,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import {
  GLOSSARY_TOKEN_REGEX,
  lookupGlossaryTerm,
} from '../../data/glossaryTerms';

const GlossarySeenContext = createContext<Set<string> | null>(null);

/**
 * Scopes first-use glossary wrapping to a single page view so each unfamiliar
 * acronym is explained once at its first visible occurrence (CL-UX-1 UX-30).
 */
export function GlossaryPageProvider({
  resetKey,
  children,
}: {
  resetKey?: string;
  children: ReactNode;
}) {
  const seenRef = useRef<Set<string>>(new Set());
  const prevKeyRef = useRef(resetKey);
  if (prevKeyRef.current !== resetKey) {
    prevKeyRef.current = resetKey;
    seenRef.current = new Set();
  }
  return (
    <GlossarySeenContext.Provider value={seenRef.current}>
      {children}
    </GlossarySeenContext.Provider>
  );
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

  return (
    <span ref={rootRef} className={`relative inline-block ${className}`.trim()}>
      <button
        type="button"
        aria-expanded={open}
        aria-controls={open ? popoverId : undefined}
        aria-label={`${children ?? entry.term}: ${entry.expansion}`}
        onClick={(e) => {
          e.stopPropagation();
          setOpen((prev) => !prev);
        }}
        className="inline border-b border-dotted border-ink-muted text-inherit font-inherit hover:border-accent-line hover:text-link focus:outline-none focus:ring-2 focus:ring-accent-line rounded-sm cursor-help"
      >
        {children ?? entry.term}
      </button>
      {open && (
        <span
          id={popoverId}
          role="region"
          aria-label={`Definition of ${entry.term}`}
          className="absolute left-0 top-full z-40 mt-1.5 w-64 max-w-xs rounded-md border border-line-strong bg-card p-3 text-left text-xs leading-snug text-ink shadow-sm"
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

/**
 * Wraps the first visible occurrence of any Section 8.1 acronym in plain prose
 * with `<TermDef>`. Leaves already-expanded mentions untouched.
 */
export function GlossaryText({ text }: { text: string }) {
  const seen = useContext(GlossarySeenContext);
  if (!text) return null;

  const nodes: ReactNode[] = [];
  let lastIndex = 0;
  GLOSSARY_TOKEN_REGEX.lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = GLOSSARY_TOKEN_REGEX.exec(text)) !== null) {
    const token = match[0];
    const entry = lookupGlossaryTerm(token);
    if (!entry) continue;
    const upperKey = entry.term.toUpperCase();

    // Skip if already seen on this page or already spelled out right next to it
    const alreadyExpanded = text.toLowerCase().includes(entry.expansion.toLowerCase());
    if (alreadyExpanded || (seen && seen.has(upperKey))) {
      continue;
    }
    if (seen) seen.add(upperKey);

    if (match.index > lastIndex) {
      nodes.push(text.slice(lastIndex, match.index));
    }
    nodes.push(
      <TermDef key={`${upperKey}-${match.index}`} term={entry.term}>
        {token}
      </TermDef>
    );
    lastIndex = match.index + token.length;
  }

  if (nodes.length === 0) return <>{text}</>;
  if (lastIndex < text.length) nodes.push(text.slice(lastIndex));
  return <>{nodes}</>;
}
