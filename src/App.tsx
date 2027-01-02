import { isDashboardLoaded } from './data/dashboardDirectory';
import { SISTER_SITES } from './data/sisterSites';
import { ENTITIES_PAGE_NAME, SITE_INDEPENDENCE_NOTE } from './data/siteName';
import { lazy, Suspense, useCallback, useMemo, useState } from 'react';
import { Header, type HeaderSection, type NavigableHeaderSection } from './components/Header';
import { ErrorBoundary } from './components/ErrorBoundary';
import { GlossaryPageProvider } from './components/ui/TermDef';
import { AppMainRouter } from './components/AppMainRouter';
import { ExternalLink } from './components/ui/ExternalLink';
import { CivicNavigationProvider } from './context/CivicNavigationContext';
import {
  getPageDataNeeds,
  NO_DATA_NEEDS,
  useCivicAppBootstrap,
  type PageDataNeeds,
} from './hooks/useCivicAppBootstrap';
import { useCivicRouter } from './hooks/useCivicRouter';
import type { DdkTableRef } from './types/navigation';
import type { PrecomputedTrail } from './types/catalog';
import type { InsightDashboard } from './types/entities';
import { DDK_CATALOG_WEB_URL } from './utils/ddkBridge';
import {
  buildAppRouteHash,
  isPlainLeftClick,
  reportHref,
  type ParsedAppRoute,
} from './utils/destinationModel';
import { downloadKeyFigures } from './utils/downloadFile';
import type { DrawerChartSql } from './utils/drawerSnippetBuilder';
import { getTrailsForContext } from './utils/precomputedTrails';
import { trackAction } from './utils/telemetry';

const DdkEtlDrawer = lazy(() =>
  import('./components/DdkEtlDrawer').then((module) => ({
    default: module.DdkEtlDrawer,
  }))
);

interface EtlDrawerState {
  open: boolean;
  tableName?: string;
  trailId?: string;
  chartSql?: DrawerChartSql | null;
  record?: { title: string; tables: DdkTableRef[] };
}

interface DrawerContextData {
  title: string;
  tables: DdkTableRef[];
  trails: PrecomputedTrail[];
  onExportCsv?: () => void;
}

function buildAppDrawerContext(params: {
  activeInsight: InsightDashboard | null;
  view: ParsedAppRoute;
  allPrecomputedTrails: PrecomputedTrail[];
  record?: { title: string; tables: DdkTableRef[] };
}): DrawerContextData | null {
  const { activeInsight, view, allPrecomputedTrails, record } = params;
  if (activeInsight) {
    const trails =
      activeInsight.precomputedTrails && activeInsight.precomputedTrails.length > 0
        ? activeInsight.precomputedTrails
        : getTrailsForContext(allPrecomputedTrails, {
            insightId: activeInsight.id,
            tables: activeInsight.ddkTables,
            limit: 2,
          });
    return {
      title: activeInsight.title,
      tables: activeInsight.ddkTables,
      trails,
      onExportCsv: activeInsight.stats.length
        ? () => downloadKeyFigures(activeInsight)
        : undefined,
    };
  }
  if (view.kind === 'archetype' && record) {
    return {
      ...record,
      trails: getTrailsForContext(allPrecomputedTrails, {
        archetype: view.archetype,
        limit: 2,
      }),
    };
  }
  return null;
}

function getHeaderSection(view: ParsedAppRoute): HeaderSection {
  switch (view.kind) {
    case 'home':
      return view.section ?? 'home';
    case 'dashboards':
    case 'insight':
      return 'dashboards';
    case 'entities':
      return 'entities';
    case 'topics':
    case 'topic':
      return 'topics';
    case 'activity':
      return 'activity';
    case 'results':
      return 'search';
    case 'sources':
    case 'source':
      return 'sources';
    case 'about':
    case 'glossary':
    case 'report':
    case 'watch':
    case 'records':
    case 'archetype':
    case 'not-found':
      return 'other';
  }
}

function sameNeeds(a: PageDataNeeds, b: PageDataNeeds): boolean {
  return (Object.keys(a) as (keyof PageDataNeeds)[]).every((key) => a[key] === b[key]);
}

