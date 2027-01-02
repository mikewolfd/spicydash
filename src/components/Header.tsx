import { ENTITIES_PAGE_NAME, SITE_NAME } from '../data/siteName';
import { SISTER_SITES } from '../data/sisterSites';
import { DDK_CATALOG_WEB_URL } from '../utils/ddkBridge';
import { isPlainLeftClick } from '../utils/destinationModel';
import { AskAiButton } from './ai/AskAiButton';
import { ExternalLink } from './ui/ExternalLink';

export type HeaderSection =
  | 'home'
  | 'dashboards'
  | 'entities'
  | 'topics'
  | 'activity'
  | 'search'
  | 'other';

export type NavigableHeaderSection = 'dashboards' | 'entities' | 'topics' | 'activity' | 'search';

interface HeaderProps {
  activeSection?: HeaderSection;
  onGoHome: () => void;
  onGoToSection: (section: NavigableHeaderSection) => void;
}

const PRIMARY_NAV_ITEMS: {
  section: NavigableHeaderSection;
  label: string;
  mobileLabel?: string;
  href: string;
}[] = [
  { section: 'dashboards', label: 'Dashboards', href: '#/dashboards' },
  { section: 'entities', label: ENTITIES_PAGE_NAME, href: '#/entities' },
  { section: 'topics', label: 'Topics', href: '#/topics' },
  { section: 'activity', label: 'Recent activity', mobileLabel: 'Activity', href: '#/activity' },
  { section: 'search', label: 'Search', href: '#/search' },
];

const RULES_NAV_URL = SISTER_SITES.regulations.url;

export function Header({
  activeSection = 'home',
  onGoHome,
  onGoToSection,
}: HeaderProps) {
  const navLinkClass = (isActive: boolean) =>
    `inline-flex min-h-11 sm:min-h-9 items-center whitespace-nowrap text-xs sm:text-sm transition-colors rounded-sm px-0.5 min-[400px]:px-1 sm:px-1.5 md:px-1 lg:px-1.5 ${
      isActive
        ? 'font-semibold text-link underline underline-offset-4'
        : 'font-medium text-ink-secondary hover:text-link hover:underline underline-offset-4'
    }`;

  return (
    <header className="sm:sticky top-0 z-30 border-b border-line bg-paper">
      <div className="mx-auto max-w-6xl px-4 sm:px-6">
        <div className="hidden md:flex h-14 items-center justify-between md:gap-2 lg:gap-6">
          <a
            href="#/"
            onClick={(e) => {
              if (!isPlainLeftClick(e)) return;
              e.preventDefault();
              onGoHome();
            }}
            aria-label={`${SITE_NAME} home`}
            aria-current={activeSection === 'home' ? 'page' : undefined}
            className="inline-flex min-h-9 shrink-0 items-center gap-1 text-left text-lg font-bold tracking-tight text-ink whitespace-nowrap rounded-sm"
          >
            <span>{SITE_NAME}</span>
            <span
              aria-hidden="true"
              className="text-link font-normal text-base leading-none"
            >
              ✳
            </span>
          </a>

          <nav
            aria-label="Primary navigation"
            className="flex shrink-0 items-center md:gap-1.5 lg:gap-5"
          >
            {PRIMARY_NAV_ITEMS.map((item) => (
              <a
                key={item.section}
                href={item.href}
                onClick={(e) => {
                  if (!isPlainLeftClick(e)) return;
                  e.preventDefault();
                  onGoToSection(item.section);
                }}
                aria-current={activeSection === item.section ? 'page' : undefined}
                className={navLinkClass(activeSection === item.section)}
              >
                {item.label}
              </a>
            ))}
            <a
              href={RULES_NAV_URL}
              className={navLinkClass(false)}
            >
              Rules
            </a>
          </nav>

          <div
            role="group"
            aria-label="Help and data"
            className="flex shrink-0 items-center gap-3 lg:gap-4"
          >
            <a
              href="#/about"
              className="hidden min-h-9 items-center whitespace-nowrap text-sm font-medium text-ink-secondary lg:inline-flex transition-colors hover:text-link hover:underline underline-offset-4 rounded-sm px-1.5"
            >
              About
            </a>
            <AskAiButton
              label="Ask your AI"
              className="hidden min-h-9 items-center gap-1 whitespace-nowrap text-sm font-medium text-ink-secondary lg:inline-flex transition-colors hover:text-link hover:underline underline-offset-4 rounded-sm px-1.5 cursor-pointer"
            />
            <ExternalLink
              href={DDK_CATALOG_WEB_URL}
              variant="plain"
              className="inline-flex h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md border border-line-strong bg-card px-3.5 text-sm font-semibold text-ink transition-colors hover:border-accent-line hover:bg-subtle hover:text-link"
            >
              <span>Data catalog</span>
            </ExternalLink>
          </div>
        </div>

        <div className="md:hidden py-1">
          <div className="flex items-center justify-between gap-2">
            <a
              href="#/"
              onClick={(e) => {
                if (!isPlainLeftClick(e)) return;
                e.preventDefault();
                onGoHome();
              }}
              aria-label={`${SITE_NAME} home`}
              aria-current={activeSection === 'home' ? 'page' : undefined}
              className="inline-flex min-h-11 shrink-0 items-center gap-1 text-left text-lg font-bold tracking-tight text-ink whitespace-nowrap rounded-sm"
            >
              <span>{SITE_NAME}</span>
              <span
                aria-hidden="true"
                className="text-link font-normal text-base leading-none"
              >
                ✳
              </span>
            </a>
            <a
              href="#/about"
              className="inline-flex min-h-11 shrink-0 items-center whitespace-nowrap rounded-md border border-line-strong bg-card px-3 text-sm font-semibold text-ink transition-colors hover:border-accent-line hover:bg-subtle hover:text-link"
            >
              About
            </a>
          </div>
          <nav
            aria-label="Primary navigation"
            className="flex flex-wrap items-center justify-between gap-x-1 border-t border-line-subtle"
          >
            {PRIMARY_NAV_ITEMS.map((item) => (
              <a
                key={item.section}
                href={item.href}
                onClick={(e) => {
                  if (!isPlainLeftClick(e)) return;
                  e.preventDefault();
                  onGoToSection(item.section);
                }}
                aria-current={activeSection === item.section ? 'page' : undefined}
                aria-label={item.mobileLabel ? item.label : undefined}
                className={navLinkClass(activeSection === item.section)}
              >
                {item.mobileLabel ?? item.label}
              </a>
            ))}
            <a
              href={RULES_NAV_URL}
              className={navLinkClass(false)}
            >
              Rules
            </a>
          </nav>
        </div>
      </div>
    </header>
  );
}
