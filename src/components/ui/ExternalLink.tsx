import { Children, isValidElement } from 'react';
import type { MouseEventHandler, ReactNode } from 'react';
import { ExternalLink as ExternalLinkIcon } from 'lucide-react';
import { sanitizeExternalUrl } from '../../utils/civicPrimitives';
import { trackOutboundClick } from '../../utils/telemetry';
import { TitleText } from './TitleText';

export interface ExternalLinkProps {
  href: string;
  label?: string;
  children?: ReactNode;
  title?: string;
  ariaLabel?: string;
  mono?: boolean;
  className?: string;
  compact?: boolean;
  variant?: 'link' | 'secondary' | 'plain';
  hideIcon?: boolean;
  onClick?: MouseEventHandler<HTMLAnchorElement>;
}

/** Text a reader sees in a node, including text nested inside elements. */
function readVisibleText(node: ReactNode): string {
  return Children.toArray(node)
    .map((child) => {
      if (typeof child === 'string' || typeof child === 'number') return String(child);
      return isValidElement<{ children?: ReactNode }>(child)
        ? readVisibleText(child.props.children)
        : '';
    })
    .join('');
}

/**
 * Accessible name for the link. A given label is used only when it contains the
 * visible words, so voice-control users can still say what they see (WCAG 2.5.3).
 */
function resolveAccessibleName(content: ReactNode, ariaLabel?: string): string | undefined {
  if (!ariaLabel) return undefined;
  const toWords = (value: string) =>
    value.toLowerCase().replace(/[()[\]{}]/g, ' ').replace(/\s+/g, ' ').trim();
  const visibleText = readVisibleText(content).trim().toLowerCase();
  const visibleOnlyInBrackets =
    visibleText.length > 0 && ariaLabel.toLowerCase().includes(`(${visibleText})`);
  const containsVisibleText =
    toWords(ariaLabel).includes(toWords(visibleText)) && !visibleOnlyInBrackets;
  if (!containsVisibleText) return undefined;
  return /opens in new tab/i.test(ariaLabel) ? ariaLabel : `${ariaLabel} (opens in new tab)`;
}

/**
 * Single shared external link component enforcing CL-UX-1 UX-33 / E4:
 * target="_blank", rel="noopener noreferrer", decorative icon, and
 * visually hidden "(opens in new tab)" text. Never styled as a primary button.
 */
export function ExternalLink({
  href,
  label,
  children,
  title,
  ariaLabel,
  mono = false,
  compact = false,
  variant = 'link',
  hideIcon = false,
  onClick,
  className = '',
}: ExternalLinkProps) {
  const safeHref = sanitizeExternalUrl(href);
  if (!safeHref) return null;

  const content = children ?? label ?? safeHref;
  const accessibleText = resolveAccessibleName(content, ariaLabel);
  const shown = typeof content === 'string' && !mono ? <TitleText text={content} /> : content;
  const handleClick: MouseEventHandler<HTMLAnchorElement> = (event) => {
    trackOutboundClick(safeHref);
    onClick?.(event);
  };

  if (variant === 'plain') {
    return (
      <a
        href={safeHref}
        target="_blank"
        rel="noopener noreferrer"
        title={title}
        aria-label={accessibleText}
        onClick={handleClick}
        className={className}
      >
        {shown}
        {!hideIcon && (
          <ExternalLinkIcon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        )}
        <span className="sr-only"> (opens in new tab)</span>
      </a>
    );
  }

  const variantClasses =
    variant === 'secondary'
      ? 'min-h-11 sm:min-h-0 sm:h-9 max-w-full justify-center rounded-md border border-line-strong bg-card px-3.5 py-2 sm:py-0 text-sm font-semibold text-ink hover:border-accent-line hover:bg-subtle transition-colors sm:whitespace-nowrap'
      : `text-link underline underline-offset-2 decoration-line hover:decoration-accent-line whitespace-normal max-w-full min-w-11 sm:min-w-6 ${
          compact ? 'min-h-11 sm:min-h-6 py-1 sm:py-0 text-sm' : 'min-h-11 sm:min-h-7 text-sm'
        }`;

  return (
    <a
      href={safeHref}
      target="_blank"
      rel="noopener noreferrer"
      title={title}
      aria-label={accessibleText}
      onClick={handleClick}
      className={`inline-flex items-center gap-1.5 ${variantClasses} ${
        mono ? 'font-mono civic-id-wrap' : 'font-sans'
      } font-medium ${className}`.trim()}
    >
      <span className="min-w-0 break-words">{shown}</span>
      {!hideIcon && (
        <ExternalLinkIcon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      )}
      <span className="sr-only"> (opens in new tab)</span>
    </a>
  );
}
