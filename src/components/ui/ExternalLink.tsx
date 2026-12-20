import type { ReactNode } from 'react';
import { ExternalLink as ExternalLinkIcon } from 'lucide-react';
import { sanitizeExternalUrl } from '../../utils/civicPrimitives';

export interface ExternalLinkProps {
  href: string;
  label?: string;
  children?: ReactNode;
  title?: string;
  ariaLabel?: string;
  mono?: boolean;
  className?: string;
  compact?: boolean;
}

export function ExternalLink({
  href,
  label,
  children,
  title,
  ariaLabel,
  mono = false,
  compact = false,
  className = '',
}: ExternalLinkProps) {
  const safeHref = sanitizeExternalUrl(href);
  if (!safeHref) return null;

  const content = children ?? label ?? safeHref;
  const accessibleText =
    ariaLabel ??
    (typeof content === 'string' ? `${content} (opens in new tab)` : undefined);

  return (
    <a
      href={safeHref}
      target="_blank"
      rel="noopener noreferrer"
      title={title}
      aria-label={accessibleText}
      className={`inline-flex items-center gap-1 text-link underline underline-offset-2 decoration-line hover:decoration-accent-line whitespace-nowrap ${
        compact
          ? 'min-h-11 sm:min-h-6 py-1 sm:py-0 text-sm'
          : 'min-h-11 sm:min-h-7 text-sm'
      } ${mono ? 'font-mono civic-id-wrap' : 'font-sans'} font-medium ${className}`.trim()}
    >
      <span>{content}</span>
      <ExternalLinkIcon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
    </a>
  );
}
