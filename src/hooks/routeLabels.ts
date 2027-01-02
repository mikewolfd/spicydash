import { ABOUT_PAGES } from '../data/aboutPages';
import { getStableDashboardTitle, isKnownDashboardId } from '../data/dashboardDirectory';
import { ENTITIES_PAGE_NAME, REPORT_PAGE_TITLE, SITE_NAME } from '../data/siteName';
import { getCapitalizedRecordTypeLabel } from '../data/recordTypeLabels';
import { getSourceGuide } from '../data/sourceRegistry';
import type { InsightDashboard, TopicLens } from '../types/entities';
import type { EntityArchetypeId } from '../types/navigation';
import { truncateText } from '../utils/civicPrimitives';
import { formatDisplayRecordTitle } from '../utils/dataTypeVisuals';
import type { ParsedAppRoute } from '../utils/destinationModel';
import type { TrailEntry } from './routeHistory';

/** The one home title, also written in index.html (UX-21). */
export const HOME_DOCUMENT_TITLE = `${SITE_NAME} · Search public federal records`;

const BACK_LABEL_MAX_CHARS = 60;

/** Headings of missing or failed pages; never useful as the name of the page to go back to. */
const PROBLEM_TITLE_RE = /not found$|^could not load/i;

function resolveTopicName(
  topicId: string,
  topicsById: Map<string, TopicLens>,
  pageTitle?: string | null
): string {
  if (pageTitle) return pageTitle;
  const topic = topicsById.get(topicId);
  if (topic) return topic.name;
  // The list holds policy areas only. The page itself reports a narrower topic's name, or that none exists.
  return 'Policy topic';
}

export function resolveDocumentTitle(
  view: ParsedAppRoute,
  insightsById: Map<string, InsightDashboard>,
  topicsById: Map<string, TopicLens>,
  overrides: { pageTitle?: string | null } = {}
): string {
  let name: string;
  switch (view.kind) {
    case 'home':
      return HOME_DOCUMENT_TITLE;
    case 'dashboards':
      name = 'Dashboards';
      break;
    case 'entities':
      name =
        view.tab === 'six-degrees'
          ? `Find a connection · ${ENTITIES_PAGE_NAME}`
          : view.tab === 'power-diff'
            ? `What changed · ${ENTITIES_PAGE_NAME}`
            : (view.entityId && overrides.pageTitle) || ENTITIES_PAGE_NAME;
      break;
    case 'topics':
      name = 'Topics';
      break;
    case 'activity':
      name = 'Recent activity';
      break;
    case 'results':
      name = view.query.trim() ? `Results for “${view.query.trim()}”` : 'Search';
      break;
    case 'insight':
      name = isKnownDashboardId(view.insightId)
        ? getStableDashboardTitle(view.insightId, insightsById.get(view.insightId)?.title)
        : 'Dashboard not found';
      break;
    case 'topic':
      name = resolveTopicName(view.topicId, topicsById, overrides.pageTitle);
      break;
    case 'about':
      name = view.page ? ABOUT_PAGES[view.page].title : 'About';
      break;
    case 'glossary':
      name = 'Glossary';
      break;
    case 'report':
      name = REPORT_PAGE_TITLE;
      break;
    case 'sources':
      name = 'Sources';
      break;
    case 'source':
      name = getSourceGuide(view.sourceId)?.name ?? 'Source not found';
      break;
    case 'watch':
      name = `${view.slug.toUpperCase()} watchlist`;
      break;
    case 'records':
      name = getCapitalizedRecordTypeLabel(view.archetype, 2);
      break;
    case 'archetype':
      name = overrides.pageTitle || 'Public record';
      break;
    case 'not-found':
      name = 'Page not found';
      break;
  }
  return `${name} · ${SITE_NAME}`;
}

function backTo(name: string): string {
  return `Back to ${truncateText(name, BACK_LABEL_MAX_CHARS)}`;
}

export function resolveBackLabel(
  history: TrailEntry[],
  insightsById: Map<string, InsightDashboard>,
  topicsById: Map<string, TopicLens>
): string {
  const prev = history[history.length - 1];
  if (!prev || prev.kind === 'home') return 'Back to home';
  const pageTitle =
    prev.pageTitle && !PROBLEM_TITLE_RE.test(prev.pageTitle) ? prev.pageTitle : null;
  switch (prev.kind) {
    case 'dashboards':
      return 'Back to dashboards';
    case 'entities':
      return prev.entityId && prev.pageTitle ? backTo(prev.pageTitle) : 'Back to entities';
    case 'topics':
      return 'Back to topics';
    case 'activity':
      return 'Back to recent activity';
    case 'results':
      return prev.query ? `Back to “${truncateText(prev.query, BACK_LABEL_MAX_CHARS)}”` : 'Back to search';
    case 'insight':
      return isKnownDashboardId(prev.insightId)
        ? backTo(getStableDashboardTitle(prev.insightId, insightsById.get(prev.insightId)?.title))
        : 'Back to previous page';
    case 'topic': {
      const name = pageTitle ?? topicsById.get(prev.topicId)?.name;
      return name ? backTo(name) : 'Back to previous topic';
    }
    case 'about':
      return backTo(prev.page ? ABOUT_PAGES[prev.page].title : 'About');
    case 'glossary':
      return backTo('Glossary');
    case 'report':
      return 'Back to the report form';
    case 'sources':
      return 'Back to sources';
    case 'source': {
      const name = getSourceGuide(prev.sourceId)?.name;
      return name ? backTo(name) : 'Back to previous page';
    }
    case 'watch':
      return 'Back to watchlist';
    case 'records':
      return backTo(getCapitalizedRecordTypeLabel(prev.archetype, 2));
    case 'archetype':
      return pageTitle ? backTo(pageTitle) : 'Back to previous record';
    case 'not-found':
      return 'Back to previous page';
  }
}

/** The name to show for a record before its page has loaded, or null when only an ID is known. */
export function deriveImmediateArchetypeTitle(
  archetype: EntityArchetypeId,
  key: string,
  displayName?: string
): string | null {
  const explicit = displayName?.trim();
  if (explicit && !/^(?:open|view|show)\b/i.test(explicit)) {
    return formatDisplayRecordTitle(explicit);
  }
  const trimmedKey = key.trim();
  if (archetype === 'executive-order' && /^\d+$/.test(trimmedKey)) {
    return `Executive Order ${trimmedKey}`;
  }
  // Only a key written as ordinary words, or an agency's initials, is a name; the rest are IDs.
  const readsAsWords = /\s/.test(trimmedKey) && !/[\d:]/.test(trimmedKey);
  const isAgencyInitials = archetype === 'federal-agency' && /^[A-Za-z]{2,8}$/.test(trimmedKey);
  return readsAsWords || isAgencyInitials ? formatDisplayRecordTitle(trimmedKey) : null;
}
