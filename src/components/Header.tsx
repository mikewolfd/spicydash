import { useEffect, useId, useState } from 'react';
import { Menu, Search, X } from 'lucide-react';
import { CROSS_APP_LINKS } from '../config/siteLinks';
import { ENTITIES_PAGE_NAME, SITE_NAME } from '../data/siteName';
import { SISTER_SITES } from '../data/sisterSites';
import { DDK_CATALOG_WEB_URL } from '../utils/ddkBridge';
import { isPlainLeftClick } from '../utils/destinationModel';
import { ExportConnectButton } from './ai/ExportConnectButton';
import { ExternalLink } from './ui/ExternalLink';

export type HeaderSection =
  | 'home'
  | 'dashboards'
  | 'entities'
  | 'topics'
  | 'activity'
  | 'sources'
  | 'search'
  | 'other';

export type NavigableHeaderSection = 'dashboards' | 'entities' | 'topics' | 'activity' | 'search';

interface HeaderProps {
  activeSection?: HeaderSection;
  onGoHome: () => void;
  onGoToSection: (section: NavigableHeaderSection) => void;
}

const RULES_NAV_URL = SISTER_SITES.regulations.url;

const PRIMARY_NAV_ITEMS: Array<
  | { kind: 'section'; section: NavigableHeaderSection; label: string; href: string }
  | { kind: 'route'; id: 'sources'; label: string; href: string }
  | { kind: 'sister'; id: 'rules'; label: string; href: string }
> = [
  { kind: 'section', section: 'dashboards', label: 'Dashboards', href: '#/dashboards' },
  { kind: 'section', section: 'entities', label: ENTITIES_PAGE_NAME, href: '#/entities' },
  { kind: 'section', section: 'topics', label: 'Topics', href: '#/topics' },
  { kind: 'section', section: 'activity', label: 'Recent activity', href: '#/activity' },
  { kind: 'route', id: 'sources', label: 'Sources', href: '#/sources' },
  { kind: 'section', section: 'search', label: 'Search', href: '#/search' },
  { kind: 'sister', id: 'rules', label: 'Rules', href: RULES_NAV_URL },
];

