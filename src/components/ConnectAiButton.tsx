import { lazy, Suspense, useState } from 'react';

const ConnectAiDialog = lazy(() =>
  import('./dialog/ConnectAiDialog').then((module) => ({
    default: module.ConnectAiDialog,
  }))
);

interface ConnectAiButtonProps {
  label: string;
  className: string;
}

/** Opens the steps for using these records from an AI assistant, on whichever page it sits. */
export function ConnectAiButton({ label, className }: ConnectAiButtonProps) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
        className={className}
      >
        {label}
      </button>
      {open && (
        <Suspense fallback={null}>
          <ConnectAiDialog onClose={() => setOpen(false)} />
        </Suspense>
      )}
    </>
  );
}
