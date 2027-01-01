import { lazy, Suspense, useState } from 'react';
import type { AskAiStarter } from '../../types/askAi';
import { trackAction } from '../../utils/telemetry';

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

/** Opens the window that writes a prompt for the reader's own AI app, on whichever page it sits. */
export function AskAiButton({ label, className = SECONDARY_BUTTON_CLASS, starter }: AskAiButtonProps) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        aria-haspopup="dialog"
        onClick={() => {
          trackAction({
            surface: 'ai',
            action_name: 'ask_ai_open',
            item_id: starter?.label ?? label,
          });
          setOpen(true);
        }}
        className={className}
      >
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
