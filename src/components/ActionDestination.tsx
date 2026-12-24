import { ReactNode } from 'react';
import { ArrowDown, Search } from 'lucide-react';
import { useCivicNavigation } from '../context/CivicNavigationContext';
import type { CivicDestination } from '../types/navigation';
import {
  buildAppRouteHash,
  buildDestinationHref,
  isPlainLeftClick,
  jumpToSectionById,
} from '../utils/destinationModel';
import { isSourceSearch } from '../utils/officialUrlComposer';
import { ExternalLink } from './ui/ExternalLink';
import { GlossaryText } from './ui/TermDef';
import { TitleText } from './ui/TitleText';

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

const INTERNAL_LINK_CLASS =
  'inline-flex min-h-11 sm:min-h-6 min-w-11 sm:min-w-6 items-center max-w-full rounded-sm text-link underline decoration-line underline-offset-2 hover:decoration-accent-line transition-colors';

function isSafeExternalHref(rawUrl: string): boolean {
  const trimmed = rawUrl.trim();
  if (!trimmed) return false;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    // Expected: malformed URL rejected by URL constructor
    return false;
  }
}

function safeHostname(rawUrl: string): string {
  try {
    return new URL(rawUrl, 'https://localhost').hostname;
  } catch {
    // Expected: malformed URL; fall back to generic publisher label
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

  // Official numbers are in the accent style and are never shortened.
  const linkText = accent ? text : <TitleText text={text} />;

  if (destination.kind === 'none') {
    return (
      <span className={fallbackClassName || className}>
        {children ?? <GlossaryText text={text} />}
      </span>
    );
  }

  if (destination.kind === 'search') {
    return (
      <a
        href={buildAppRouteHash({ kind: 'results', query: destination.query })}
        onClick={(e) => {
          e.stopPropagation();
          if (!nav || !isPlainLeftClick(e)) return;
          e.preventDefault();
          nav.openSearch(destination.query);
        }}
        className={`inline-flex min-h-11 sm:min-h-0 sm:h-9 items-center gap-1.5 rounded-md border border-line-strong bg-card px-2.5 py-1 font-sans text-sm font-medium text-ink no-underline transition-colors hover:border-accent-line hover:bg-subtle cursor-pointer ${className}`.trim()}
      >
        <Search className="h-3.5 w-3.5 shrink-0 text-link" aria-hidden="true" />
        <span>
          {children ?? destination.label ?? (
            <>
              {searchLabelPrefix && `${searchLabelPrefix} `}
              <TitleText text={text} />
            </>
          )}
        </span>
      </a>
    );
  }

  if (destination.kind === 'external') {
    const inAppHref = destination.url.trim();
    if (inAppHref.startsWith('#/')) {
      // The server marks some addresses inside this site as external; they stay in this tab
      return (
        <a
          href={inAppHref}
          onClick={(e) => e.stopPropagation()}
          className={`${INTERNAL_LINK_CLASS} ${accent ? 'font-mono civic-id-wrap' : ''} ${className}`.trim()}
        >
          <span>{children ?? linkText}</span>
        </a>
      );
    }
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
      <ExternalLink
        href={destination.url}
        ariaLabel={accessibleLabel}
        title={accessibleLabel}
        mono={accent}
        compact
        onClick={(e) => e.stopPropagation()}
        className={`${
          isBrowse
            ? 'text-ink-secondary decoration-line hover:text-link hover:decoration-accent-line'
            : ''
        } ${className}`.trim()}
      >
        {children ?? text}
      </ExternalLink>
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
        className={`inline-flex min-h-11 sm:min-h-6 min-w-11 sm:min-w-6 items-center gap-1 rounded-sm text-link underline decoration-line underline-offset-2 hover:decoration-accent-line ${className}`.trim()}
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
        if (destination.kind === 'archetype' && !destination.label && text.trim()) {
          nav.navigateToDestination({ ...destination, label: text.trim() });
        } else {
          nav.navigateToDestination(destination);
        }
      }}
      className={`${INTERNAL_LINK_CLASS} ${
        accent ? 'font-mono civic-id-wrap' : ''
      } ${className}`.trim()}
    >
      <span>{children ?? linkText}</span>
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
