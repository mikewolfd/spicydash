import { lazy, Suspense, useEffect, useState } from 'react';
import type { AskAiStarter } from '../../types/askAi';

const AskAiDialog = lazy(() =>
  import('./AskAiDialog').then((module) => ({ default: module.AskAiDialog }))
);

const SECONDARY_BUTTON_CLASS =
  'inline-flex min-h-11 sm:min-h-0 sm:h-9 items-center justify-center rounded-md border border-line-strong bg-card px-3.5 text-sm font-semibold text-ink transition-colors hover:border-accent-line hover:bg-subtle cursor-pointer';

interface AskAiButtonProps {
  label: string;
  /** Looks like the other secondary buttons unless the place needs something else. */
  className?: string;
  /** A question the page has already written, for the reader to send or change. */
  starter?: AskAiStarter;
}

/**
 * Opens the prompt / Export & Connect window and automatically closes it on
 * hashchange or popstate navigation so modals never stay stuck across routes.
 */
export function AskAiButton({ label, className = SECONDARY_BUTTON_CLASS, starter }: AskAiButtonProps) {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!open) return;
    const close = () => setOpen(false);
    window.addEventListener('hashchange', close);
    window.addEventListener('popstate', close);
    return () => {
      window.removeEventListener('hashchange', close);
      window.removeEventListener('popstate', close);
    };
  }, [open]);

  return (
    <>
      <button type="button" aria-haspopup="dialog" onClick={() => setOpen(true)} className={className}>
        {label}
      </button>
      {open && (
        <Suspense fallback={null}>
          <AskAiDialog starter={starter} onClose={() => setOpen(false)} />
        </Suspense>
      )}
    </>
  );
}
