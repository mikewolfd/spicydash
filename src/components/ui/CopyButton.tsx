import { useEffect, useRef, useState } from 'react';
import { AlertCircle, Check, Copy } from 'lucide-react';
import { copyTextToClipboard } from '../../utils/clipboard';

export interface CopyButtonProps {
  /** The text, or a function that writes it at the moment of copying. */
  text: string | (() => string);
  label?: string;
  copiedLabel?: string;
  errorLabel?: string;
  ariaLabel?: string;
  size?: 'default' | 'compact';
  className?: string;
  onCopyResult?: (ok: boolean) => void;
}

type CopyStatus = 'idle' | 'copied' | 'error';

export function CopyButton({
  text,
  label = 'Copy',
  copiedLabel = 'Copied',
  errorLabel = 'Copy failed',
  ariaLabel,
  size = 'default',
  className = '',
  onCopyResult,
}: CopyButtonProps) {
  const [status, setStatus] = useState<CopyStatus>('idle');
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const fixedText = typeof text === 'string' ? text : null;
  const statusTextRef = useRef(fixedText);
  useEffect(() => {
    // Only for new text: a reset on the first run could wipe the answer to a very early click.
    if (statusTextRef.current === fixedText) return;
    statusTextRef.current = fixedText;
    setStatus('idle');
  }, [fixedText]);

  useEffect(() => {
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, []);

  const scheduleReset = (delayMs: number) => {
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => {
      setStatus('idle');
      timerRef.current = null;
    }, delayMs);
  };

  const handleCopy = async () => {
    const ok = await copyTextToClipboard(typeof text === 'string' ? text : text());
    onCopyResult?.(ok);
    if (ok) {
      setStatus('copied');
      scheduleReset(1800);
    } else {
      setStatus('error');
      scheduleReset(3000);
    }
  };

  const statusClasses =
    status === 'error'
      ? 'border-err-line bg-err-bg text-err-ink'
      : status === 'copied'
        ? 'border-ok-line bg-ok-bg text-ok-ink'
        : 'border-line-strong bg-card text-ink hover:border-accent-line hover:bg-subtle';

  const sizeClasses =
    size === 'compact'
      ? 'min-h-11 sm:min-h-0 sm:h-8 px-2.5 text-xs sm:text-sm'
      : 'min-h-11 sm:min-h-0 sm:h-9 px-3 text-sm';

  return (
    <button
      type="button"
      onClick={handleCopy}
      aria-label={
        ariaLabel ??
        (status === 'error'
          ? errorLabel
          : status === 'copied'
            ? copiedLabel
            : label)
      }
      className={`inline-flex items-center gap-1.5 rounded-md border font-sans font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${sizeClasses} ${statusClasses} ${className}`.trim()}
    >
      {status === 'copied' ? (
        <Check className="h-3.5 w-3.5 shrink-0 text-ok-ink" aria-hidden="true" />
      ) : status === 'error' ? (
        <AlertCircle className="h-3.5 w-3.5 shrink-0 text-err-ink" aria-hidden="true" />
      ) : (
        <Copy className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      )}
      <span>
        {status === 'copied'
          ? copiedLabel
          : status === 'error'
            ? errorLabel
            : label}
      </span>
    </button>
  );
}
