import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';

/**
 * The tap area of a glossary word reaches up to 14px past its line. That is not cut text, and the
 * smallest line of text is 16px.
 */
const OVERHANG_PX = 15;

/** Table text cut after a few lines, with a button that shows the rest when something is cut. */
export function ClampedCell({
  clampClass,
  className = '',
  children,
}: {
  clampClass: string;
  className?: string;
  children: ReactNode;
}) {
  const box = useRef<HTMLDivElement>(null);
  const [isOpen, setIsOpen] = useState(false);
  const [isCut, setIsCut] = useState(false);
  useLayoutEffect(() => {
    const element = box.current;
    if (!element || isOpen) return;
    // Text inside a link is cut by its own rule in index.css, so the box alone would look whole
    const measure = () =>
      setIsCut(
        [element, ...element.querySelectorAll('a > span:first-child')].some(
          ({ scrollHeight, clientHeight }) => scrollHeight > clientHeight + OVERHANG_PX
        )
      );
    measure();
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, [children, isOpen]);
  return (
    <>
      <div ref={box} data-clamp-cell={isOpen ? undefined : 'true'} className={`${className} ${isOpen ? '' : clampClass}`.trim()}>
        {children}
      </div>
      {(isCut || isOpen) && (
        <button
          type="button"
          aria-expanded={isOpen}
          onClick={() => setIsOpen(!isOpen)}
          className="mt-1 inline-flex min-h-11 sm:min-h-6 items-center text-xs font-medium text-link hover:underline underline-offset-2 cursor-pointer"
        >
          {isOpen ? 'Show less' : 'Show all text'}
        </button>
      )}
    </>
  );
}
