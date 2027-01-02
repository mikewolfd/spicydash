/**
 * Zero-login bookmarkable Agency and Sector Watchlist view (`ss-ht23`).
 * Routes: `#/agency/:slug/watch` and `#/sector/:slug`.
 * Tabs: Pending at OIRA (sorted by age) | Open for Public Comment (closing soonest)
 * | Published Rules & Corrections (Last 30 Days).
 * Includes 1-click Copy Weekly Brief, CSV export, and RSS 2.0 XML download.
 */
import { useEffect, useMemo, useState } from 'react';
import { Check, Copy, Download, Rss } from 'lucide-react';
import { findWatchlist, WATCHLIST_DEFINITIONS, type WatchlistDefinition } from '../../data/watchlists';
import { loadSiteFile } from '../../utils/siteData';

interface OpenDocketSnapshot {
  id: string;
  title: string;
  agencyCode: string;
  closes: string;
  comments: number;
}
import { fetchDashboardExplore, fetchMultiCatalogSearch } from '../../utils/multiCatalogClient';
import { formatHumanDate, stripInternalIndexArtifacts } from '../../utils/searchDisplayHygiene';
import {
  buildWatchlistCsv,
  buildWatchlistRssXml,
  buildWatchlistWeeklyBrief,
  type WatchlistItem,
} from '../../utils/watchlistExport';
import { PageToolbar, type PageSearchProps } from '../PageToolbar';
import { AsyncState } from '../ui/AsyncState';
import { Breadcrumb } from '../ui/Breadcrumb';
import { Button } from '../ui/Button';
import { Card } from '../ui/Card';
import { ExternalLink } from '../ui/ExternalLink';
import { StatusBadge } from '../ui/StatusBadge';

type WatchTab = 'oira' | 'comments' | 'recent';

export interface WatchlistViewProps extends PageSearchProps {
  watchKind: 'agency' | 'sector';
  slug: string;
  onGoHome: () => void;
  onBack: () => void;
  backLabel: string;
}

const DAY_MS = 86_400_000;

function daysBetween(olderIso: string, newerIso: string): number | undefined {
  const start = Date.parse(olderIso.slice(0, 10) + 'T00:00:00Z');
  const end = Date.parse(newerIso.slice(0, 10) + 'T00:00:00Z');
  if (!Number.isFinite(start) || !Number.isFinite(end)) return undefined;
  return Math.max(0, Math.round((end - start) / DAY_MS));
}

function triggerDownload(filename: string, content: string, mimeType: string) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}

function openDocketToItem(docket: OpenDocketSnapshot, today: string): WatchlistItem {
  const daysLeft = daysBetween(today, docket.closes);
  return {
    id: docket.id,
    tab: 'comments',
    title: stripInternalIndexArtifacts(docket.title) || docket.id,
    agency: docket.agencyCode,
    date: docket.closes,
    status: daysLeft !== undefined ? `Closes in ${daysLeft}d` : 'Open',
    ageDays: daysLeft,
    detail: docket.comments > 0 ? `${docket.comments.toLocaleString('en-US')} comments recorded` : undefined,
    url: `https://www.regulations.gov/docket/${encodeURIComponent(docket.id)}`,
  };
}

