/**
 * CL-VIS-1 Static Visual Standards Scanners (wired into `scripts/check-standards.ts`).
 *
 * Enforces zero-allowlist visual discipline across `src/`:
 *   - No hardcoded hex / rgb / hsl / Tailwind raw palette colors outside `src/index.css`
 *   - No legacy pre-CL-VIS-1 utility classes (`text-forest`, `text-muted`, etc.)
 *   - No Tailwind arbitrary bracket utilities (`text-[11px]`, `size-[13px]`, `w-(--x)`)
 *   - No visual inline styles on JSX elements, written in place or held in a variable
 *   - No font sizes outside the 7-step scale, no SVG fontSize outside {12, 14}
 *   - No `uppercase`, `tracking-wide|wider|widest`, or `text-transform: uppercase`
 *   - No banned corner radii (`rounded-full`, `rounded-xs`, bare `rounded`, `rounded-xl|2xl|3xl`)
 *   - No banned shadows (`shadow-md|lg|xl|2xl`), gradients, backdrop-blur, or opacity-slashed text
 *   - No global `overflow-wrap: anywhere` outside `.civic-id-wrap` in CSS
 *   - Automated WCAG 2.1 AA contrast verification of `src/index.css` semantic tokens
 */
import fs from 'node:fs';
import path from 'node:path';
import {
  blankComments,
  findNodes,
  identifierName,
  lineNumberAt,
  nodeField,
  nodeList,
  parseSource,
  resolveLocalValue,
  stringValue,
  unwrapExpression,
  type AstNode,
  type ParsedSource,
} from './astShared.ts';
import type { ViolationItem } from './standardsScanners.ts';

