import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { X } from 'lucide-react';
import type { LiveDdkIndex } from '../types/catalog';
import {
  buildAiCodingPrompt,
  DEFAULT_AI_QUESTION,
  SPICYGOV_POINTER_URL,
} from '../utils/aiPromptBuilder';
import { copyTextToClipboard } from '../utils/clipboard';
import { BuildWithAiPromptControls } from './dialog/BuildWithAiPromptControls';
import { Modal } from './Modal';

interface BuildWithAiDialogProps {
  open: boolean;
  onClose: () => void;
  liveDdkIndex: LiveDdkIndex | null;
  triggerRef?: React.RefObject<HTMLButtonElement | null>;
}

export function BuildWithAiDialog({
  open,
  onClose,
  liveDdkIndex,
}: BuildWithAiDialogProps) {
  const [question, setQuestion] = useState(DEFAULT_AI_QUESTION);
  const [copiedPrompt, setCopiedPrompt] = useState(false);
  const [copiedCatalog, setCopiedCatalog] = useState(false);
  const [showManualCopy, setShowManualCopy] = useState(false);
  const [statusMessage, setStatusMessage] = useState('');

  const questionInputRef = useRef<HTMLTextAreaElement | null>(null);
  const manualPromptRef = useRef<HTMLTextAreaElement | null>(null);

  const headingId = useId();
  const descId = useId();
  const questionId = useId();

  const catalogUrl = liveDdkIndex?.catalogDdkUrl || SPICYGOV_POINTER_URL;
  const hasResolvedCatalogJson = Boolean(liveDdkIndex?.catalogDdkUrl);

  const promptText = useMemo(
    () =>
      buildAiCodingPrompt({
        question,
        catalogDdkUrl: liveDdkIndex?.catalogDdkUrl,
        releaseShortId: liveDdkIndex?.releaseShortId,
      }),
    [question, liveDdkIndex?.catalogDdkUrl, liveDdkIndex?.releaseShortId]
  );

  useEffect(() => {
    if (!open) return;
    setCopiedPrompt(false);
    setCopiedCatalog(false);
    setStatusMessage('');

    const raf = requestAnimationFrame(() => {
      questionInputRef.current?.focus();
    });

    return () => cancelAnimationFrame(raf);
  }, [open]);

  if (!open) return null;

  async function handleCopyPrompt() {
    const ok = await copyTextToClipboard(promptText);
    if (ok) {
      setCopiedPrompt(true);
      setStatusMessage('Prompt copied to clipboard. Paste it into your coding agent.');
      setTimeout(() => setCopiedPrompt(false), 2400);
    } else {
      setShowManualCopy(true);
      setStatusMessage(
        'Clipboard access is unavailable. Select and copy the prompt text below.'
      );
      requestAnimationFrame(() => {
        manualPromptRef.current?.focus();
        manualPromptRef.current?.select();
      });
    }
  }

  async function handleCopyCatalogLink() {
    const ok = await copyTextToClipboard(catalogUrl);
    if (ok) {
      setCopiedCatalog(true);
      setStatusMessage('Catalog URL copied to clipboard.');
      setTimeout(() => setCopiedCatalog(false), 2400);
    } else {
      setShowManualCopy(true);
      setStatusMessage(
        'Clipboard access is unavailable. Copy the catalog URL from the prompt text below.'
      );
      requestAnimationFrame(() => {
        manualPromptRef.current?.focus();
        manualPromptRef.current?.select();
      });
    }
  }

  return (
    <Modal titleId={headingId} descriptionId={descId} onClose={onClose}>
      <div className="w-full max-w-xl max-h-full overflow-y-auto rounded-lg border border-line bg-paper shadow-sm">
        <div className="flex items-start justify-between gap-4 border-b border-line bg-card px-5 py-4 sm:px-6">
          <div>
            <h2
              id={headingId}
              className="font-editorial font-normal text-2xl text-ink"
            >
              Build with your AI
            </h2>
            <p id={descId} className="mt-1 text-xs sm:text-sm text-ink-secondary">
              Paste the prompt into your coding agent.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close dialog"
            className="inline-flex min-h-11 min-w-11 sm:min-h-0 sm:min-w-0 sm:h-9 sm:w-9 items-center justify-center rounded-md text-ink-secondary transition-colors hover:bg-subtle hover:text-ink cursor-pointer"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <BuildWithAiPromptControls
          questionId={questionId}
          question={question}
          onChangeQuestion={setQuestion}
          questionInputRef={questionInputRef}
          manualPromptRef={manualPromptRef}
          catalogUrl={catalogUrl}
          hasResolvedCatalogJson={hasResolvedCatalogJson}
          releaseShortId={liveDdkIndex?.releaseShortId}
          promptText={promptText}
          copiedPrompt={copiedPrompt}
          copiedCatalog={copiedCatalog}
          showManualCopy={showManualCopy}
          statusMessage={statusMessage}
          onCopyPrompt={handleCopyPrompt}
          onCopyCatalogLink={handleCopyCatalogLink}
          onToggleManualCopy={() => setShowManualCopy((prev) => !prev)}
        />
      </div>
    </Modal>
  );
}
