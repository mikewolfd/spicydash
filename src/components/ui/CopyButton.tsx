import { useEffect, useRef, useState } from 'react';
import { AlertCircle, Check, Copy } from 'lucide-react';
import { copyTextToClipboard } from '../../utils/clipboard';

export interface CopyButtonProps {
  text: string;
  label?: string;
  copiedLabel?: string;
  errorLabel?: string;
  ariaLabel?: string;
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
  className = '',
  onCopyResult,
}: CopyButtonProps) {
  const [status, setStatus] = useState<CopyStatus>('idle');
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    setStatus('idle');
  }, [text]);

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
    const ok = await copyTextToClipboard(text);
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
      ? 'border-[#e0b2aa] bg-[#fdf0ee] text-[#8c3b23]'
      : status === 'copied'
        ? 'border-[#b9d4be] bg-[#edf6ee] text-[#1f5233]'
        : 'border-input-border bg-[#fcfcf7] text-[#1a211d] hover:border-[#245c3a] hover:text-[#245c3a]';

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
      className={`inline-flex items-center gap-1.5 rounded-md border px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#245c3a] ${statusClasses} ${className}`.trim()}
    >
      {status === 'copied' ? (
        <Check className="h-3.5 w-3.5 shrink-0 text-[#245c3a]" aria-hidden="true" />
      ) : status === 'error' ? (
        <AlertCircle className="h-3.5 w-3.5 shrink-0 text-[#8c3b23]" aria-hidden="true" />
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