function loadWatchlistItems(
  watchlist: WatchlistDefinition,
  today: string,
  signal: AbortSignal
): Promise<WatchlistItem[]> {
  const codeSet = new Set(watchlist.agencyCodes.map((code) => code.toUpperCase()));
  const cutoffMs = Date.parse(`${today}T00:00:00Z`) - 30 * DAY_MS;

  const commentsPromise = loadSiteFile<OpenDocketSnapshot[]>('open-dockets')
    .then((dockets) =>
      dockets
        .filter((d) => d.closes >= today && codeSet.has(d.agencyCode.toUpperCase()))
        .map((d) => openDocketToItem(d, today))
        .sort((a, b) => a.date.localeCompare(b.date))
    )
    .catch((err: unknown) => {
      console.warn('[WatchlistView] open-dockets unavailable:', err);
      return [] as WatchlistItem[];
    });

  const oiraPromise = fetchDashboardExplore(
    'federal-rulemaking',
    {
      query: watchlist.searchTerms[0] ?? watchlist.shortLabel,
      filter: 'all',
      page: 1,
      pageSize: 25,
      sort: 'elapsed',
      dir: 'desc',
    },
    signal
  )
    .then((res) =>
      res.rows
        .filter((row) => {
          const text = `${String(row.cells.agency ?? '')} ${String(row.cells.title ?? '')} ${String(row.cells.rin ?? '')}`.toUpperCase();
          return watchlist.agencyCodes.some((code) => text.includes(code.toUpperCase()));
        })
        .slice(0, 25)
        .map((row): WatchlistItem => {
          const received = String(row.cells.received_date ?? row.cells.date ?? '').slice(0, 10);
          const ageDays = received ? daysBetween(received, today) : undefined;
          const rin = String(row.cells.rin ?? row.id);
          return {
            id: rin,
            tab: 'oira',
            title: stripInternalIndexArtifacts(String(row.cells.title ?? rin)),
            agency: String(row.cells.agency ?? watchlist.shortLabel),
            date: received || today,
            status: String(row.cells.status ?? 'Under review'),
            ageDays,
            url: `https://www.reginfo.gov/public/do/eAgendaViewRule?RIN=${encodeURIComponent(rin)}`,
          };
        })
        .sort((a, b) => (b.ageDays ?? -1) - (a.ageDays ?? -1))
    )
    .catch((err: unknown) => {
      console.warn('[WatchlistView] federal-rulemaking OIRA queue unavailable:', err);
      return [] as WatchlistItem[];
    });

  const recentPromise = fetchMultiCatalogSearch(watchlist.searchTerms[0] ?? watchlist.shortLabel, {
    exact: false,
    signal,
  })
    .then((res) =>
      res.matches
        .filter((m) => m.archetype === 'federal-rule')
        .filter((m) => {
          if (!m.date) return true;
          const ts = Date.parse(m.date.slice(0, 10) + 'T00:00:00Z');
          return !Number.isFinite(ts) || ts >= cutoffMs;
        })
        .slice(0, 25)
        .map((m): WatchlistItem => ({
          id: m.key,
          tab: 'recent',
          title: stripInternalIndexArtifacts(m.title),
          agency: watchlist.shortLabel,
          date: m.date ?? today,
          status: m.archetypeLabel,
          detail: stripInternalIndexArtifacts(m.subtitle),
          url: m.externalUrl ?? `#/entity/federal-rule/${encodeURIComponent(m.key)}`,
        }))
        .sort((a, b) => b.date.localeCompare(a.date))
    )
    .catch((err: unknown) => {
      console.warn('[WatchlistView] recent rules search unavailable:', err);
      return [] as WatchlistItem[];
    });

  return Promise.all([oiraPromise, commentsPromise, recentPromise]).then((groups) => groups.flat());
}

