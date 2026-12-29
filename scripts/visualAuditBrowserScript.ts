/**
 * The checks of the CL-VIS-1 visual gate (scripts/check-visual.ts) that run inside the
 * page. They are ordinary typed functions; `visualAuditSource` turns them into the text
 * that Playwright evaluates in the browser, and the tests run that same text on a
 * simulated page.
 *
 * Everything below `PAGE_FUNCTIONS` may only use browser globals and each other.
 */

export interface RouteAuditTarget {
  label: string;
  hash: string;
  isEpaProfile?: boolean;
  /** The page a wrong address gives; it must say so. Every other page must not. */
  isNotFoundPage?: boolean;
}

export interface ViewportSpec {
  name: 'phone' | 'tablet' | 'desktop';
  width: number;
  height: number;
}

export type VisualIssueKind =
  | 'text-under-12px'
  | 'font-size-off-scale'
  | 'text-color-off-palette'
  | 'unreadable-color'
  | 'radius-off-scale'
  | 'low-contrast'
  | 'mid-word-break'
  | 'crushed-heading'
  | 'truncated-number'
  | 'target-under-24px'
  | 'phone-control-under-44px'
  | 'clipped-control'
  | 'extra-primary-button'
  | 'oversized-row'
  | 'table-shown-twice'
  | 'mismatched-control-row'
  | 'overlapping-chart-text'
  | 'sideways-scroll';

export interface VisualIssue {
  kind: VisualIssueKind;
  count: number;
  samples: string[];
}

export interface VisualAuditConfig {
  allowedColors: string[];
  accentHex: string;
}

export interface PageVisualAudit {
  route: string;
  scrollHeight: number;
  issues: VisualIssue[];
  fontSizesSeen: number[];
  textColorsSeen: string[];
}

type Rgba = [number, number, number, number];
type Report = (kind: VisualIssueKind, sample: string) => void;

interface TextAuditState {
  allowed: Set<string>;
  fontSizes: Set<number>;
  textColors: Set<string>;
  report: Report;
}

/** Null when the text is not an rgb()/rgba() colour; the caller reports that. */
function parseRgba(text: string): Rgba | null {
  if (text === 'transparent') return [0, 0, 0, 0];
  const m = text.match(/^rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)(?:[,/\s]+([\d.]+))?\s*\)$/i);
  return m ? [Number(m[1]), Number(m[2]), Number(m[3]), m[4] === undefined ? 1 : Number(m[4])] : null;
}

function rgbToHex([r, g, b]: Rgba): string {
  const hex = (n: number) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, '0');
  return `#${hex(r)}${hex(g)}${hex(b)}`;
}

function compositeOver(fg: Rgba, bg: Rgba): Rgba {
  const a = fg[3];
  if (a >= 0.999) return [fg[0], fg[1], fg[2], 1];
  const mix = (i: 0 | 1 | 2) => fg[i] * a + bg[i] * (1 - a);
  return [mix(0), mix(1), mix(2), 1];
}

