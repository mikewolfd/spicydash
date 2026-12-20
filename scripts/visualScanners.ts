/**
 * CL-VIS-1 Static Visual Standards Scanners (wired into `scripts/check-standards.ts`).
 *
 * Enforces zero-allowlist visual discipline across `src/`:
 *   - No hardcoded hex / rgb / hsl / Tailwind raw palette colors outside `src/index.css`
 *   - No legacy pre-CL-VIS-1 utility classes (`text-forest`, `text-muted`, etc.)
 *   - No Tailwind arbitrary bracket utilities (`text-[11px]`, `bg-[#...]`, `min-h-[44px]`)
 *   - No visual inline `style={{ ... }}` props on JSX elements
 *   - No font sizes outside the 7-step scale, no SVG fontSize outside {12, 14}
 *   - No `uppercase`, `tracking-wide|wider|widest`, or `text-transform: uppercase`
 *   - No banned corner radii (`rounded-full`, `rounded-xs`, bare `rounded`, `rounded-xl|2xl|3xl`)
 *   - No banned shadows (`shadow-md|lg|xl|2xl`), gradients, backdrop-blur, or opacity-slashed text
 *   - No global `overflow-wrap: anywhere` outside `.civic-id-wrap` in CSS
 *   - Automated WCAG 2.1 AA contrast verification of `src/index.css` semantic tokens
 */
import fs from 'node:fs';
import path from 'node:path';
import type { ViolationItem } from './standardsScanners.ts';

