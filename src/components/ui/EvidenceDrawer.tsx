import { useId, useState, type ReactNode } from 'react';
import { Modal } from '../Modal';
import { Button } from './Button';

export function EvidenceDrawer({
  title,
  children,
  label = title,
  onOpen,
}: {
  title: string;
  children: ReactNode;
  label?: string;
  onOpen?: () => void;
}) {
  const id = useId();
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button
        onClick={() => {
          onOpen?.();
          setOpen(true);
        }}
        aria-haspopup="dialog"
      >
        {label}
      </Button>
      {open && (
        <Modal side titleId={id} onClose={() => setOpen(false)}>
          <div className="h-full w-full max-w-lg space-y-5 overflow-y-auto bg-paper p-5 text-sm text-ink wrap-anywhere">
            <div className="flex items-center justify-between gap-3">
              <h2 id={id} className="font-editorial text-xl">{title}</h2>
              <Button onClick={() => setOpen(false)}>Close</Button>
            </div>
            {children}
          </div>
        </Modal>
      )}
    </>
  );
}
