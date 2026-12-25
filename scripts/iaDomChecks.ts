/**
 * What the IA gate (scripts/check-ia.ts) reads from a rendered page, and the rules it
 * applies to that. `iaPageSource` is run inside the browser; the rules are plain
 * functions, so tests can feed them a bad page.
 */
import { SITE_NAME } from '../src/data/siteName.ts';
import type { GateFailure } from './browserGate.ts';

export interface IaRoute {
  id: string;
  label: string;
  hash: string;
  expectedNav: 'home' | 'Dashboards' | 'Topics' | 'Recent activity' | 'Search' | 'none';
  /** The not-found page has no figures, search results or next questions to check. */
  isNotFoundPage?: boolean;
  /** Pages whose title comes from one catalog entry: title, heading and breadcrumb must agree. */
  checkTitle?: boolean;
}

export interface IaPageFacts {
  navItems: Array<{ text: string; isCurrent: boolean; height: number }>;
  isBrandCurrent: boolean;
  overflow: string[];
  hasBreadcrumb: boolean;
  isBreadcrumbAboveHeading: boolean;
  breadcrumbLast: string;
  /** Crumbs before the last that lead nowhere. */
  deadCrumbs: string[];
  heading: string;
  docTitle: string;
  footerLinks: string[];
  hasSearchInput: boolean;
  nextQuestionLinks: string[];
  /** Every internal link a reader can see without opening anything. */
  visibleLinks: string[];
  tableShare: number;
  /** The first table on the page, if any, and what a reader meets before it. */
  firstTable: { caption: string; hasInsightBefore: boolean } | null;
  /** Search results that do not say why they matched. */
  resultCount: number;
  resultsWithoutReason: string[];
  homeTopicCards: number;
  homeDashboardCount: string;
  homeFilterLabels: string[];
  allTopicsLink: string;
  topicIndexCards: number;
  overlappingChartLabels: string[];
}

function isShown(el: Element): boolean {
  const cs = getComputedStyle(el);
  if (cs.display === 'none' || cs.visibility === 'hidden' || parseFloat(cs.opacity) === 0) return false;
  const r = el.getBoundingClientRect();
  return r.width > 0 && r.height > 0;
}

function shownText(el: Element | null | undefined): string {
  return (el?.textContent ?? '').replace(/\s+/g, ' ').trim();
}