const HEX_LITERAL_RE =
  /(?:['"`(\s:=,\[]|^)(#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8}))(?=['"`)\s;,\]\/]|$)/g;
const COLOR_FN_RE = /\b(?:rgba?|hsla?|oklch|oklab)\s*\(/g;
const RAW_TW_PALETTE_RE =
  /\b(?:bg|text|border|ring|fill|stroke|divide|outline|decoration|accent|from|via|to)-(?:slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose)-\d{2,3}\b/g;
const RAW_WHITE_BLACK_RE = /\b(?:bg|text|border)-(?:white|black)\b/g;
const LEGACY_TOKEN_RE =
  /\b(?:text-forest|bg-forest|border-forest|text-muted|border-input-border|bg-sage-tint|bg-sage-soft|border-sage-soft)\b/g;

const ARBITRARY_TW_RE =
  /(?:^|[\s'"`])(?:[a-z0-9-]+:)*(?:p|px|py|pt|pb|pl|pr|m|mx|my|mt|mb|ml|mr|w|h|min-w|max-w|min-h|max-h|text|bg|border|border-[trblxy]|rounded|gap|gap-[xy]|top|bottom|left|right|inset|leading|tracking|grid-cols|shadow|ring|outline|outline-offset|backdrop-blur|z|space-[xy]|divide)-\[[^\]]+\]/g;

const INLINE_VISUAL_STYLE_RE =
  /style=\{\{[^}]*\b(?:color|background|backgroundColor|borderColor|borderTopColor|borderLeftColor|borderRightColor|borderBottomColor|fontSize|borderRadius|boxShadow|backgroundImage)\s*:/g;

const BANNED_FONT_CLASS_RE = /\btext-(?:4xl|5xl|6xl|7xl|8xl|9xl)\b/g;
const SVG_FONT_SIZE_RE = /\bfontSize=(?:\{\s*(\d+(?:\.\d+)?)\s*\}|["'](\d+(?:\.\d+)?)["'])/g;
const UPPERCASE_RE = /\b(?:uppercase|tracking-wide|tracking-wider|tracking-widest)\b/g;
const BANNED_RADIUS_RE = /\brounded-(?:full|xs|xl|2xl|3xl)\b/g;
const BARE_ROUNDED_RE = /(?:className\s*=\s*(?:["'`][^"'`]*|{\s*`[^`]*)?)(?:^|[\s'"`])rounded(?=[\s'"`]|$)/g;
const BANNED_SHADOW_RE = /\bshadow-(?:md|lg|xl|2xl)\b/g;
const GRADIENT_OR_BLUR_RE =
  /\b(?:bg-gradient-[a-z-]+|bg-linear-[a-z-]+|linear-gradient|radial-gradient|backdrop-blur(?:-[a-z0-9-]+)?)\b/g;
const OPACITY_TEXT_RE = /\btext-[a-z][a-z0-9-]*\/\d+\b/g;

function stripLineComments(line: string): string {
  const idx = line.indexOf('//');
  if (idx === -1) return line;
  // Preserve URLs like https:// inside strings
  if (idx > 0 && line[idx - 1] === ':') return line;
  return line.slice(0, idx);
}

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

export function findVisualStandardViolations(
  relPath: string,
  content: string
): ViolationItem[] {
  if (!isVisualScanTarget(relPath)) return [];
  const out: ViolationItem[] = [];
  const lines = content.split('\n');
  const classTarget = isClassBearingFile(relPath);

  let inBlockComment = false;
  for (let i = 0; i < lines.length; i++) {
    let raw = lines[i];
    if (inBlockComment) {
      const end = raw.indexOf('*/');
      if (end === -1) continue;
      raw = raw.slice(end + 2);
      inBlockComment = false;
    }
    while (raw.includes('/*')) {
      const start = raw.indexOf('/*');
      const end = raw.indexOf('*/', start + 2);
      if (end === -1) {
        raw = raw.slice(0, start);
        inBlockComment = true;
        break;
      }
      raw = raw.slice(0, start) + raw.slice(end + 2);
    }
    const line = stripLineComments(raw);
    const lineNo = i + 1;

    HEX_LITERAL_RE.lastIndex = 0;
    let m: RegExpExecArray | null;
    while ((m = HEX_LITERAL_RE.exec(line)) !== null) {
      out.push({
        rule: 'vis-no-raw-colors',
        file: relPath,
        line: lineNo,
        detail: `Hardcoded hex color "${m[1]}" outside src/index.css`,
      });
    }

    COLOR_FN_RE.lastIndex = 0;
    while ((m = COLOR_FN_RE.exec(line)) !== null) {
      out.push({
        rule: 'vis-no-raw-colors',
        file: relPath,
        line: lineNo,
        detail: `Raw CSS color function "${m[0].trim()}" outside src/index.css`,
      });
    }

    if (classTarget) {
      RAW_TW_PALETTE_RE.lastIndex = 0;
      while ((m = RAW_TW_PALETTE_RE.exec(line)) !== null) {
        out.push({
          rule: 'vis-no-raw-colors',
          file: relPath,
          line: lineNo,
          detail: `Raw Tailwind palette utility "${m[0]}" — use CL-VIS-1 semantic tokens`,
        });
      }

      RAW_WHITE_BLACK_RE.lastIndex = 0;
      while ((m = RAW_WHITE_BLACK_RE.exec(line)) !== null) {
        out.push({
          rule: 'vis-no-raw-colors',
          file: relPath,
          line: lineNo,
          detail: `Raw "${m[0]}" utility — use semantic tokens (bg-card, text-inverse, text-ink)`,
        });
      }

      LEGACY_TOKEN_RE.lastIndex = 0;
      while ((m = LEGACY_TOKEN_RE.exec(line)) !== null) {
        out.push({
          rule: 'vis-no-raw-colors',
          file: relPath,
          line: lineNo,
          detail: `Removed legacy token "${m[0]}" — migrate to CL-VIS-1 tokens`,
        });
      }

      ARBITRARY_TW_RE.lastIndex = 0;
      while ((m = ARBITRARY_TW_RE.exec(line)) !== null) {
        out.push({
          rule: 'vis-no-arbitrary-tailwind',
          file: relPath,
          line: lineNo,
          detail: `Arbitrary Tailwind bracket utility "${m[0].trim()}" is banned by CL-VIS-1`,
        });
      }

      BANNED_FONT_CLASS_RE.lastIndex = 0;
      while ((m = BANNED_FONT_CLASS_RE.exec(line)) !== null) {
        out.push({
          rule: 'vis-typography-scale',
          file: relPath,
          line: lineNo,
          detail: `Font size "${m[0]}" exceeds the CL-VIS-1 7-step type scale (max text-3xl)`,
        });
      }

      SVG_FONT_SIZE_RE.lastIndex = 0;
      while ((m = SVG_FONT_SIZE_RE.exec(line)) !== null) {
        const val = Number(m[1] ?? m[2]);
        if (val !== 12 && val !== 14) {
          out.push({
            rule: 'vis-typography-scale',
            file: relPath,
            line: lineNo,
            detail: `SVG fontSize=${val} is outside allowed CL-VIS-1 chart sizes {12, 14}`,
          });
        }
      }

      UPPERCASE_RE.lastIndex = 0;
      while ((m = UPPERCASE_RE.exec(line)) !== null) {
        // Ignore prose/identifier words unless inside className / string literals
        if (
          /className|['"`][^'"`]*\b(?:uppercase|tracking-wide|tracking-wider|tracking-widest)\b/.test(
            line
          )
        ) {
          out.push({
            rule: 'vis-no-uppercase',
            file: relPath,
            line: lineNo,
            detail: `Banned "${m[0]}" typography class (CL-VIS-1 Amendment 2 requires sentence case)`,
          });
        }
      }

      BANNED_RADIUS_RE.lastIndex = 0;
      while ((m = BANNED_RADIUS_RE.exec(line)) !== null) {
        out.push({
          rule: 'vis-radius-and-effects',
          file: relPath,
          line: lineNo,
          detail: `Banned corner radius "${m[0]}" (allowed: rounded-none, rounded-sm, rounded-md, rounded-lg)`,
        });
      }

      if (
        /(?:className|CLASS|CLASSES)/.test(line) ||
        /\b(?:border|bg-|px-|py-|p-|h-|w-)/.test(line)
      ) {
        BARE_ROUNDED_RE.lastIndex = 0;
        if (BARE_ROUNDED_RE.test(line)) {
          out.push({
            rule: 'vis-radius-and-effects',
            file: relPath,
            line: lineNo,
            detail:
              'Bare "rounded" class is banned — specify rounded-sm (4px), rounded-md (6px), or rounded-lg (10px)',
          });
        }
      }

      BANNED_SHADOW_RE.lastIndex = 0;
      while ((m = BANNED_SHADOW_RE.exec(line)) !== null) {
        out.push({
          rule: 'vis-radius-and-effects',
          file: relPath,
          line: lineNo,
          detail: `Banned elevation shadow "${m[0]}" (max shadow-sm for modal/drawer only)`,
        });
      }

      GRADIENT_OR_BLUR_RE.lastIndex = 0;
      while ((m = GRADIENT_OR_BLUR_RE.exec(line)) !== null) {
        out.push({
          rule: 'vis-radius-and-effects',
          file: relPath,
          line: lineNo,
          detail: `Banned decorative effect "${m[0]}"`,
        });
      }

      OPACITY_TEXT_RE.lastIndex = 0;
      while ((m = OPACITY_TEXT_RE.exec(line)) !== null) {
        out.push({
          rule: 'vis-radius-and-effects',
          file: relPath,
          line: lineNo,
          detail: `Opacity-slashed text color "${m[0]}" is banned (use solid WCAG AA text tokens)`,
        });
      }
    }
  }

  // Multi-line check for inline visual style={{ ... }} in JSX
  if (relPath.endsWith('.tsx')) {
    INLINE_VISUAL_STYLE_RE.lastIndex = 0;
    let m: RegExpExecArray | null;
    while ((m = INLINE_VISUAL_STYLE_RE.exec(content)) !== null) {
      const lineNo = content.slice(0, m.index).split('\n').length;
      out.push({
        rule: 'vis-no-inline-style',
        file: relPath,
        line: lineNo,
        detail: `Inline visual style prop "${m[0].slice(0, 60).replace(/\s+/g, ' ')}" is banned — use semantic Tailwind classes or SVG attributes`,
      });
    }
  }

  return out;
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
  }

  // 2. Verify all required CL-VIS-1 WCAG AA contrast pairs
  const tokens = parseCssColorTokens(content);
  if (tokens.size > 0) {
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