export function Header({
  activeSection = 'home',
  onGoHome,
  onGoToSection,
}: HeaderProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const menuId = useId();

  useEffect(() => {
    if (!menuOpen) return;
    const close = () => setMenuOpen(false);
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close();
    };
    window.addEventListener('hashchange', close);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('hashchange', close);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [menuOpen]);

  const navLinkClass = (isActive: boolean) =>
    `inline-flex min-h-9 items-center whitespace-nowrap text-sm transition-colors rounded-sm px-1 lg:px-1.5 ${
      isActive
        ? 'font-semibold text-link underline underline-offset-4'
        : 'font-medium text-ink-secondary hover:text-link hover:underline underline-offset-4'
    }`;

  return (
    <header className="sticky top-0 z-30 border-b border-line bg-paper">
      <div className="mx-auto max-w-6xl px-4 sm:px-6">
        <div className="hidden md:flex h-14 items-center justify-between gap-2 lg:gap-4">
          <div className="flex shrink-0 items-center gap-3">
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
              aria-label="GovData Atlas sites"
              className="hidden xl:flex items-center gap-2 border-l border-line pl-3 text-xs"
            >
              {CROSS_APP_LINKS.filter((app) => app.id !== 'atlas' && app.id !== 'catalog').map((app) => (
                <a
                  key={app.id}
                  href={app.href}
                  className="text-ink-muted no-underline hover:text-link hover:underline underline-offset-2 whitespace-nowrap font-medium"
                >
                  {app.label}
                </a>
              ))}
            </nav>
          </div>

          <nav
            aria-label="Primary navigation"
            className="flex shrink-0 items-center gap-2 lg:gap-4"
          >
            {PRIMARY_NAV_ITEMS.map((item) => {
              const isActive =
                item.kind === 'section'
                  ? activeSection === item.section
                  : item.kind === 'route'
                    ? activeSection === item.id
                    : false;
              return (
                <a
                  key={item.href}
                  href={item.href}
                  onClick={(e) => {
                    if (item.kind !== 'section' || !isPlainLeftClick(e)) return;
                    e.preventDefault();
                    onGoToSection(item.section);
                  }}
                  aria-current={isActive ? 'page' : undefined}
                  className={navLinkClass(isActive)}
                >
                  {item.label}
                </a>
              );
            })}
          </nav>

          <div
            role="group"
            aria-label="Help and data"
            className="flex shrink-0 items-center gap-2 lg:gap-3"
          >
            <a
              href="#/about"
              className="hidden min-h-9 items-center whitespace-nowrap text-sm font-medium text-ink-secondary lg:inline-flex transition-colors hover:text-link hover:underline underline-offset-4 rounded-sm px-1"
            >
              About
            </a>
            <ExternalLink
              href={DDK_CATALOG_WEB_URL}
              variant="plain"
              className="inline-flex h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md border border-line-strong bg-card px-3 text-sm font-semibold text-ink transition-colors hover:border-accent-line hover:bg-subtle hover:text-link"
            >
              <span>Data catalog</span>
            </ExternalLink>
          </div>
        </div>

        {/* Mobile single 52px sticky bar: brand + Search + Menu */}
        <div className="flex md:hidden h-13 items-center justify-between gap-2">
          <a
            href="#/"
            onClick={(e) => {
              if (!isPlainLeftClick(e)) return;
              e.preventDefault();
              setMenuOpen(false);
              onGoHome();
            }}
            aria-label={`${SITE_NAME} home`}
            aria-current={activeSection === 'home' ? 'page' : undefined}
            className="inline-flex min-h-11 shrink-0 items-center gap-1 text-left text-base font-bold tracking-tight text-ink whitespace-nowrap rounded-sm"
          >
            <span>{SITE_NAME}</span>
            <span aria-hidden="true" className="text-link font-normal text-base leading-none">
              ✳
            </span>
          </a>

          <div className="flex items-center gap-1">
            <a
              href="#/search"
              onClick={(e) => {
                if (!isPlainLeftClick(e)) return;
                e.preventDefault();
                setMenuOpen(false);
                onGoToSection('search');
              }}
              aria-label="Search"
              aria-current={activeSection === 'search' ? 'page' : undefined}
              className="inline-flex h-11 w-11 items-center justify-center rounded-md text-ink hover:bg-subtle hover:text-link"
            >
              <Search className="h-5 w-5" aria-hidden="true" />
            </a>
            <button
              type="button"
              aria-expanded={menuOpen}
              aria-controls={menuOpen ? menuId : undefined}
              aria-label={menuOpen ? 'Close menu' : 'Open menu'}
              onClick={() => setMenuOpen((open) => !open)}
              className="inline-flex h-11 w-11 items-center justify-center rounded-md border border-line-strong bg-card text-ink hover:border-accent-line hover:bg-subtle cursor-pointer"
            >
              {menuOpen ? (
                <X className="h-5 w-5" aria-hidden="true" />
              ) : (
                <Menu className="h-5 w-5" aria-hidden="true" />
              )}
            </button>
          </div>
        </div>
      </div>

      {menuOpen && (
        <div
          id={menuId}
          className="md:hidden border-t border-line bg-paper px-4 py-3 space-y-3 shadow-sm"
        >
          <nav aria-label="Primary navigation" className="flex flex-col divide-y divide-line-subtle">
            {PRIMARY_NAV_ITEMS.map((item) => {
              const isActive =
                item.kind === 'section'
                  ? activeSection === item.section
                  : item.kind === 'route'
                    ? activeSection === item.id
                    : false;
              return (
                <a
                  key={item.href}
                  href={item.href}
                  onClick={(e) => {
                    setMenuOpen(false);
                    if (item.kind !== 'section' || !isPlainLeftClick(e)) return;
                    e.preventDefault();
                    onGoToSection(item.section);
                  }}
                  aria-current={isActive ? 'page' : undefined}
                  className={`flex min-h-11 items-center text-base ${
                    isActive ? 'font-semibold text-link' : 'font-medium text-ink'
                  }`}
                >
                  {item.label}
                </a>
              );
            })}
            <a
              href="#/about"
              onClick={() => setMenuOpen(false)}
              className="flex min-h-11 items-center text-base font-medium text-ink"
            >
              About
            </a>
          </nav>

          <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-line-subtle">
            <ExternalLink
              href={DDK_CATALOG_WEB_URL}
              variant="secondary"
              className="flex-1 justify-center"
            >
              <span>Data catalog</span>
            </ExternalLink>
            <ExportConnectButton
              label="Export & Connect"
              onOpen={() => setMenuOpen(false)}
              className="flex-1 inline-flex min-h-11 items-center justify-center gap-1.5 rounded-md border border-line-strong bg-card px-3 text-sm font-semibold text-ink hover:border-accent-line hover:bg-subtle whitespace-nowrap cursor-pointer"
            />
          </div>

          <div className="flex flex-wrap items-center gap-4 pt-1 text-xs text-ink-secondary">
            {CROSS_APP_LINKS.filter((app) => app.id !== 'atlas' && app.id !== 'catalog').map((app) => (
              <a
                key={app.id}
                href={app.href}
                className="inline-flex min-h-11 items-center font-medium text-ink-secondary no-underline hover:text-link hover:underline underline-offset-2"
              >
                {SITE_NAME} {app.label}
              </a>
            ))}
          </div>
        </div>
      )}
    </header>
  );
}
