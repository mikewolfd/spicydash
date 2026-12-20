import { isSourceSearch } from '../utils/officialUrlComposer';
import { ReactNode } from 'react';
import { ArrowDown, ExternalLink, Search } from 'lucide-react';
import { useCivicNavigation } from '../context/CivicNavigationContext';
import type { CivicDestination } from '../types/navigation';
import {
  buildDestinationHref,
  isPlainLeftClick,
  jumpToSectionById,
} from '../utils/destinationModel';

export interface ActionDestinationProps {
  destination: CivicDestination;
  text: string;
  children?: ReactNode;
  className?: string;
  fallbackClassName?: string;
  /** Emphasize monospace identifiers / codes */
  accent?: boolean;
  /** Optional custom handler for same-page section jumps (e.g. applying a role filter) */
  onJump?: (sectionId: string, filterRole?: string) => void;
  /** Optional compact phrasing for search buttons */
  searchLabelPrefix?: string;
}

/**
 * Single accessible component for rendering EVERY interactive destination across
 * charts, tables, search, suggestions, profiles, and activity rows.
 *
 * Enforces unmistakable semantic & visual distinction:
 * - Record / Dashboard / Topic links: underlined <a href="#/..."> agreeing with click & Cmd/Ctrl+click
 * - Outbound official sources: underlined <a target="_blank" rel="noopener noreferrer"> with publisher + ↗
 * - Same-page section jumps: <a href="#section"> with ↓ cue
 * - Intentional searches: <button type="button"> with magnifier + visible "Search for ..." (NEVER underlined)
 * - Plain labels (kind === 'none'): plain <span>
 */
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

  // Intentional search action: ALWAYS a non-underlined button with magnifier + visible Search label
  if (destination.kind === 'search') {
    const visibleLabel =
      destination.label ??
      (searchLabelPrefix
        ? `${searchLabelPrefix} ${text}`
        : text);
    return (
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          nav?.openSearch(destination.query);
        }}
        className={`inline-flex items-center gap-1.5 rounded-md border border-input-border bg-[#f8faf7] px-2.5 py-1 text-xs font-medium text-[#1a211d] no-underline transition-colors hover:border-[#245c3a] hover:bg-[#e9f1ea] hover:text-[#245c3a] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#245c3a] focus-visible:ring-offset-1 cursor-pointer ${className}`}
      >
        <Search className="h-3.5 w-3.5 shrink-0 text-[#245c3a]" aria-hidden="true" />
        <span>{children ?? visibleLabel}</span>
      </button>
    );
  }

  // Outbound official record or explicitly labelled generic source browser
  if (destination.kind === 'external') {
    if (!isSafeExternalHref(destination.url)) {
      return (
        <span className={fallbackClassName || className}>
          {children ?? text}
        </span>
      );
    }
    if (isSourceSearch(destination.url)) {
      const label = /^Search /i.test(destination.label) ? destination.label : 'Search for ' + text;
      return (
        <a href={destination.url} target="_blank" rel="noopener noreferrer" onClick={e => e.stopPropagation()}
          className="inline-flex items-center gap-1.5 rounded-md border border-input-border bg-paper px-2 py-1 text-xs font-medium text-forest no-underline hover:bg-sage-soft">
          <Search className="size-3.5 shrink-0" aria-hidden="true" />
          <span>{label}</span><ExternalLink className="size-3 shrink-0" aria-hidden="true" />
        </a>
      );
    }
    const isBrowse = Boolean(destination.isGenericBrowse);
    return (
      <a
        href={destination.url}
        target="_blank"
        rel="noopener noreferrer"
        aria-label={destination.label}
        title={destination.label}
        onClick={(e) => e.stopPropagation()}
        className={`inline-flex items-baseline gap-1 rounded-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#245c3a] focus-visible:ring-offset-1 ${
          isBrowse
            ? 'text-[#4f6055] underline decoration-[#8ea093] underline-offset-2 hover:text-[#245c3a] hover:decoration-[#245c3a]'
            : 'text-[#245c3a] underline decoration-[#245c3a]/55 underline-offset-2 hover:text-[#1b472c] hover:decoration-[#1b472c]'
        } ${className}`}
      >
        <span>{children ?? text}</span>
        <ExternalLink
          className="h-3 w-3 shrink-0 translate-y-[1px]"
          aria-hidden="true"
        />
      </a>
    );
  }

  // Same-page stat/section jump with clear downward cue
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
        className={`inline-flex items-center gap-1 text-[#245c3a] underline decoration-[#245c3a]/45 underline-offset-2 hover:text-[#1b472c] hover:decoration-[#1b472c] rounded-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#245c3a] focus-visible:ring-offset-1 ${className}`}
      >
        <span>{children ?? destination.label ?? text}</span>
        <ArrowDown className="h-3 w-3 shrink-0" aria-hidden="true" />
      </a>
    );
  }

  // Verified in-app record, dashboard, or topic link: unmistakably underlined <a href="#/...">
  const href = buildDestinationHref(destination);
  const baseLinkClass = 'text-forest underline decoration-forest/60 underline-offset-2 hover:text-forest-hover hover:decoration-forest';

  return (
    <a
      href={href}
      onClick={(e) => {
        if (!nav || !isPlainLeftClick(e)) return;
        e.preventDefault();
        e.stopPropagation();
        nav.navigateToDestination(destination);
      }}
      className={`inline-block max-w-full rounded-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#245c3a] focus-visible:ring-offset-1 ${baseLinkClass} ${className}`}
    >
      {children ?? text}
    </a>
  );
}

export function SourceLink({ link, text }: { link: { url: string; label: string }; text: string }) {
  return <ActionDestination destination={{ kind: 'external', ...link, publisher: safeHostname(link.url) }} text={text} />;
}
