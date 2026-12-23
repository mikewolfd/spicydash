import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';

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
    const measure = () => setIsCut(element.scrollHeight > element.clientHeight + 1);
    measure();
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, [children, isOpen]);
  return (
    <>
      <div ref={box} data-clamp-cell="true" className={`${className} ${isOpen ? '' : clampClass}`.trim()}>
        {children}
      </div>
      {(isCut || isOpen) && (
        <button
          type="button"
          aria-expanded={isOpen}
          onClick={() => setIsOpen(!isOpen)}
          className="mt-0.5 inline-flex min-h-11 sm:min-h-6 items-center text-xs font-medium text-link hover:underline underline-offset-2 cursor-pointer"
        >
          {isOpen ? 'Show less' : 'Show all text'}
        </button>
      )}
    </>
  );
}
