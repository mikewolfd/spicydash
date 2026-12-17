import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { Check, Copy, ExternalLink, RotateCcw, X } from 'lucide-react';
import { LiveDdkIndex } from '../types/civic';
import {
  buildAiCodingPrompt,
  DEFAULT_AI_QUESTION,
  FEDERATION_POINTER_URL,
  SPICYGOV_POINTER_URL,
} from '../utils/aiPromptBuilder';

interface BuildWithAiDialogProps {
  open: boolean;
  onClose: () => void;
  liveDdkIndex: LiveDdkIndex | null;
  triggerRef?: React.RefObject<HTMLButtonElement | null>;
}

async function copyTextWithStatus(text: string): Promise<boolean> {
  if (typeof navigator === 'undefined' || !navigator.clipboard?.writeText) {
    return false;
  }
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

export function BuildWithAiDialog({
  open,
  onClose,
  liveDdkIndex,
  triggerRef,
}: BuildWithAiDialogProps) {
  const [question, setQuestion] = useState(DEFAULT_AI_QUESTION);
  const [copiedPrompt, setCopiedPrompt] = useState(false);
  const [copiedCatalog, setCopiedCatalog] = useState(false);
  const [showManualCopy, setShowManualCopy] = useState(false);
  const [statusMessage, setStatusMessage] = useState('');

  const dialogRef = useRef<HTMLDivElement | null>(null);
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

  // Focus input on open and restore focus to trigger on close
  useEffect(() => {
    if (!open) return;
    setCopiedPrompt(false);
    setCopiedCatalog(false);
    setStatusMessage('');

    const raf = requestAnimationFrame(() => {
      questionInputRef.current?.focus();
    });

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
        return;
      }
      if (event.key === 'Tab' && dialogRef.current) {
        const focusable = Array.from(
          dialogRef.current.querySelectorAll<HTMLElement>(
            'a[href], button:not([disabled]), textarea:not([disabled]), input:not([disabled]), [tabindex]:not([tabindex="-1"])'
          )
        ).filter((el) => el.offsetParent !== null);
        if (focusable.length === 0) return;
        const first = focusable[0];
        const last = focusable[focusable.length - 1];
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first.focus();
        }
      }
    };

    document.addEventListener('keydown', handleKeyDown);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    return () => {
      cancelAnimationFrame(raf);
      document.removeEventListener('keydown', handleKeyDown);
      document.body.style.overflow = prevOverflow;
      triggerRef?.current?.focus();
    };
  }, [open, onClose, triggerRef]);

  if (!open) return null;

  async function handleCopyPrompt() {
    const ok = await copyTextWithStatus(promptText);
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
    const ok = await copyTextWithStatus(catalogUrl);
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

  const isEdited = question.trim() !== DEFAULT_AI_QUESTION;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#1a211d]/45 p-4 backdrop-blur-[1px]"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={headingId}
        aria-describedby={descId}
        className="w-full max-w-xl max-h-[90vh] overflow-y-auto rounded-xl border border-[#dfe5dc] bg-[#fcfcf7] shadow-xl"
      >
        <div className="flex items-start justify-between gap-4 border-b border-[#dfe5dc] px-5 py-4 sm:px-6">
          <div>
            <h2
              id={headingId}
              className="font-editorial font-normal text-2xl text-[#1a211d]"
            >
              Build with your AI
            </h2>
            <p id={descId} className="mt-1 text-xs sm:text-sm text-[#4f6055]">
              Paste the prompt into your coding agent.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close dialog"
            className="rounded-md p-1.5 text-[#4f6055] transition-colors hover:bg-[#edf1eb] hover:text-[#1a211d] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#245c3a] cursor-pointer"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="space-y-4 px-5 py-4 sm:px-6 sm:py-5">
          <div>
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor={questionId}
                className="text-xs font-semibold text-[#1a211d]"
              >
                Question to explore
              </label>
              {isEdited && (
                <button
                  type="button"
                  onClick={() => setQuestion(DEFAULT_AI_QUESTION)}
                  className="inline-flex items-center gap-1 text-xs font-medium text-[#245c3a] hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-[#245c3a] rounded-xs cursor-pointer"
                >
                  <RotateCcw className="h-3 w-3" aria-hidden="true" />
                  <span>Reset example</span>
                </button>
              )}
            </div>
            <textarea
              ref={questionInputRef}
              id={questionId}
              rows={2}
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              className="mt-1.5 w-full rounded-lg border border-[#bbcaba] bg-white px-3 py-2 text-sm text-[#1a211d] placeholder:text-[#6c7d72] focus:border-[#245c3a] focus:outline-none focus:ring-2 focus:ring-[#245c3a]/25"
            />
          </div>

          <div className="rounded-lg border border-[#dfe5dc] bg-white px-3.5 py-2.5 text-xs text-[#4f6055] space-y-1">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-semibold text-[#1a211d]">
                {hasResolvedCatalogJson
                  ? `Resolved catalog JSON${liveDdkIndex?.releaseShortId ? ` (${liveDdkIndex.releaseShortId})` : ''}`
                  : 'SpicyGov release pointer'}
              </span>
              <a
                href={catalogUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 font-medium text-[#245c3a] hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-[#245c3a] rounded-xs"
              >
                <span>Catalog JSON</span>
                <ExternalLink className="h-3 w-3" aria-hidden="true" />
              </a>
            </div>
            <p className="font-mono text-[11px] text-[#4f6055] break-all">
              {catalogUrl}
            </p>
            <p className="text-[11px] text-[#5c6e63]">
              Also includes the public federation pointer (
              <span className="font-mono break-all">{FEDERATION_POINTER_URL}</span>
              ) for related catalogs.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={handleCopyPrompt}
              className="inline-flex items-center gap-1.5 rounded-md bg-[#245c3a] px-4 py-2 text-xs sm:text-sm font-semibold text-white transition-colors hover:bg-[#1b472c] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#245c3a] focus-visible:ring-offset-2 cursor-pointer"
            >
              {copiedPrompt ? (
                <>
                  <Check className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Prompt copied</span>
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Copy prompt</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={handleCopyCatalogLink}
              className="inline-flex items-center gap-1.5 rounded-md border border-[#bbcaba] bg-white px-3.5 py-2 text-xs sm:text-sm font-semibold text-[#1a211d] transition-colors hover:border-[#245c3a] hover:text-[#245c3a] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#245c3a] cursor-pointer"
            >
              {copiedCatalog ? (
                <>
                  <Check className="h-3.5 w-3.5 text-[#245c3a]" aria-hidden="true" />
                  <span>Link copied</span>
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Copy catalog link</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={() => setShowManualCopy((prev) => !prev)}
              className="ml-auto text-xs font-medium text-[#4f6055] hover:text-[#245c3a] hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-[#245c3a] rounded-xs px-1 py-1 cursor-pointer"
            >
              {showManualCopy ? 'Hide prompt text' : 'Preview prompt'}
            </button>
          </div>

          <div
            role="status"
            aria-live="polite"
            className="min-h-[18px] text-xs font-medium text-[#245c3a]"
          >
            {statusMessage}
          </div>

          {showManualCopy && (
            <div>
              <label
                htmlFor="manual-ai-prompt-text"
                className="block text-[11px] font-semibold text-[#4f6055]"
              >
                Ready-to-paste prompt
              </label>
              <textarea
                ref={manualPromptRef}
                id="manual-ai-prompt-text"
                readOnly
                rows={8}
                value={promptText}
                onFocus={(e) => e.currentTarget.select()}
                className="mt-1 w-full rounded-lg border border-[#dfe5dc] bg-white p-3 font-mono text-[11px] leading-relaxed text-[#1a211d] focus:border-[#245c3a] focus:outline-none focus:ring-2 focus:ring-[#245c3a]/25"
              />
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