export default function App() {
  const [etlDrawer, setEtlDrawer] = useState<EtlDrawerState>({ open: false });
  const closeDrawer = useCallback(() => setEtlDrawer({ open: false }), []);

  // The router needs names from the loaded data, and the data depends on the
  // route, so the route's needs are fed back in before anything is painted
  const [needs, setNeeds] = useState<PageDataNeeds>(NO_DATA_NEEDS);
  const data = useCivicAppBootstrap(needs, etlDrawer.open);
  const router = useCivicRouter({
    insightsById: data.insightsById,
    topicsById: data.topicsById,
    onCloseDrawer: closeDrawer,
    onResetInsightRetry: data.resetActiveInsightRetry,
  });
  const { view } = router;
  const nextNeeds = getPageDataNeeds(view, router.queryInput);
  if (!sameNeeds(needs, nextNeeds)) setNeeds(nextNeeds);

  const viewedInsight =
    view.kind === 'insight' ? data.insightsById.get(view.insightId) ?? null : null;
  const activeInsight = isDashboardLoaded(viewedInsight) ? viewedInsight : null;
  const activeTopic =
    view.kind === 'topic' ? data.topicsById.get(view.topicId) ?? null : null;

  const drawerContext = useMemo(
    () =>
      buildAppDrawerContext({
        activeInsight,
        view,
        allPrecomputedTrails: data.allPrecomputedTrails,
        record: etlDrawer.record,
      }),
    [activeInsight, view, data.allPrecomputedTrails, etlDrawer.record]
  );

  return (
    <CivicNavigationProvider actions={router.navActions}>
      <div className="min-h-screen flex flex-col bg-paper text-ink">
        <a
          href="#main-content"
          className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-md focus:border focus:border-line focus:bg-card focus:px-3 focus:py-2 focus:text-sm focus:font-semibold focus:text-link focus:underline"
          onClick={(e) => {
            e.preventDefault();
            router.mainRef.current?.focus();
          }}
        >
          Skip to content
        </a>
        <Header
          activeSection={getHeaderSection(view)}
          onGoHome={router.handleGoHome}
          onGoToSection={router.handleGoToSection}
        />

        <div
          ref={router.mainRef}
          id="main-content"
          tabIndex={-1}
          className="flex-1 min-h-screen focus:outline-none"
        >
          <ErrorBoundary
            resetKey={buildAppRouteHash(view)}
            onReset={router.handleGoHome}
            resetLabel="Go to home"
          >
            <GlossaryPageProvider resetKey={buildAppRouteHash(view).split('?')[0]}>
              <AppMainRouter
                router={router}
                data={data}
                activeInsight={activeInsight}
                activeTopic={activeTopic}
                onOpenCatalogDrawer={(tableName, trailId, chartSql) => {
                  trackAction({
                    surface: 'catalog_drawer',
                    action_name: 'open_drawer',
                    item_id: tableName ?? trailId ?? activeInsight?.id ?? '',
                  });
                  setEtlDrawer({
                    open: true,
                    tableName,
                    trailId,
                    chartSql: chartSql ?? null,
                  });
                }}
                onOpenArchetypeDrawer={({ title, ddkTables }) => {
                  trackAction({
                    surface: 'catalog_drawer',
                    action_name: 'open_drawer',
                    item_id: ddkTables[0]?.tableName ?? '',
                  });
                  setEtlDrawer({
                    open: true,
                    tableName: ddkTables[0]?.tableName,
                    record: { title, tables: ddkTables },
                  });
                }}
              />
            </GlossaryPageProvider>
          </ErrorBoundary>
        </div>

        <AppFooter
          reportHref={reportHref(view)}
          onGoHome={router.handleGoHome}
          onGoToSection={router.handleGoToSection}
        />

        {etlDrawer.open && drawerContext && (
          <ErrorBoundary
            resetKey={`${etlDrawer.tableName ?? ''}:${etlDrawer.trailId ?? ''}:${etlDrawer.chartSql?.title ?? ''}`}
            title="Could not open the source data drawer"
            onReset={closeDrawer}
            resetLabel="Close"
          >
            <Suspense
              fallback={
                <p role="status" className="p-6 text-sm text-ink-secondary">
                  Loading source tables…
                </p>
              }
            >
              <DdkEtlDrawer
                title={drawerContext.title}
                tables={drawerContext.tables}
                initialTableName={etlDrawer.tableName}
                initialTrailId={etlDrawer.trailId}
                chartSql={etlDrawer.chartSql}
                precomputedTrails={drawerContext.trails}
                liveDdkIndex={data.liveDdkIndex}
                liveCatalogGraph={data.liveCatalogGraph}
                catalogGraphLoading={data.catalogGraphLoading}
                federationGraph={data.federationGraph}
                federationLoading={data.federationLoading}
                onExportCsv={drawerContext.onExportCsv}
                onClose={closeDrawer}
              />
            </Suspense>
          </ErrorBoundary>
        )}
      </div>
    </CivicNavigationProvider>
  );
}

