import { ExternalLink } from 'lucide-react';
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
    `inline-flex items-center whitespace-nowrap text-xs sm:text-sm transition-colors rounded-sm px-1 py-1 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#245c3a] focus-visible:ring-offset-2 ${
      isActive
        ? 'font-semibold text-[#245c3a] underline decoration-[#245c3a]/60 underline-offset-4'
        : 'font-medium text-[#3a4a40] hover:text-[#245c3a] hover:underline underline-offset-4'
    }`;

  return (
    <header className="sticky top-0 z-30 border-b border-[#dfe5dc] bg-[#fcfcf7]/95 backdrop-blur-sm">
      <div className="mx-auto flex h-14 max-w-[1160px] items-center justify-between gap-4 sm:gap-8 px-4 sm:px-6">
        {/* Zone 1: Brand wordmark (Home) */}
        <a
          href="#/"
          onClick={(e) => {
            if (!isPlainLeftClick(e)) return;
            e.preventDefault();
            onGoHome();
          }}
          aria-label="CivicLedger home"
          className="inline-flex shrink-0 items-center gap-1 text-left text-[18px] sm:text-[19px] font-bold tracking-tight text-[#1a211d] whitespace-nowrap rounded-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-[#245c3a] focus-visible:ring-offset-2"
        >
          <span>CivicLedger</span>
          <span
            aria-hidden="true"
            className="text-[#245c3a] font-normal text-sm sm:text-base leading-none"
          >
            ✳
          </span>
        </a>

        {/* Zone 2: Internal section navigation (desktop / tablet) */}
        <nav
          aria-label="Primary navigation"
          className="hidden md:flex shrink-0 items-center gap-6"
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
            Recent activity
          </a>
        </nav>

        {/* Zone 3: External utilities */}
        <div
          aria-label="External data utilities"
          className="flex shrink-0 items-center gap-3 sm:gap-4"
        >
          <a
            href="https://spicygov.ai/mcp/"
            target="_blank"
            rel="noopener noreferrer"
            className="hidden sm:inline-flex items-center gap-1 whitespace-nowrap text-xs sm:text-sm font-medium text-[#4f6055] transition-colors hover:text-[#245c3a] hover:underline underline-offset-4 rounded-sm px-1 py-1 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#245c3a] focus-visible:ring-offset-2"
          >
            <span>Connect to AI</span>
            <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
          </a>
          <a
            href={DDK_CATALOG_WEB_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md bg-[#245c3a] px-3 sm:px-3.5 py-1.5 text-xs sm:text-sm font-semibold text-white transition-colors hover:bg-[#1b472c] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#245c3a] focus-visible:ring-offset-2"
          >
            <span>Data catalog</span>
            <ExternalLink
              className="h-3 w-3 sm:h-3.5 sm:w-3.5"
              aria-hidden="true"
            />
          </a>
        </div>
      </div>

      {/* Compact single-row mobile navigation (phones & narrow screens) */}
      <nav
        aria-label="Mobile navigation"
        className="md:hidden border-t border-[#edf1eb] bg-[#fcfcf7]"
      >
        <div className="mx-auto flex flex-wrap min-h-11 max-w-[1160px] items-center justify-between gap-x-1 gap-y-1 px-3 text-xs">
          <div className="flex items-center gap-3">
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
              <span className="min-[380px]:hidden">Activity</span><span className="hidden min-[380px]:inline">Recent activity</span>
            </a>
          </div>
          <a
            href="https://spicygov.ai/mcp/"
            target="_blank"
            rel="noopener noreferrer"
            className="sm:hidden inline-flex items-center gap-1 whitespace-nowrap font-medium text-[#4f6055] hover:text-[#245c3a] rounded-sm px-1 py-1 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#245c3a]"
          >
            <span className="min-[380px]:hidden">AI setup</span><span className="hidden min-[380px]:inline">Connect to AI</span>
            <ExternalLink className="h-3 w-3" aria-hidden="true" />
          </a>
        </div>
      </nav>
    </header>
  );
}
