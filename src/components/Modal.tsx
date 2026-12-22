import { type ReactNode, useLayoutEffect, useRef } from 'react';

interface ModalProps {
  titleId: string;
  descriptionId?: string;
  side?: boolean;
  onClose: () => void;
  children: ReactNode;
}

// Native modal focus containment, Escape, focus restoration and inert background.
export function Modal({ titleId, descriptionId, side, onClose, children }: ModalProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const pressBeganOnBackdropRef = useRef(false);
  useLayoutEffect(() => {
    const element = ref.current!;
    element.showModal();
    return () => element.close();
  }, []);
  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      aria-describedby={descriptionId}
      className="fixed inset-0 m-0 h-dvh max-h-none w-full max-w-none bg-transparent text-ink backdrop:bg-ink/40"
      onCancel={onClose}
    >
      <div
        className={
          side
            ? 'flex h-full justify-end'
            : 'flex h-full items-center justify-center p-4'
        }
        onMouseDown={(event) => {
          pressBeganOnBackdropRef.current = event.target === event.currentTarget;
        }}
        onClick={(event) => {
          // Dragging a text selection out of the box also ends in a click here
          if (event.target === event.currentTarget && pressBeganOnBackdropRef.current) onClose();
        }}
      >
        {children}
      </div>
    </dialog>
  );
}
