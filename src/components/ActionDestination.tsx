import { ReactNode } from 'react';
import { ArrowDown, ExternalLink, Search } from 'lucide-react';
import { useCivicNavigation } from '../context/CivicNavigationContext';
import type { CivicDestination } from '../types/navigation';
import {
  buildDestinationHref,
  isPlainLeftClick,
  jumpToSectionById,
} from '../utils/destinationModel';
import { isSourceSearch } from '../utils/officialUrlComposer';

export interface ActionDestinationProps {
  destination: CivicDestination;
  text: string;
  children?: ReactNode;
  className?: string;
  fallbackClassName?: string;
  accent?: boolean;
  onJump?: (sectionId: string, filterRole?: string) => void;
  searchLabelPrefix?: string;
}

function isSafeExternalHref(rawUrl: string): boolean {
  const trimmed = rawUrl.trim();
  if (!trimmed) return false;
  if (trimmed.startsWith('#/')) return true;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    // Malformed URL rejected by URL constructor
    return false;
  }
}

function safeHostname(rawUrl: string): string {
  try {
    return new URL(rawUrl, 'https://localhost').hostname;
  } catch {
    // Malformed URL; fall back to generic publisher label
    return 'official source';
  }
}

export function ActionDestination({
  destination,
  text,
  children,
  className = '',
  fallbackClassName = '',
  accent = false,
  onJump,
  searchLabelPrefix = 'Search for',
}: ActionDestinationProps) {
  const nav = useCivicNavigation();

  if (destination.kind === 'none') {
    return (
      <span className={fallbackClassName || className}>
        {children ?? text}
      </span>
    );
  }

  if (destination.kind === 'search') {
    const visibleLabel =
      destination.label ??
      (searchLabelPrefix ? `${searchLabelPrefix} ${text}` : text);
    return (
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          nav?.openSearch(destination.query);
        }}
        className={`inline-flex min-h-11 sm:min-h-0 sm:h-9 items-center gap-1.5 rounded-md border border-line-strong bg-card px-2.5 py-1 font-sans text-sm font-medium text-ink no-underline transition-colors hover:border-accent-line hover:bg-subtle cursor-pointer ${className}`.trim()}
      >
        <Search className="h-3.5 w-3.5 shrink-0 text-link" aria-hidden="true" />
        <span>{children ?? visibleLabel}</span>
      </button>
    );
  }

  if (destination.kind === 'external') {
    if (!isSafeExternalHref(destination.url)) {
      return (
        <span className={fallbackClassName || className}>
          {children ?? text}
        </span>
      );
    }
    const isSearchExternal = isSourceSearch(destination.url);
    const accessibleLabel = isSearchExternal
      ? /^Search /i.test(destination.label)
        ? destination.label
        : `Search ${destination.publisher ?? 'official source'} for ${text}`
      : destination.label;
    const isBrowse = Boolean(destination.isGenericBrowse);
    return (
      <a
        href={destination.url}
        target="_blank"
        rel="noopener noreferrer"
        aria-label={accessibleLabel}
        title={accessibleLabel}
        onClick={(e) => e.stopPropagation()}
        className={`inline-flex min-h-11 sm:min-h-6 min-w-6 items-center gap-1 rounded-sm transition-colors underline underline-offset-2 ${
          accent ? 'font-mono civic-id-wrap' : ''
        } ${
          isBrowse
            ? 'text-ink-secondary decoration-line hover:text-link hover:decoration-accent-line'
            : 'text-link decoration-line hover:decoration-accent-line'
        } ${className}`.trim()}
      >
        <span>{children ?? text}</span>
        <ExternalLink className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      </a>
    );
  }

  if (destination.kind === 'jump') {
    const href = buildDestinationHref(destination);
    return (
      <a
        href={href}
        onClick={(e) => {
          if (!isPlainLeftClick(e)) return;
          e.preventDefault();
          if (onJump) {
            onJump(destination.sectionId, destination.filterRole);
          } else if (nav) {
            nav.jumpToSection(destination.sectionId, destination.filterRole);
          } else {
            jumpToSectionById(destination.sectionId);
          }
        }}
        className={`inline-flex min-h-11 sm:min-h-6 min-w-6 items-center gap-1 rounded-sm text-link underline decoration-line underline-offset-2 hover:decoration-accent-line ${className}`.trim()}
      >
        <span>{children ?? destination.label ?? text}</span>
        <ArrowDown className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      </a>
    );
  }

  const href = buildDestinationHref(destination);
  return (
    <a
      href={href}
      onClick={(e) => {
        if (!nav || !isPlainLeftClick(e)) return;
        e.preventDefault();
        e.stopPropagation();
        nav.navigateToDestination(destination);
      }}
      className={`inline-flex min-h-11 sm:min-h-6 min-w-6 items-center max-w-full rounded-sm text-link underline decoration-line underline-offset-2 hover:decoration-accent-line transition-colors ${
        accent ? 'font-mono civic-id-wrap' : ''
      } ${className}`.trim()}
    >
      <span>{children ?? text}</span>
    </a>
  );
}

export function SourceLink({
  link,
  text,
  accent = false,
  className = '',
}: {
  link: { url: string; label: string };
  text: string;
  accent?: boolean;
  className?: string;
}) {
  return (
    <ActionDestination
      destination={{ kind: 'external', ...link, publisher: safeHostname(link.url) }}
      text={text}
      accent={accent}
      className={className}
    />
  );
}
