import { ExternalLink as ExternalLinkIcon } from 'lucide-react';
import { DDK_CATALOG_WEB_URL } from '../utils/ddkBridge';
import { isPlainLeftClick } from '../utils/destinationModel';

export type HeaderSection = 'home' | 'dashboards' | 'activity' | 'other';

interface HeaderProps {
  activeSection?: HeaderSection;
  onGoHome: () => void;
  onGoToSection: (section: 'dashboards' | 'activity') => void;
}

export function Header({
  activeSection = 'home',
  onGoHome,
  onGoToSection,
}: HeaderProps) {
  const navLinkClass = (isActive: boolean) =>
    `inline-flex min-h-11 sm:min-h-9 items-center whitespace-nowrap text-sm transition-colors rounded-sm px-1.5 ${
      isActive
        ? 'font-semibold text-link underline underline-offset-4'
        : 'font-medium text-ink-secondary hover:text-link hover:underline underline-offset-4'
    }`;

  return (
    <header className="sticky top-0 z-30 border-b border-line bg-paper">
      <div className="mx-auto max-w-6xl px-4 sm:px-6">
        <div className="hidden sm:flex h-14 items-center justify-between gap-4 md:gap-6">
          <a
            href="#/"
            onClick={(e) => {
              if (!isPlainLeftClick(e)) return;
              e.preventDefault();
              onGoHome();
            }}
            aria-label="CivicLedger home"
            className="inline-flex min-h-9 shrink-0 items-center gap-1 text-left text-lg font-bold tracking-tight text-ink whitespace-nowrap rounded-sm"
          >
            <span>CivicLedger</span>
            <span
              aria-hidden="true"
              className="text-link font-normal text-base leading-none"
            >
              ✳
            </span>
          </a>

          <nav
            aria-label="Primary navigation"
            className="flex shrink-0 items-center gap-3 md:gap-5"
          >
            <a
              href="#explore-dashboards"
              onClick={(e) => {
                if (!isPlainLeftClick(e)) return;
                e.preventDefault();
                onGoToSection('dashboards');
              }}
              aria-current={activeSection === 'dashboards' ? 'page' : undefined}
              className={navLinkClass(activeSection === 'dashboards')}
            >
              Dashboards
            </a>
            <a
              href="#recent-activity"
              onClick={(e) => {
                if (!isPlainLeftClick(e)) return;
                e.preventDefault();
                onGoToSection('activity');
              }}
              aria-current={activeSection === 'activity' ? 'page' : undefined}
              className={navLinkClass(activeSection === 'activity')}
            >
              <span className="md:hidden">Activity</span>
              <span className="hidden md:inline">Recent activity</span>
            </a>
          </nav>

          <div
            aria-label="External data utilities"
            className="flex shrink-0 items-center gap-3 md:gap-4"
          >
            <a
              href="https://spicygov.ai/mcp/"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-9 items-center gap-1 whitespace-nowrap text-sm font-medium text-ink-secondary transition-colors hover:text-link hover:underline underline-offset-4 rounded-sm px-1.5"
            >
              <span>Connect to AI</span>
              <ExternalLinkIcon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            </a>
            <a
              href={DDK_CATALOG_WEB_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md border border-line-strong bg-card px-3.5 text-sm font-semibold text-ink transition-colors hover:border-accent-line hover:bg-subtle hover:text-link"
            >
              <span>Data catalog</span>
              <ExternalLinkIcon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            </a>
          </div>
        </div>

        <div className="sm:hidden py-1">
          <div className="flex items-center justify-between gap-2">
            <a
              href="#/"
              onClick={(e) => {
                if (!isPlainLeftClick(e)) return;
                e.preventDefault();
                onGoHome();
              }}
              aria-label="CivicLedger home"
              className="inline-flex min-h-11 shrink-0 items-center gap-1 text-left text-lg font-bold tracking-tight text-ink whitespace-nowrap rounded-sm"
            >
              <span>CivicLedger</span>
              <span
                aria-hidden="true"
                className="text-link font-normal text-base leading-none"
              >
                ✳
              </span>
            </a>
            <a
              href={DDK_CATALOG_WEB_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-11 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md border border-line-strong bg-card px-3 text-sm font-semibold text-ink transition-colors hover:border-accent-line hover:bg-subtle hover:text-link"
            >
              <span>Catalog</span>
              <ExternalLinkIcon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            </a>
          </div>
          <nav
            aria-label="Primary navigation"
            className="flex flex-wrap items-center justify-between gap-x-3 border-t border-line-subtle"
          >
            <a
              href="#explore-dashboards"
              onClick={(e) => {
                if (!isPlainLeftClick(e)) return;
                e.preventDefault();
                onGoToSection('dashboards');
              }}
              aria-current={activeSection === 'dashboards' ? 'page' : undefined}
              className={navLinkClass(activeSection === 'dashboards')}
            >
              Dashboards
            </a>
            <a
              href="#recent-activity"
              onClick={(e) => {
                if (!isPlainLeftClick(e)) return;
                e.preventDefault();
                onGoToSection('activity');
              }}
              aria-current={activeSection === 'activity' ? 'page' : undefined}
              className={navLinkClass(activeSection === 'activity')}
            >
              Activity
            </a>
            <a
              href="https://spicygov.ai/mcp/"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-11 items-center gap-1 whitespace-nowrap text-sm font-medium text-ink-secondary transition-colors hover:text-link hover:underline underline-offset-4 rounded-sm px-1.5"
            >
              <span>Connect to AI</span>
              <ExternalLinkIcon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            </a>
          </nav>
        </div>
      </div>
    </header>
  );
}