const HEX_LITERAL_RE =
  /(?:['"`(\s:=,\[]|^)(#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8}))(?=['"`)\s;,\]\/]|$)/g;
const COLOR_FN_RE = /\b(?:rgba?|hsla?|oklch|oklab)\s*\(/g;
const RAW_TW_PALETTE_RE =
  /\b(?:bg|text|border|ring|fill|stroke|divide|outline|decoration|accent|from|via|to)-(?:slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose)-\d{2,3}\b/g;
const RAW_WHITE_BLACK_RE = /\b(?:bg|text|border)-(?:white|black)\b/g;
const LEGACY_TOKEN_RE =
  /\b(?:text-forest|bg-forest|border-forest|text-muted|border-input-border|bg-sage-tint|bg-sage-soft|border-sage-soft)\b/g;

/**
 * Any utility with a value in brackets or a CSS variable in parentheses:
 * `w-[13px]`, `-mt-[3px]`, `md:size-[2rem]`, `w-(--x)`, `[color:red]`. A bracket that
 * is followed by a colon is a variant (`data-[state=open]:block`), not a value.
 */
const ARBITRARY_TW_RE =
  /(?<=^|[\s'"`:!])-?(?:[a-z][a-z0-9]*(?:-[a-z0-9]+)*-(?:\[[^\]\s]+\]|\(--[^)\s]+\))|\[[a-z-]+:[^\]\s]+\])(?!:)(?=[\s'"`/!]|$)/g;

const VISUAL_STYLE_KEY_RE =
  /^(?:color|background(?:Color|Image)?|border(?:Top|Left|Right|Bottom)?Color|fontSize|borderRadius|boxShadow)$/;

const BANNED_FONT_CLASS_RE = /\btext-(?:4xl|5xl|6xl|7xl|8xl|9xl)\b/g;
const HERO_FONT_CLASS_RE = /\btext-hero\b/g;
const HERO_FONT_FILE = 'src/components/home/HomeHeroSection.tsx';
const SVG_FONT_SIZE_RE = /\bfontSize=(?:\{\s*(\d+(?:\.\d+)?)\s*\}|["'](\d+(?:\.\d+)?)["'])/g;
const UPPERCASE_RE = /\b(?:uppercase|tracking-wide|tracking-wider|tracking-widest)\b/g;
const BANNED_RADIUS_RE = /\brounded-(?:full|xs|xl|2xl|3xl)\b/g;
const BARE_ROUNDED_RE = /(?:className\s*=\s*(?:["'`][^"'`]*|{\s*`[^`]*)?)(?:^|[\s'"`])rounded(?=[\s'"`]|$)/g;
const BANNED_SHADOW_RE = /\bshadow-(?:md|lg|xl|2xl)\b/g;
/** Gradients in any spelling, their colour stops (`from-accent`, `via-tint`, `to-transparent`), and backdrop blur. */
const GRADIENT_OR_BLUR_RE =
  /\b(?:bg-(?:gradient|linear|radial|conic)(?:-[a-z0-9-]+)?|(?:linear|radial|conic)-gradient|(?:from|via|to)-(?:paper|card|subtle|tint|ink|inverse|link|accent|line|code|ok|warn|err|info|chart|transparent|current|white|black)(?:-[a-z0-9]+)*|backdrop-blur(?:-[a-z0-9-]+)?)(?![\w-])/g;
const OPACITY_TEXT_RE = /\btext-[a-z][a-z0-9-]*\/\d+\b/g;

function isVisualScanTarget(relPath: string): boolean {
  if (!relPath.startsWith('src/')) return false;
  if (relPath === 'src/index.css') return false;
  return relPath.endsWith('.ts') || relPath.endsWith('.tsx');
}

function isClassBearingFile(relPath: string): boolean {
  return (
    relPath.endsWith('.tsx') ||
    relPath.startsWith('src/components/') ||
    relPath === 'src/App.tsx'
  );
}

interface LinePattern {
  rule: string;
  re: RegExp;
  detail: (match: RegExpMatchArray) => string;
  /** Skips matches that are not a problem on this line. */
  accept?: (match: RegExpMatchArray, line: string) => boolean;
}

/** Colours are banned in every source file. */
const COLOR_PATTERNS: LinePattern[] = [
  { rule: 'vis-no-raw-colors', re: HEX_LITERAL_RE, detail: (m) => `Hardcoded hex color "${m[1]}" outside src/index.css` },
  { rule: 'vis-no-raw-colors', re: COLOR_FN_RE, detail: (m) => `Raw CSS color function "${m[0].trim()}" outside src/index.css` },
];

/** Class names are banned in files that render. */
const CLASS_PATTERNS: LinePattern[] = [
  { rule: 'vis-no-raw-colors', re: RAW_TW_PALETTE_RE, detail: (m) => `Raw Tailwind palette utility "${m[0]}" — use CL-VIS-1 semantic tokens` },
  { rule: 'vis-no-raw-colors', re: RAW_WHITE_BLACK_RE, detail: (m) => `Raw "${m[0]}" utility — use semantic tokens (bg-card, text-inverse, text-ink)` },
  { rule: 'vis-no-raw-colors', re: LEGACY_TOKEN_RE, detail: (m) => `Removed legacy token "${m[0]}" — migrate to CL-VIS-1 tokens` },
  { rule: 'vis-no-arbitrary-tailwind', re: ARBITRARY_TW_RE, detail: (m) => `Arbitrary Tailwind utility "${m[0].trim()}" is banned by CL-VIS-1` },
  { rule: 'vis-typography-scale', re: BANNED_FONT_CLASS_RE, detail: (m) => `Font size "${m[0]}" exceeds the CL-VIS-1 7-step type scale (max text-3xl)` },
  {
    rule: 'vis-typography-scale',
    re: SVG_FONT_SIZE_RE,
    accept: (m) => ![12, 14].includes(Number(m[1] ?? m[2])),
    detail: (m) => `SVG fontSize=${m[1] ?? m[2]} is outside allowed CL-VIS-1 chart sizes {12, 14}`,
  },
  {
    rule: 'vis-no-uppercase',
    re: UPPERCASE_RE,
    // Prose and identifiers may use the word; class names and string literals may not.
    accept: (_m, line) => /className|['"`][^'"`]*\b(?:uppercase|tracking-wide|tracking-wider|tracking-widest)\b/.test(line),
    detail: (m) => `Banned "${m[0]}" typography class (CL-VIS-1 Amendment 2 requires sentence case)`,
  },
  { rule: 'vis-radius-and-effects', re: BANNED_RADIUS_RE, detail: (m) => `Banned corner radius "${m[0]}" (allowed: rounded-none, rounded-sm, rounded-md, rounded-lg)` },
  {
    rule: 'vis-radius-and-effects',
    re: BARE_ROUNDED_RE,
    accept: (_m, line) => /className|CLASS|\b(?:border|bg-|px-|py-|p-|h-|w-)/.test(line),
    detail: () => 'Bare "rounded" class is banned — specify rounded-sm (4px), rounded-md (6px), or rounded-lg (10px)',
  },
  { rule: 'vis-radius-and-effects', re: BANNED_SHADOW_RE, detail: (m) => `Banned elevation shadow "${m[0]}" (max shadow-sm for modal/drawer only)` },
  { rule: 'vis-radius-and-effects', re: GRADIENT_OR_BLUR_RE, detail: (m) => `Banned decorative effect "${m[0]}"` },
  { rule: 'vis-radius-and-effects', re: OPACITY_TEXT_RE, detail: (m) => `Opacity-slashed text color "${m[0]}" is banned (use solid WCAG AA text tokens)` },
];

/** The homepage headline size is allowed in its own file only. */
const HERO_FONT_PATTERN: LinePattern = {
  rule: 'vis-typography-scale',
  re: HERO_FONT_CLASS_RE,
  detail: () => `"text-hero" is for the homepage headline only (${HERO_FONT_FILE})`,
};

/** Why a `style` object breaks the rule: a banned key, or a value nobody can check here. */
function styleObjectProblem(parsed: ParsedSource, value: AstNode | null, depth = 0): string | null {
  const target = unwrapExpression(value);
  if (!target || depth > 4) return 'cannot be checked';
  if (target.type === 'ObjectExpression') {
    for (const prop of nodeList(target, 'properties')) {
      if (prop.type === 'SpreadElement') {
        const inner = styleObjectProblem(parsed, nodeField(prop, 'argument'), depth + 1);
        if (inner) return inner;
        continue;
      }
      const key = identifierName(nodeField(prop, 'key')) ?? stringValue(nodeField(prop, 'key')) ?? '';
      if (VISUAL_STYLE_KEY_RE.test(key)) return `sets "${key}"`;
    }
    return null;
  }
  if (target.type === 'ConditionalExpression') {
    return (
      styleObjectProblem(parsed, nodeField(target, 'consequent'), depth + 1) ??
      styleObjectProblem(parsed, nodeField(target, 'alternate'), depth + 1)
    );
  }
  const name = identifierName(target);
  if (name === 'undefined') return null;
  const declared = name ? resolveLocalValue(parsed, name, target) : null;
  return declared
    ? styleObjectProblem(parsed, declared, depth + 1)
    : `comes from "${parsed.code.slice(target.start, target.end).slice(0, 40)}", which this check cannot read`;
}

function findInlineStyleViolations(parsed: ParsedSource): ViolationItem[] {
  return findNodes(parsed.program, 'JSXAttribute').flatMap((attribute) => {
    if (identifierName(nodeField(attribute, 'name')) !== 'style') return [];
    const problem = styleObjectProblem(parsed, nodeField(nodeField(attribute, 'value'), 'expression'));
    if (!problem) return [];
    return [{
      rule: 'vis-no-inline-style',
      file: parsed.relPath,
      line: lineNumberAt(parsed.code, attribute.start),
      detail: `Inline style ${problem} — use semantic Tailwind classes or SVG attributes`,
    }];
  });
}

export function findVisualStandardViolations(relPath: string, content: string): ViolationItem[] {
  if (!isVisualScanTarget(relPath)) return [];
  const parsed = parseSource(relPath, content);
  const classPatterns = relPath === HERO_FONT_FILE ? CLASS_PATTERNS : [...CLASS_PATTERNS, HERO_FONT_PATTERN];
  const patterns = isClassBearingFile(relPath) ? [...COLOR_PATTERNS, ...classPatterns] : COLOR_PATTERNS;
  const out: ViolationItem[] = [];
  blankComments(parsed).split('\n').forEach((line, i) => {
    for (const pattern of patterns) {
      for (const match of line.matchAll(pattern.re)) {
        if (pattern.accept && !pattern.accept(match, line)) continue;
        out.push({ rule: pattern.rule, file: relPath, line: i + 1, detail: pattern.detail(match) });
      }
    }
  });
  return [...out, ...findInlineStyleViolations(parsed)];
}

function parseHexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace(/^#/, '');
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean;
  return [
    parseInt(full.slice(0, 2), 16),
    parseInt(full.slice(2, 4), 16),
    parseInt(full.slice(4, 6), 16),
  ];
}

export function computeContrastRatio(hexA: string, hexB: string): number {
  const lum = (hex: string): number => {
    const [r, g, b] = parseHexToRgb(hex).map((v) => {
      const s = v / 255;
      return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const l1 = lum(hexA);
  const l2 = lum(hexB);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}

export interface TokenContrastPair {
  fg: string;
  bg: string;
  minRatio: number;
  label: string;
}

export const REQUIRED_CONTRAST_PAIRS: TokenContrastPair[] = [
  // Normal text on primary surfaces (>= 4.5:1)
  { fg: '--color-ink', bg: '--color-paper', minRatio: 4.5, label: 'ink on paper' },
  { fg: '--color-ink', bg: '--color-card', minRatio: 4.5, label: 'ink on card' },
  { fg: '--color-ink', bg: '--color-subtle', minRatio: 4.5, label: 'ink on subtle' },
  { fg: '--color-ink', bg: '--color-tint', minRatio: 4.5, label: 'ink on tint' },
  { fg: '--color-ink-secondary', bg: '--color-paper', minRatio: 4.5, label: 'ink-secondary on paper' },
  { fg: '--color-ink-secondary', bg: '--color-card', minRatio: 4.5, label: 'ink-secondary on card' },
  { fg: '--color-ink-secondary', bg: '--color-subtle', minRatio: 4.5, label: 'ink-secondary on subtle' },
  { fg: '--color-ink-muted', bg: '--color-paper', minRatio: 4.5, label: 'ink-muted on paper' },
  { fg: '--color-ink-muted', bg: '--color-card', minRatio: 4.5, label: 'ink-muted on card' },
  { fg: '--color-ink-muted', bg: '--color-subtle', minRatio: 4.5, label: 'ink-muted on subtle' },
  { fg: '--color-ink-secondary', bg: '--color-tint', minRatio: 4.5, label: 'ink-secondary on tint' },
  { fg: '--color-ink-muted', bg: '--color-tint', minRatio: 4.5, label: 'ink-muted on tint' },
  { fg: '--color-link', bg: '--color-paper', minRatio: 4.5, label: 'link on paper' },
  { fg: '--color-link', bg: '--color-card', minRatio: 4.5, label: 'link on card' },
  { fg: '--color-link', bg: '--color-subtle', minRatio: 4.5, label: 'link on subtle' },
  { fg: '--color-link', bg: '--color-tint', minRatio: 4.5, label: 'link on tint' },
  { fg: '--color-inverse', bg: '--color-accent', minRatio: 4.5, label: 'inverse on accent' },
  { fg: '--color-inverse', bg: '--color-accent-hover', minRatio: 4.5, label: 'inverse on accent-hover' },
  { fg: '--color-inverse', bg: '--color-err-solid', minRatio: 4.5, label: 'inverse on err-solid' },
  { fg: '--color-code-ink', bg: '--color-code', minRatio: 4.5, label: 'code-ink on code' },
  // Status pairings (>= 4.5:1)
  { fg: '--color-ok-ink', bg: '--color-ok-bg', minRatio: 4.5, label: 'ok-ink on ok-bg' },
  { fg: '--color-warn-ink', bg: '--color-warn-bg', minRatio: 4.5, label: 'warn-ink on warn-bg' },
  { fg: '--color-err-ink', bg: '--color-err-bg', minRatio: 4.5, label: 'err-ink on err-bg' },
  { fg: '--color-info-ink', bg: '--color-info-bg', minRatio: 4.5, label: 'info-ink on info-bg' },
  // Non-text UI controls & chart series (>= 3.0:1)
  { fg: '--color-line-strong', bg: '--color-card', minRatio: 3.0, label: 'line-strong on card' },
  { fg: '--color-accent-line', bg: '--color-card', minRatio: 3.0, label: 'accent-line on card' },
  { fg: '--color-chart-1', bg: '--color-card', minRatio: 3.0, label: 'chart-1 on card' },
  { fg: '--color-chart-2', bg: '--color-card', minRatio: 3.0, label: 'chart-2 on card' },
  { fg: '--color-chart-3', bg: '--color-card', minRatio: 3.0, label: 'chart-3 on card' },
  { fg: '--color-chart-4', bg: '--color-card', minRatio: 3.0, label: 'chart-4 on card' },
  { fg: '--color-chart-5', bg: '--color-card', minRatio: 3.0, label: 'chart-5 on card' },
  { fg: '--color-chart-axis', bg: '--color-card', minRatio: 3.0, label: 'chart-axis on card' },
  { fg: '--color-line-strong', bg: '--color-paper', minRatio: 3.0, label: 'line-strong on paper' },
  { fg: '--color-chart-1', bg: '--color-paper', minRatio: 3.0, label: 'chart-1 on paper' },
  { fg: '--color-chart-2', bg: '--color-paper', minRatio: 3.0, label: 'chart-2 on paper' },
  { fg: '--color-chart-3', bg: '--color-paper', minRatio: 3.0, label: 'chart-3 on paper' },
  { fg: '--color-chart-4', bg: '--color-paper', minRatio: 3.0, label: 'chart-4 on paper' },
  { fg: '--color-chart-5', bg: '--color-paper', minRatio: 3.0, label: 'chart-5 on paper' },
  { fg: '--color-chart-axis', bg: '--color-paper', minRatio: 3.0, label: 'chart-axis on paper' },
  { fg: '--color-ok-line', bg: '--color-ok-bg', minRatio: 3.0, label: 'ok-line on ok-bg' },
  { fg: '--color-warn-line', bg: '--color-warn-bg', minRatio: 3.0, label: 'warn-line on warn-bg' },
  { fg: '--color-err-line', bg: '--color-err-bg', minRatio: 3.0, label: 'err-line on err-bg' },
  { fg: '--color-info-line', bg: '--color-info-bg', minRatio: 3.0, label: 'info-line on info-bg' },
];

export function parseCssColorTokens(cssContent: string): Map<string, string> {
  const tokens = new Map<string, string>();
  const re = /(--color-[a-z0-9-]+)\s*:\s*(#[0-9a-fA-F]{3,6})\s*;/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(cssContent)) !== null) {
    tokens.set(m[1], m[2].toLowerCase());
  }
  return tokens;
}

export function findCssTokenAndWrapViolations(root: string): ViolationItem[] {
  const cssPath = path.join(root, 'src', 'index.css');
  if (!fs.existsSync(cssPath)) return [];
  const content = fs.readFileSync(cssPath, 'utf8');
  const out: ViolationItem[] = [];

  // 1. Disallow overflow-wrap: anywhere outside .civic-id-wrap
  const lines = content.split('\n');
  let currentSelector = '';
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (line.includes('{')) {
      currentSelector = line.split('{')[0].trim();
    }
    if (/overflow-wrap\s*:\s*anywhere/i.test(line) && !currentSelector.includes('.civic-id-wrap')) {
      out.push({
        rule: 'vis-no-global-anywhere-wrap',
        file: 'src/index.css',
        line: i + 1,
        detail: `Global "overflow-wrap: anywhere" on "${currentSelector}" is banned — restrict to .civic-id-wrap`,
      });
    }
    if (/text-transform\s*:\s*uppercase/i.test(line)) {
      out.push({
        rule: 'vis-no-uppercase',
        file: 'src/index.css',
        line: i + 1,
        detail: 'CSS "text-transform: uppercase" is banned by CL-VIS-1 Amendment 2',
      });
    }
    const effect = line.match(/(?:linear|radial|conic)-gradient\(|backdrop-filter\s*:/i)?.[0];
    if (effect) {
      out.push({
        rule: 'vis-radius-and-effects',
        file: 'src/index.css',
        line: i + 1,
        detail: `Banned decorative effect "${effect}" in CSS`,
      });
    }
  }

  // 2. Verify all required CL-VIS-1 WCAG AA contrast pairs
  const tokens = parseCssColorTokens(content);
  // Colours written in another notation leave `tokens` without them, and then every pair is reported missing.
  if (/--color-[a-z]/.test(content)) {
    for (const pair of REQUIRED_CONTRAST_PAIRS) {
      const fgHex = tokens.get(pair.fg);
      const bgHex = tokens.get(pair.bg);
      if (!fgHex || !bgHex) {
        out.push({
          rule: 'vis-contrast-matrix',
          file: 'src/index.css',
          detail: `Missing semantic color token for contrast pair "${pair.label}" (${pair.fg} / ${pair.bg})`,
        });
        continue;
      }
      const ratio = computeContrastRatio(fgHex, bgHex);
      if (ratio < pair.minRatio) {
        out.push({
          rule: 'vis-contrast-matrix',
          file: 'src/index.css',
          detail: `Contrast pair "${pair.label}" (${fgHex} on ${bgHex}) is ${ratio.toFixed(2)}:1 (requires >= ${pair.minRatio}:1)`,
        });
      }
    }
  }

  return out;
}
