import { lazy, Suspense, useState } from 'react';

const AskAiDialog = lazy(() =>
  import('./AskAiDialog').then((module) => ({ default: module.AskAiDialog }))
);

interface AskAiButtonProps {
  label: string;
  className: string;
}

/** Opens the window that writes a prompt for the reader's own AI app, on whichever page it sits. */
export function AskAiButton({ label, className }: AskAiButtonProps) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" aria-haspopup="dialog" onClick={() => setOpen(true)} className={className}>
        {label}
      </button>
      {open && (
        <Suspense fallback={null}>
          <AskAiDialog onClose={() => setOpen(false)} />
        </Suspense>
      )}
    </>
  );
}