function comesBefore(a: Element, b: Element): boolean {
  return (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0;
}

/**
 * A chart, or a sentence marked `data-lead-insight` that states a figure. A subtitle, a
 * caption or an icon is not an insight.
 */
function isInsight(el: Element): boolean {
  if (!isShown(el)) return false;
  if (el.matches('[data-chart-frame="true"]')) {
    return Array.from(el.querySelectorAll('svg, [role="img"], [data-chart-item-idx]')).some(isShown);
  }
  const text = shownText(el);
  return /\d/.test(text) && text.split(' ').length >= 5;
}

function visibleTableShare(tables: Element[]): number {
  const area = tables.reduce((sum, table) => {
    const r = table.getBoundingClientRect();
    const height = Math.min(window.innerHeight, r.bottom) - Math.max(0, r.top);
    const width = Math.min(window.innerWidth, r.right) - Math.max(0, r.left);
    return sum + (height > 0 && width > 0 ? height * width : 0);
  }, 0);
  return area / Math.max(1, window.innerWidth * window.innerHeight);
}

function overlappingLabels(): string[] {
  const out: string[] = [];
  for (const attribute of ['data-chart-value-label', 'data-chart-axis-label']) {
    const labels = Array.from(document.querySelectorAll(`[${attribute}="true"]`)).filter(isShown);
    labels.forEach((el, i) => {
      const a = el.getBoundingClientRect();
      for (const other of labels.slice(i + 1)) {
        const b = other.getBoundingClientRect();
        const x = Math.min(a.right, b.right) - Math.max(a.left, b.left);
        const y = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
        if (x > 1 && y > 1) out.push(`"${shownText(el)}" overlaps "${shownText(other)}"`);
      }
    });
  }
  return out;
}

export function collectIaFacts(): IaPageFacts {
  const all = (selector: string) => Array.from(document.querySelectorAll(selector));
  const hrefs = (selector: string) => all(selector).map((a) => a.getAttribute('href') ?? '');
  const header = document.querySelector('header');
  const breadcrumb = document.querySelector('nav[aria-label="Breadcrumb"]');
  const h1 = document.querySelector('main h1, h1');
  const overflow: string[] = [];
  if (document.documentElement.scrollWidth > window.innerWidth + 1) overflow.push('page');
  if (header && header.scrollWidth > header.clientWidth + 1) overflow.push('header');
  if (breadcrumb && breadcrumb.scrollWidth > breadcrumb.clientWidth + 1) overflow.push('breadcrumb');

  const tables = all('main table').filter(isShown);
  const insights = all('main [data-chart-frame="true"], main [data-lead-insight="true"]').filter(isInsight);
  const results = all('main [data-record-class]').filter(isShown);
  return {
    navItems: Array.from(header?.querySelectorAll('nav a, nav button') ?? []).filter(isShown).map((el) => ({
      text: shownText(el),
      isCurrent: el.getAttribute('aria-current') === 'page',
      height: Math.round(el.getBoundingClientRect().height),
    })),
    isBrandCurrent: header?.querySelector('a[href="#/"], button[aria-current="page"]')?.getAttribute('aria-current') === 'page',
    overflow,
    hasBreadcrumb: Boolean(breadcrumb),
    isBreadcrumbAboveHeading: Boolean(breadcrumb && h1 && comesBefore(breadcrumb, h1)),
    breadcrumbLast: shownText(Array.from(breadcrumb?.querySelectorAll('li') ?? []).at(-1)?.querySelector('[aria-current="page"]')),
    deadCrumbs: Array.from(breadcrumb?.querySelectorAll('li') ?? []).slice(0, -1).filter((li) => !li.querySelector('a[href]')).map(shownText),
    heading: shownText(h1),
    docTitle: document.title,
    footerLinks: all('footer a').map(shownText),
    hasSearchInput: all('input[type="search"], input[role="combobox"], [role="search"] input').some(isShown),
    nextQuestionLinks: hrefs('a[data-next-question-link="true"]'),
    visibleLinks: Array.from(new Set(all('a[href^="#/"]').filter(isShown).map((a) => a.getAttribute('href') ?? ''))),
    tableShare: visibleTableShare(tables),
    firstTable: tables.length > 0
      ? { caption: shownText(tables[0]).slice(0, 60), hasInsightBefore: insights.some((el) => comesBefore(el, tables[0]) && !tables[0].contains(el)) }
      : null,
    resultCount: results.length,
    resultsWithoutReason: results.filter((el) => !shownText(el.querySelector('[data-match-reason]'))).map((el) => shownText(el).slice(0, 60)),
    homeTopicCards: all('a[data-home-topic-card="true"]').length,
    homeDashboardCount: shownText(document.querySelector('[data-testid="home-dashboard-count"]')),
    homeFilterLabels: all('#explore-dashboards [role="group"] button, #explore-dashboards button[aria-pressed]')
      .map((b) => shownText(b).replace(/\s*\(\d+\)\s*$/, '')),
    allTopicsLink: shownText(document.querySelector('main a[href="#/topics"]')),
    topicIndexCards: all('[aria-labelledby="all-topics-heading"] li a[href^="#/topic/"]').length,
    overlappingChartLabels: overlappingLabels(),
  };
}

/** Text that collects the facts inside the page. `__name` is a helper the TypeScript loader adds. */
export function iaPageSource(): string {
  const functions = [isShown, shownText, comesBefore, isInsight, visibleTableShare, overlappingLabels, collectIaFacts];
  return `(() => { const __name = (value) => value; ${functions.map((fn) => fn.toString()).join('\n')}\nreturn collectIaFacts(); })()`;
}

function navigationProblems(route: IaRoute, width: number, facts: IaPageFacts): GateFailure[] {
  const out: GateFailure[] = [];
  for (const label of ['Dashboards', 'Topics', 'Recent activity', 'Search']) {
    const item = facts.navItems.find((b) => b.text === label);
    if (!item) out.push({ check: 'IA-06', detail: `Missing header item "${label}"` });
    else if (width <= 390 && item.height < 44) out.push({ check: 'IA-06', detail: `Header item "${label}" is ${item.height}px tall on a phone (44px needed)` });
  }
  const current = facts.navItems.filter((b) => b.isCurrent).map((b) => b.text);
  const expected = route.expectedNav === 'home' || route.expectedNav === 'none' ? [] : [route.expectedNav];
  if (current.join() !== expected.join()) out.push({ check: 'IA-07', detail: `Header marks [${current.join(', ')}] as current; expected [${expected.join(', ')}]` });
  if (route.expectedNav === 'home' && !facts.isBrandCurrent) out.push({ check: 'IA-07', detail: 'The site name is not marked as the current page on Home' });
  for (const label of ['Home', 'Dashboards', 'Topics', 'Recent activity', 'Search', 'Sources']) {
    if (!facts.footerLinks.includes(label)) out.push({ check: 'IA-09', detail: `Footer has no link "${label}"` });
  }
  if (route.id !== 'home' && !(facts.hasBreadcrumb && facts.isBreadcrumbAboveHeading && facts.breadcrumbLast)) {
    out.push({ check: 'IA-08', detail: `Breadcrumb exists=${facts.hasBreadcrumb}, above heading=${facts.isBreadcrumbAboveHeading}, last="${facts.breadcrumbLast}"` });
  }
  if (facts.deadCrumbs.length > 0) out.push({ check: 'IA-08', detail: `Breadcrumb leads nowhere at: ${facts.deadCrumbs.join(', ')}` });
  if (route.checkTitle) {
    if (!facts.heading || facts.docTitle !== `${facts.heading} · ${SITE_NAME}`) out.push({ check: 'IA-18', detail: `Window title "${facts.docTitle}" does not match the heading "${facts.heading}"` });
    if (facts.breadcrumbLast !== facts.heading) out.push({ check: 'IA-18', detail: `Breadcrumb "${facts.breadcrumbLast}" does not match the heading "${facts.heading}"` });
  }
  return out;
}

function contentProblems(route: IaRoute, facts: IaPageFacts): GateFailure[] {
  const out: GateFailure[] = [];
  if (/not found/i.test(facts.heading)) out.push({ check: 'Page exists', detail: `Shows "${facts.heading}"` });
  if (facts.firstTable && !facts.firstTable.hasInsightBefore) {
    out.push({ check: '0.1', detail: `The first table ("${facts.firstTable.caption}") comes before any chart or marked insight sentence with a figure` });
  }
  if (facts.tableShare >= 0.35) out.push({ check: '0.1', detail: `Tables cover ${(facts.tableShare * 100).toFixed(1)}% of the first screen (limit 35%)` });
  if (!facts.hasSearchInput) out.push({ check: '0.2', detail: 'No visible search box' });
  const questions = new Set(facts.nextQuestionLinks).size;
  if (questions < 2 || questions > 3) out.push({ check: '0.3', detail: `${questions} different next-question links; expected 2 or 3` });
  if (route.expectedNav === 'Search') {
    if (facts.resultCount === 0) out.push({ check: '0.2', detail: 'No search result to check' });
    if (facts.resultsWithoutReason.length > 0) {
      out.push({ check: '0.2', detail: `${facts.resultsWithoutReason.length} of ${facts.resultCount} search results do not say why they matched, e.g. "${facts.resultsWithoutReason[0]}"` });
    }
  }
  return out;
}

const OLD_FILTER_LABELS = new Set(['fiscal', 'money', 'ethics', 'legislation', 'rulemaking', 'healthcare', 'courts', 'reference']);

/** Counts that Home and the Topics page state, compared with the catalog and the topic list. */
function countProblems(route: IaRoute, facts: IaPageFacts, counts: { dashboards: number; topics: number }): GateFailure[] {
  const out: GateFailure[] = [];
  if (route.id === 'topics' && facts.topicIndexCards !== counts.topics) {
    out.push({ check: 'Topics index', detail: `${facts.topicIndexCards} topic cards; the topic list has ${counts.topics}` });
  }
  if (route.id !== 'home') return out;
  if (facts.homeTopicCards !== 6) out.push({ check: 'Home topics', detail: `${facts.homeTopicCards} topic cards; expected 6` });
  if (!new RegExp(`\\b${counts.topics}\\s+topics\\b`, 'i').test(facts.allTopicsLink)) {
    out.push({ check: 'Home topics', detail: `The link to all topics says "${facts.allTopicsLink}"; there are ${counts.topics}` });
  }
  if (!new RegExp(`\\b${counts.dashboards}\\s+dashboards\\b`, 'i').test(facts.homeDashboardCount)) {
    out.push({ check: 'Home dashboards', detail: `Home says "${facts.homeDashboardCount}"; there are ${counts.dashboards} dashboards` });
  }
  const old = facts.homeFilterLabels.filter((label) => OLD_FILTER_LABELS.has(label.toLowerCase()));
  if (old.length > 0) out.push({ check: 'Home dashboards', detail: `Home still shows old filters: ${old.join(', ')}` });
  return out;
}

/** Every rule that one page at one width breaks. */
export function findIaProblems(
  route: IaRoute,
  viewport: { width: number; height: number },
  facts: IaPageFacts,
  counts: { dashboards: number; topics: number }
): GateFailure[] {
  const found = [
    ...navigationProblems(route, viewport.width, facts),
    ...facts.overflow.map((what) => ({ check: 'Sideways scroll', detail: `The ${what} is wider than the ${viewport.width}px window` })),
    ...(route.isNotFoundPage ? [] : contentProblems(route, facts)),
    ...countProblems(route, facts, counts),
  ];
  if (viewport.width <= 390 && facts.overlappingChartLabels.length > 0) {
    found.push({ check: 'Chart labels', detail: facts.overlappingChartLabels.slice(0, 4).join('; ') });
  }
  return found.map((f) => ({ check: `${f.check} (${route.label} @ ${viewport.width}x${viewport.height})`, detail: f.detail }));
}

/** `#/dashboard/x?q=y` and `#/dashboard/x` are the same page for counting clicks. */
export function pageOf(hash: string): string {
  return hash.split('?')[0].replace(/([^#])\/$/, '$1');
}

/** Fewest clicks from Home to each page, following the links that were seen on each page. */
export function clicksFromHome(links: ReadonlyMap<string, readonly string[]>): Map<string, number> {
  const distance = new Map<string, number>([['#/', 0]]);
  const queue = ['#/'];
  for (let page = queue.shift(); page !== undefined; page = queue.shift()) {
    for (const href of links.get(page) ?? []) {
      const next = pageOf(href);
      if (distance.has(next)) continue;
      distance.set(next, (distance.get(page) ?? 0) + 1);
      queue.push(next);
    }
  }
  return distance;
}

/** The reader questions of IA-01, each with the kinds of page that answer it. */
export const CORE_QUESTIONS: Array<{ question: string; answers: RegExp }> = [
  { question: 'Q1 What does an agency do?', answers: /^#\/entity\/federal-agency\// },
  { question: 'Q2 How much is the government spending?', answers: /^#\/dashboard\/federal-budget$/ },
  { question: 'Q3 Who is lobbying Congress?', answers: /^#\/dashboard\/lobbying-and-outside-spending$/ },
  { question: 'Q4 Which bills affect a policy issue?', answers: /^#\/entity\/bill-diff\// },
  { question: 'Q5 Which drugs cost Medicare the most?', answers: /^#\/dashboard\/medicare-medicaid-drugs$/ },
  { question: 'Q6 What did an official disclose?', answers: /^#\/(?:dashboard\/official-financial-disclosures$|entity\/(?:member-of-congress|federal-judge)\/)/ },
  { question: 'Q7 What is the history of a major law?', answers: /^#\/(?:dashboard\/popular-acts-and-us-code$|entity\/popular-act\/)/ },
  { question: 'Q8 How did the Supreme Court rule?', answers: /^#\/(?:dashboard\/supreme-court-cases$|entity\/court-case\/)/ },
  { question: 'Q9 Which companies hold federal contracts?', answers: /^#\/(?:dashboard\/(?:awards-and-leases|company-ownership-and-boards)$|entity\/corporate-family\/)/ },
  { question: 'Q10 How are two names connected?', answers: /^#\/search$/ },
];

/** IA-01 and IA-03: every core page and every core question within `limit` clicks of Home. */
export function findDistantPages(
  links: ReadonlyMap<string, readonly string[]>,
  corePages: readonly string[],
  limit = 3
): GateFailure[] {
  const distance = clicksFromHome(links);
  const tooFar = corePages.filter((page) => (distance.get(pageOf(page)) ?? Infinity) > limit);
  const near = [...distance].filter(([, clicks]) => clicks <= limit).map(([page]) => page);
  return [
    ...tooFar.map((page) => ({
      check: 'IA-03 (3 clicks from Home)',
      detail: `${page} is ${distance.has(pageOf(page)) ? `${distance.get(pageOf(page))} clicks away` : 'not linked from any page that was visited'}`,
    })),
    ...CORE_QUESTIONS.filter((q) => !near.some((page) => q.answers.test(page))).map((q) => ({
      check: 'IA-01 (3 clicks from Home)',
      detail: `No page that answers "${q.question}" is within ${limit} clicks`,
    })),
  ];
}