function luminanceOf(color: Rgba): number {
  const [r, g, b] = [color[0], color[1], color[2]].map((v) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrastBetween(a: Rgba, b: Rgba): number {
  const l1 = luminanceOf(a);
  const l2 = luminanceOf(b);
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
}

function describeElement(el: Element): string {
  const text = (el.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 42);
  return el.tagName.toLowerCase() + (text ? `("${text}")` : '');
}

/** The colour behind an element, or null after reporting a layer it cannot read. */
function backgroundBehind(el: Element, report: Report): Rgba | null {
  const layers: Rgba[] = [];
  for (let current: Element | null = el; current; current = current.parentElement) {
    const text = getComputedStyle(current).backgroundColor;
    if (!text) continue;
    const layer = parseRgba(text);
    if (!layer) {
      report('unreadable-color', `background ${text} on ${describeElement(current)}`);
      return null;
    }
    if (layer[3] > 0.001) layers.push(layer);
    if (layer[3] >= 0.999) break;
  }
  return layers.reduceRight<Rgba>((under, layer) => compositeOver(layer, under), [252, 252, 247, 1]);
}

function isElementVisible(el: Element): boolean {
  if (el.closest('.sr-only, [hidden], [aria-hidden="true"]')) return false;
  const cs = getComputedStyle(el);
  if (cs.display === 'none' || cs.visibility === 'hidden' || parseFloat(cs.opacity) === 0) return false;
  const rect = el.getBoundingClientRect();
  if (rect.width <= 0.5 || rect.height <= 0.5) return false;
  return !(rect.width <= 2 && rect.height <= 2 && cs.overflow === 'hidden');
}

/** A closed <details> keeps its contents' size in the layout, though nothing of it is on screen. */
function isFoldedAway(el: Element): boolean {
  const fold = el.closest('details:not([open])');
  return Boolean(fold && el.closest('summary')?.parentElement !== fold);
}

function isNearAny(value: number, allowed: number[], tolerance: number): boolean {
  return allowed.some((a) => Math.abs(value - a) <= tolerance);
}

function hasDirectText(el: Element): boolean {
  return Array.from(el.childNodes).some((n) => n.nodeType === 3 && (n.textContent || '').trim().length > 0);
}

function auditRadii(el: Element, cs: CSSStyleDeclaration, report: Report): void {
  const corners = [cs.borderTopLeftRadius, cs.borderTopRightRadius, cs.borderBottomLeftRadius, cs.borderBottomRightRadius];
  const bad = corners.map(parseFloat).filter((r) => Number.isFinite(r) && !isNearAny(r, [0, 4, 6, 10], 0.6));
  if (bad.length > 0) report('radius-off-scale', `${Math.round(bad[0] * 10) / 10}px ${describeElement(el)}`);
}

function auditText(el: Element, cs: CSSStyleDeclaration, isSvgText: boolean, state: TextAuditState): void {
  const { report } = state;
  const size = Math.round(parseFloat(cs.fontSize) * 10) / 10;
  if (Number.isFinite(size)) {
    state.fontSizes.add(Math.round(size));
    if (size < 11.9) report('text-under-12px', `${size}px ${describeElement(el)}`);
    // 56px is the homepage headline only (VIS-09)
    const isHero = isNearAny(size, [56], 0.5) && el.closest('h1') !== null;
    if (!isHero && !isNearAny(size, [12, 14, 16, 18, 22, 28, 36], 0.5)) report('font-size-off-scale', `${size}px ${describeElement(el)}`);
  }
  const colorText = isSvgText ? cs.fill : cs.color;
  if (isSvgText && colorText === 'none') return;
  const fg = parseRgba(colorText);
  if (!fg) {
    report('unreadable-color', `text ${colorText || '(empty)'} on ${describeElement(el)}`);
    return;
  }
  if (fg[3] <= 0.01) return;
  const bg = backgroundBehind(isSvgText ? el.closest('svg') || el : el, report);
  if (!bg) return;
  const painted = compositeOver(fg, bg);
  const hex = rgbToHex(painted);
  state.textColors.add(hex);
  if (!state.allowed.has(hex)) report('text-color-off-palette', `${hex} on ${describeElement(el)}`);
  const isLarge = size >= 24 || (size >= 18.67 && (parseInt(cs.fontWeight, 10) || 400) >= 700);
  const ratio = contrastBetween(painted, bg);
  if (ratio < (isLarge ? 3 : 4.5) - 0.05) {
    report('low-contrast', `${hex} on ${rgbToHex(bg)} (${ratio.toFixed(2)}:1) ${describeElement(el)}`);
  }
}

/** Words of ordinary text that are split over two lines; codes may wrap anywhere. */
function auditWordBreaks(el: Element, cs: CSSStyleDeclaration, report: Report): void {
  if (el.closest('.civic-id-wrap, code, pre')) return;
  if (el.getBoundingClientRect().height <= (parseFloat(cs.fontSize) || 14) * 1.55) return;
  for (const node of Array.from(el.childNodes)) {
    if (node.nodeType !== 3) continue;
    for (const word of (node.textContent || '').matchAll(/[A-Za-z]{4,}/g)) {
      const range = document.createRange();
      range.setStart(node, word.index);
      range.setEnd(node, word.index + word[0].length);
      const rects = Array.from(range.getClientRects()).filter((r) => r.width > 0.5 && r.height > 0.5);
      if (rects.some((r) => Math.abs(r.top - rects[0].top) > 4)) report('mid-word-break', `${word[0]} in ${describeElement(el)}`);
    }
  }
}

/** Numbers must never be cut off (Amendment A2). */
function auditTruncatedNumber(el: Element, cs: CSSStyleDeclaration, report: Report): void {
  const text = (el.textContent || '').replace(/\s+/g, ' ').trim();
  if (!/^[\s$€£+-]*\d[\d,.\s]*(?:%|T|B|M|K|k|m|b|x|d|yr|yrs|days)?$/.test(text)) return;
  const isCut = cs.textOverflow === 'ellipsis' || cs.overflowX === 'hidden' || cs.overflowX === 'clip';
  if (isCut && el.scrollWidth > el.clientWidth + 1) {
    report('truncated-number', `${el.scrollWidth}>${el.clientWidth} "${text}"`);
  }
}

function auditControl(el: Element, cs: CSSStyleDeclaration, accentHex: string, primary: string[], report: Report): void {
  const tag = el.tagName.toLowerCase();
  const role = el.getAttribute('role');
  const isControl = ['button', 'input', 'select', 'textarea', 'summary', 'a'].includes(tag) || role === 'button' || role === 'tab';
  if (!isControl) return;
  const rect = el.getBoundingClientRect();
  const size = `${Math.round(rect.width)}x${Math.round(rect.height)} ${describeElement(el)}`;
  const isInlineLink = tag === 'a' && cs.display === 'inline' && Boolean(el.closest('p, li, td, dd, figcaption'));
  if (!isInlineLink) {
    if (rect.height < 23.5 || rect.width < 23.5) report('target-under-24px', size);
    if (window.innerWidth <= 420 && rect.height < 43.5) report('phone-control-under-44px', size);
  }
  if (cs.textOverflow !== 'ellipsis' && cs.overflowX === 'hidden' && el.scrollWidth > el.clientWidth + 2) {
    report('clipped-control', `${el.scrollWidth}>${el.clientWidth} ${describeElement(el)}`);
  }
  const isToggle = el.hasAttribute('aria-pressed') || el.hasAttribute('aria-selected');
  const fill = parseRgba(cs.backgroundColor);
  const isAccent = Boolean(fill && fill[3] >= 0.9 && rgbToHex(fill) === accentHex);
  if (el.getAttribute('data-primary-action') === 'true' || (isAccent && !isToggle)) primary.push(describeElement(el));
}

/** Table rows on wide screens and record cards on phones must stay scannable. */
function auditRowHeights(report: Report): void {
  const isPhone = window.innerWidth <= 420;
  const limit = isPhone ? 400.5 : 260.5;
  for (const row of Array.from(document.querySelectorAll(isPhone ? '[data-phone-record]' : 'tbody tr'))) {
    const height = row.getBoundingClientRect().height;
    if (isElementVisible(row) && height > limit) report('oversized-row', `${Math.round(height)}px ${describeElement(row)}`);
  }
}

/** A reader must meet the same rows once: as a table or as phone cards (Amendment 5). */
function auditDoubleTables(report: Report): void {
  for (const box of Array.from(document.querySelectorAll('section, article, main'))) {
    const tables = Array.from(box.querySelectorAll(':scope > div table, :scope > table'));
    const cards = Array.from(box.querySelectorAll('[data-phone-record]'));
    if (tables.some((table) => isElementVisible(table) && !isFoldedAway(table)) && cards.some(isElementVisible)) report('table-shown-twice', describeElement(box));
  }
}

function auditControlRows(report: Report): void {
  for (const row of Array.from(document.querySelectorAll('[data-control-row="true"]'))) {
    if (!isElementVisible(row)) continue;
    const lines: Array<{ top: number; items: Element[] }> = [];
    for (const control of Array.from(row.querySelectorAll('button, a, input, select'))) {
      if (!isElementVisible(control)) continue;
      if (control.tagName === 'A' && getComputedStyle(control).display === 'inline') continue;
      const { top } = control.getBoundingClientRect();
      const line = lines.find((l) => Math.abs(l.top - top) < 12);
      if (line) line.items.push(control);
      else lines.push({ top, items: [control] });
    }
    for (const { items } of lines) {
      const heights = items.map((el) => el.getBoundingClientRect().height);
      if (Math.max(...heights) - Math.min(...heights) > 2.5) {
        report('mismatched-control-row', items.map((el, i) => `${Math.round(heights[i])}px ${describeElement(el)}`).join(' vs '));
      }
    }
  }
}

function auditChartText(report: Report): void {
  for (const svg of Array.from(document.querySelectorAll('svg'))) {
    if (!isElementVisible(svg)) continue;
    const boxes = Array.from(svg.querySelectorAll('text'))
      .filter((t) => (t.textContent || '').trim().length > 0 && isElementVisible(t))
      .map((t) => ({ text: (t.textContent || '').trim(), rect: t.getBoundingClientRect() }));
    boxes.forEach((a, i) => {
      for (const b of boxes.slice(i + 1)) {
        const x = Math.min(a.rect.right, b.rect.right) - Math.max(a.rect.left, b.rect.left);
        const y = Math.min(a.rect.bottom, b.rect.bottom) - Math.max(a.rect.top, b.rect.top);
        if (x > 1.5 && y > 1.5) report('overlapping-chart-text', `"${a.text}" overlaps "${b.text}"`);
      }
    });
  }
}

export function auditPageVisuals(cfg: VisualAuditConfig): PageVisualAudit {
  const issues = new Map<VisualIssueKind, VisualIssue>();
  const report: Report = (kind, sample) => {
    const issue = issues.get(kind) ?? { kind, count: 0, samples: [] };
    issue.count += 1;
    if (issue.samples.length < 8 && !issue.samples.includes(sample)) issue.samples.push(sample);
    issues.set(kind, issue);
  };
  const state: TextAuditState = {
    allowed: new Set(cfg.allowedColors.map((c) => c.toLowerCase())),
    fontSizes: new Set(),
    textColors: new Set(),
    report,
  };
  const primaryButtons: string[] = [];

  for (const el of Array.from(document.querySelectorAll('body *'))) {
    if (!isElementVisible(el)) continue;
    const cs = getComputedStyle(el);
    const tag = el.tagName.toLowerCase();
    if (el instanceof SVGElement) {
      if ((tag === 'text' || tag === 'tspan') && (el.textContent || '').trim()) auditText(el, cs, true, state);
      continue;
    }
    auditRadii(el, cs, report);
    auditControl(el, cs, cfg.accentHex.toLowerCase(), primaryButtons, report);
    // A short heading on one line is narrow by itself; one that wraps this early had no room.
    const box = el.getBoundingClientRect();
    if ((tag === 'h2' || tag === 'h3') && box.width < 140 && box.height > parseFloat(cs.fontSize) * 2) {
      report('crushed-heading', `${Math.round(box.width)}px ${describeElement(el)}`);
    }
    if (!hasDirectText(el)) continue;
    auditText(el, cs, false, state);
    auditWordBreaks(el, cs, report);
    auditTruncatedNumber(el, cs, report);
  }
  primaryButtons.slice(1).forEach((button) => report('extra-primary-button', button));
  auditRowHeights(report);
  auditDoubleTables(report);
  auditControlRows(report);
  auditChartText(report);

  const root = document.documentElement;
  if (root.scrollWidth - window.innerWidth > 1) report('sideways-scroll', `${root.scrollWidth}px page in a ${window.innerWidth}px window`);
  return {
    route: location.hash || '#/',
    scrollHeight: root.scrollHeight,
    issues: Array.from(issues.values()),
    fontSizesSeen: Array.from(state.fontSizes).sort((a, b) => a - b),
    textColorsSeen: Array.from(state.textColors).sort(),
  };
}

/** Everything `auditPageVisuals` calls. A missing name fails the test that runs the text. */
const PAGE_FUNCTIONS = [
  parseRgba, rgbToHex, compositeOver, luminanceOf, contrastBetween, describeElement, backgroundBehind,
  isElementVisible, isFoldedAway, isNearAny, hasDirectText, auditRadii, auditText, auditWordBreaks, auditTruncatedNumber,
  auditControl, auditRowHeights, auditDoubleTables, auditControlRows, auditChartText, auditPageVisuals,
];

/** Text that runs the audit in the page. `__name` is a helper the TypeScript loader adds. */
export function visualAuditSource(cfg: VisualAuditConfig): string {
  const functions = PAGE_FUNCTIONS.map((fn) => fn.toString()).join('\n');
  return `(() => { const __name = (value) => value; ${functions}\nreturn auditPageVisuals(${JSON.stringify(cfg)}); })()`;
}