export function WatchlistView({
  watchKind,
  slug,
  onGoHome,
  onBack,
  backLabel,
  ...search
}: WatchlistViewProps) {
  const watchlist = findWatchlist(watchKind, slug);
  const [activeTab, setActiveTab] = useState<WatchTab>('comments');
  const [items, setItems] = useState<WatchlistItem[]>([]);
  const [loading, setLoading] = useState(Boolean(watchlist));
  const [copied, setCopied] = useState(false);
  const today = useMemo(() => new Date().toISOString().slice(0, 10), []);

  useEffect(() => {
    if (!watchlist) return;
    const controller = new AbortController();
    setLoading(true);
    loadWatchlistItems(watchlist, today, controller.signal)
      .then((loaded) => {
        if (!controller.signal.aborted) {
          setItems(loaded);
          setLoading(false);
        }
      })
      .catch((err: unknown) => {
        if (!controller.signal.aborted) {
          console.warn('[WatchlistView] failed loading watchlist items:', err);
          setLoading(false);
        }
      });
    return () => controller.abort();
  }, [watchlist, today]);

  if (!watchlist) {
    return (
      <div className="pb-16">
        <PageToolbar search={search} back={{ label: backLabel, onBack }} />
        <main className="mx-auto max-w-4xl px-4 sm:px-6 pt-8">
          <Card className="p-8 text-center">
            <h1 className="font-editorial text-2xl text-ink">Watchlist not found</h1>
            <p className="mt-2 text-sm text-ink-secondary">
              Choose one of the curated agency or sector watchlists below.
            </p>
            <div className="mt-5 flex flex-wrap justify-center gap-2">
              {WATCHLIST_DEFINITIONS.map((def) => (
                <a
                  key={`${def.kind}:${def.slug}`}
                  href={def.kind === 'agency' ? `#/agency/${def.slug}/watch` : `#/sector/${def.slug}`}
                  className="inline-flex min-h-11 items-center rounded-md border border-line bg-subtle px-3 text-sm font-semibold text-link hover:underline"
                >
                  {def.shortLabel}
                </a>
              ))}
            </div>
          </Card>
        </main>
      </div>
    );
  }

  const permalink =
    typeof window !== 'undefined'
      ? `${window.location.origin}${window.location.pathname}${
          watchlist.kind === 'agency' ? `#/agency/${watchlist.slug}/watch` : `#/sector/${watchlist.slug}`
        }`
      : `https://govdataatlas.com/${watchlist.kind === 'agency' ? `#/agency/${watchlist.slug}/watch` : `#/sector/${watchlist.slug}`}`;

  const counts: Record<WatchTab, number> = {
    oira: items.filter((item) => item.tab === 'oira').length,
    comments: items.filter((item) => item.tab === 'comments').length,
    recent: items.filter((item) => item.tab === 'recent').length,
  };
  const visible = items.filter((item) => item.tab === activeTab);

  async function handleCopyBrief() {
    if (!watchlist) return;
    const text = buildWatchlistWeeklyBrief(watchlist, items, permalink, today);
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Expected: clipboard API can be blocked in non-HTTPS or headless contexts; download as .txt instead.
      triggerDownload(`${watchlist.slug}-weekly-brief.txt`, text, 'text/plain;charset=utf-8');
    }
  }

  const tabs: Array<{ id: WatchTab; label: string; count: number }> = [
    { id: 'comments', label: 'Open for public comment', count: counts.comments },
    { id: 'oira', label: 'Pending at OIRA', count: counts.oira },
    { id: 'recent', label: 'Published rules (30d)', count: counts.recent },
  ];

  return (
    <div className="pb-16">
      <PageToolbar search={search} back={{ label: backLabel, onBack }} />
      <main className="mx-auto max-w-6xl px-4 sm:px-6 pt-7">
        <Breadcrumb
          items={[
            { label: 'Home', href: '#/', onClick: onGoHome },
            { label: 'Watchlists' },
            { label: watchlist.shortLabel },
          ]}
          className="mb-2"
        />
        <div className="flex flex-wrap items-start justify-between gap-4 mb-6">
          <div className="max-w-3xl">
            <h1 className="font-editorial font-normal text-2xl sm:text-3xl text-ink">
              {watchlist.title}
            </h1>
            <p className="mt-1.5 text-sm text-ink-secondary">{watchlist.description}</p>
            <p className="mt-1 text-xs text-ink-muted">
              No login required — share or bookmark this page URL directly.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="primary" size="compact" onClick={handleCopyBrief}>
              {copied ? <Check className="h-3.5 w-3.5 shrink-0" aria-hidden="true" /> : <Copy className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />}
              <span>{copied ? 'Copied brief' : 'Copy weekly brief'}</span>
            </Button>
            <Button
              variant="secondary"
              size="compact"
              onClick={() => triggerDownload(`${watchlist.slug}-watchlist.csv`, buildWatchlistCsv(items), 'text/csv;charset=utf-8')}
            >
              <Download className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>CSV</span>
            </Button>
            <Button
              variant="secondary"
              size="compact"
              onClick={() => triggerDownload(`${watchlist.slug}-watchlist.xml`, buildWatchlistRssXml(watchlist, items, permalink), 'application/rss+xml;charset=utf-8')}
            >
              <Rss className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>RSS</span>
            </Button>
          </div>
        </div>

        <nav aria-label="Other watchlists" className="mb-5 flex flex-wrap items-center gap-2 text-xs">
          <span className="text-ink-muted">Switch watchlist:</span>
          {WATCHLIST_DEFINITIONS.map((def) => {
            const active = def.kind === watchlist.kind && def.slug === watchlist.slug;
            return (
              <a
                key={`${def.kind}:${def.slug}`}
                href={def.kind === 'agency' ? `#/agency/${def.slug}/watch` : `#/sector/${def.slug}`}
                aria-current={active ? 'page' : undefined}
                className={`inline-flex min-h-9 items-center rounded-md border px-2.5 font-semibold ${
                  active ? 'border-accent-line bg-tint text-link' : 'border-line bg-card text-ink-secondary hover:text-link'
                }`}
              >
                {def.shortLabel}
              </a>
            );
          })}
        </nav>

        <div role="tablist" aria-label="Watchlist sections" className="mb-4 flex flex-wrap gap-2 border-b border-line pb-3">
          {tabs.map((tab) => {
            const selected = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={selected}
                onClick={() => setActiveTab(tab.id)}
                className={`inline-flex min-h-11 items-center gap-2 rounded-md border px-3 text-sm font-semibold cursor-pointer ${
                  selected ? 'border-accent-line bg-tint text-link' : 'border-line bg-card text-ink-secondary hover:bg-subtle'
                }`}
              >
                <span>{tab.label}</span>
                <span className="font-mono text-xs tabular-nums">{tab.count}</span>
              </button>
            );
          })}
        </div>

        {loading ? (
          <AsyncState kind="loading" subject="watchlist items" variant="cards" rows={4} />
        ) : visible.length === 0 ? (
          <Card className="p-6 text-sm text-ink-secondary">
            No items matched this tab in the current public snapshot. Export the CSV or RSS feed to capture other active tabs, or check the agency&apos;s Federal Register page.
          </Card>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
            {visible.map((item) => (
              <Card key={`${item.tab}:${item.id}`} className="flex h-full flex-col p-4">
                <div className="flex-1">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="font-semibold text-ink-secondary">{item.agency || watchlist.shortLabel}</span>
                    <StatusBadge tone={item.tab === 'comments' ? 'warn' : 'info'}>{item.status}</StatusBadge>
                  </div>
                  <h2 className="mt-2 font-editorial text-lg text-ink leading-snug">{item.title}</h2>
                  {item.detail && <p className="mt-1 text-xs text-ink-secondary">{item.detail}</p>}
                  <p className="mt-1.5 text-xs font-mono text-ink-muted">
                    {item.tab === 'comments' ? 'Closes' : item.tab === 'oira' ? 'Received' : 'Published'} {formatHumanDate(item.date)}
                  </p>
                </div>
                <div className="mt-auto pt-3 border-t border-line-subtle text-xs">
                  {item.url.startsWith('#/') ? (
                    <a href={item.url} className="font-semibold text-link hover:underline">
                      View rule →
                    </a>
                  ) : (
                    <ExternalLink href={item.url} compact label="Open official record" ariaLabel={`Open official record for ${item.title}`} />
                  )}
                </div>
              </Card>
            ))}
          </div>
        )}
      </main>
    </div>
  );
}