const HOME_HREF = '#/';

/** Items without a section are plain links, except Home. */
const FOOTER_NAV_ITEMS: Array<{
  label: string;
  href: string;
  section?: NavigableHeaderSection;
}> = [
  { label: 'Home', href: HOME_HREF },
  { label: 'Dashboards', href: '#/dashboards', section: 'dashboards' },
  { label: ENTITIES_PAGE_NAME, href: '#/entities', section: 'entities' },
  { label: 'Topics', href: '#/topics', section: 'topics' },
  { label: 'Recent activity', href: '#/activity', section: 'activity' },
  { label: 'Search', href: '#/search', section: 'search' },
  { label: 'Sources', href: '#/sources' },
  { label: 'Glossary', href: '#/glossary' },
  { label: 'About', href: '#/about' },
  { label: 'COI & Privacy', href: '#/about?section=funding-and-independence' },
];

function AppFooter({
  reportHref: reportPage,
  onGoHome,
  onGoToSection,
}: {
  /** The form, already naming the page the reader is on. */
  reportHref: string;
  onGoHome: () => void;
  onGoToSection: (section: NavigableHeaderSection) => void;
}) {
  return (
    <footer className="border-t border-line bg-paper max-lg:pb-6 print:pb-0">
      <div className="mx-auto flex max-w-6xl flex-col sm:flex-row items-start sm:items-center justify-between gap-3 px-4 sm:px-6 py-6 text-xs text-ink-secondary">
        <div className="flex items-start gap-1.5 leading-snug">
          <span aria-hidden="true" className="shrink-0 text-link leading-snug">
            ✳
          </span>
          <span>
            {SITE_INDEPENDENCE_NOTE}{' '}
            <a
              href={reportPage}
              className="inline-flex min-h-11 sm:min-h-7 items-center text-sm font-medium text-link underline underline-offset-2 decoration-line hover:decoration-accent-line"
            >
              Report a mistake
            </a>
          </span>
        </div>
        <nav
          aria-label="Footer navigation"
          className="flex flex-wrap items-center gap-x-5 gap-y-2 lg:shrink-0"
        >
          {FOOTER_NAV_ITEMS.map((item) => (
            <a
              key={item.label}
              href={item.href}
              onClick={(e) => {
                if (!isPlainLeftClick(e) || (!item.section && item.href !== HOME_HREF)) return;
                e.preventDefault();
                if (item.section) onGoToSection(item.section);
                else onGoHome();
              }}
              className="inline-flex min-h-11 sm:min-h-6 items-center text-xs font-medium text-ink-secondary hover:text-link hover:underline underline-offset-2"
            >
              {item.label}
            </a>
          ))}
          <span aria-hidden="true" className="hidden sm:inline text-line-strong">
            |
          </span>
          <ExternalLink href={DDK_CATALOG_WEB_URL} className="text-xs font-semibold">
            Data catalog
          </ExternalLink>
        </nav>
      </div>
      <nav aria-label="Sister projects" className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-5 border-t border-line-subtle px-4 py-3 sm:px-6">
        <span className="text-xs text-ink-secondary">Sister projects</span>
        {Object.values(SISTER_SITES).map((site) => (
          <ExternalLink key={site.url} href={site.url} compact>{site.name}</ExternalLink>
        ))}
      </nav>
    </footer>
  );
}
