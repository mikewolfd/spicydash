/**
 * Browser-side DOM/CSS/SVG evaluator for the CL-VIS-1 visual gate (`scripts/check-visual.ts`).
 *
 * Returns a plain JS function body evaluated inside headless Chromium via `playwright-cli run-code`.
 * Kept in its own module so both scripts stay well below the CL-SPEC-1 size ceilings.
 */

export interface RouteAuditTarget {
  label: string;
  hash: string;
  isEpaProfile?: boolean;
}

export interface ViewportSpec {
  name: 'phone' | 'tablet' | 'desktop';
  width: number;
  height: number;
}

export interface PageAuditSummary {
  route: string;
  label: string;
  viewport: string;
  scrollWidth: number;
  innerWidth: number;
  scrollHeight: number;
  textUnder12Count: number;
  disallowedFontSizes: number[];
  disallowedTextColors: string[];
  disallowedRadii: number[];
  midWordBreakCount: number;
  midWordSamples: string[];
  horizontalOverflowPx: number;
  clippedControlCount: number;
  clippedSamples: string[];
  oversizedRowCount: number;
  oversizedRowSamples: string[];
  dualTableExposureCount: number;
  smallTargetCount: number;
  smallTargetSamples: string[];
  phoneSmallControlCount: number;
  phoneSmallControlSamples: string[];
  mismatchedControlRowCount: number;
  mismatchedControlRowSamples: string[];
  primaryButtonCount: number;
  primaryButtonSamples: string[];
  lowContrastCount: number;
  lowContrastSamples: string[];
  svgTextOverlapCount: number;
  svgTextOverlapSamples: string[];
  crushedHeadingCount: number;
  crushedHeadingSamples: string[];
  truncatedNumberCount: number;
  truncatedNumberSamples: string[];
  consoleErrors: string[];
  pageErrors: string[];
  fontSizesSeen: number[];
  textColorsSeen: string[];
}

const IN_PAGE_EVALUATOR_SOURCE = `function evaluatePageVisuals(cfg) {
  const ALLOWED_FONT_SIZES = [12, 14, 16, 18, 22, 28, 36];
  const ALLOWED_RADII = [0, 4, 6, 10];
  const ALLOWED_COLORS = new Set(cfg.allowedColors.map(c => c.toLowerCase()));
  const ACCENT_HEX = (cfg.accentHex || '#245c3a').toLowerCase();
  const isPhone = window.innerWidth <= 420;

  function parseRgba(str) {
    if (!str || str === 'transparent') return null;
    const m = str.match(/rgba?\\(\\s*([\\d.]+)[,\\s]+([\\d.]+)[,\\s]+([\\d.]+)(?:[,/\\s]+([\\d.]+))?\\s*\\)/i);
    if (!m) return null;
    return [Number(m[1]), Number(m[2]), Number(m[3]), m[4] === undefined ? 1 : Number(m[4])];
  }

  function rgbToHex(r, g, b) {
    const h = n => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, '0');
    return '#' + h(r) + h(g) + h(b);
  }

  function composite(fg, bg) {
    const a = fg[3];
    if (a >= 0.999) return [fg[0], fg[1], fg[2], 1];
    return [
      fg[0] * a + bg[0] * (1 - a),
      fg[1] * a + bg[1] * (1 - a),
      fg[2] * a + bg[2] * (1 - a),
      1,
    ];
  }

  function luminance(rgb) {
    const c = [rgb[0], rgb[1], rgb[2]].map(v => {
      const s = v / 255;
      return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
    });
    return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
  }

  function contrastRatio(rgbA, rgbB) {
    const l1 = luminance(rgbA);
    const l2 = luminance(rgbB);
    return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
  }

  function effectiveBg(el) {
    const layers = [];
    let cur = el;
    while (cur && cur.nodeType === 1) {
      const cs = getComputedStyle(cur);
      const rgba = parseRgba(cs.backgroundColor);
      if (rgba && rgba[3] > 0.001) {
        layers.push(rgba);
        if (rgba[3] >= 0.999) break;
      }
      cur = cur.parentElement;
    }
    let acc = [252, 252, 247, 1];
    for (let i = layers.length - 1; i >= 0; i--) {
      acc = composite(layers[i], acc);
    }
    return acc;
  }

  function isVisible(el) {
    if (!el || el.nodeType !== 1) return false;
    if (el.closest('.sr-only, [hidden], [aria-hidden="true"]')) return false;
    const cs = getComputedStyle(el);
    if (cs.display === 'none' || cs.visibility === 'hidden' || parseFloat(cs.opacity) === 0) return false;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0.5 || rect.height <= 0.5) return false;
    if (rect.width <= 2 && rect.height <= 2 && cs.overflow === 'hidden') return false;
    return true;
  }

  function matchesScale(val, list, tol) {
    return list.some(a => Math.abs(val - a) <= tol);
  }

  function hasDirectText(el) {
    for (const n of el.childNodes) {
      if (n.nodeType === 3 && n.textContent && n.textContent.trim().length > 0) return true;
    }
    return false;
  }

  function describeEl(el) {
    const tag = el.tagName.toLowerCase();
    const txt = (el.textContent || '').replace(/\\s+/g, ' ').trim().slice(0, 42);
    return tag + (txt ? '("' + txt + '")' : '');
  }

  const fontSizesSeen = new Set();
  const disallowedFontSizes = new Set();
  const textColorsSeen = new Set();
  const disallowedTextColors = new Set();
  const disallowedRadii = new Set();
  const midWordSamples = [];
  const clippedSamples = [];
  const oversizedRowSamples = [];
  const smallTargetSamples = [];
  const phoneSmallControlSamples = [];
  const mismatchedControlRowSamples = [];
  const primaryButtonSamples = [];
  const lowContrastSamples = [];
  const svgTextOverlapSamples = [];
  const crushedHeadingSamples = [];
  const truncatedNumberSamples = [];

  let textUnder12Count = 0;
  let midWordBreakCount = 0;
  let clippedControlCount = 0;
  let oversizedRowCount = 0;
  let dualTableExposureCount = 0;
  let smallTargetCount = 0;
  let phoneSmallControlCount = 0;
  let mismatchedControlRowCount = 0;
  let primaryButtonCount = 0;
  let lowContrastCount = 0;
  let svgTextOverlapCount = 0;
  let crushedHeadingCount = 0;
  let truncatedNumberCount = 0;

  const allEls = Array.from(document.querySelectorAll('body *'));
  for (const el of allEls) {
    if (!isVisible(el)) continue;
    const cs = getComputedStyle(el);
    const tag = el.tagName.toLowerCase();
    const isSvg = el instanceof SVGElement;

    // Corner radii check (non-SVG HTML boxes)
    if (!isSvg) {
      const radii = [
        parseFloat(cs.borderTopLeftRadius),
        parseFloat(cs.borderTopRightRadius),
        parseFloat(cs.borderBottomLeftRadius),
        parseFloat(cs.borderBottomRightRadius),
      ];
      for (const r of radii) {
        if (Number.isFinite(r) && !matchesScale(r, ALLOWED_RADII, 0.6)) {
          disallowedRadii.add(Math.round(r * 10) / 10);
        }
      }
    }

    // Typography & contrast checks for text-bearing elements
    const isTextSvg = isSvg && (tag === 'text' || tag === 'tspan');
    const bearsText = isTextSvg ? (el.textContent || '').trim().length > 0 : (!isSvg && hasDirectText(el));
    if (bearsText) {
      const fs = Math.round(parseFloat(cs.fontSize) * 10) / 10;
      if (Number.isFinite(fs)) {
        fontSizesSeen.add(Math.round(fs));
        if (fs < 11.9) textUnder12Count++;
        if (!matchesScale(fs, ALLOWED_FONT_SIZES, 0.5)) {
          disallowedFontSizes.add(fs);
        }
      }

      const rawColor = isTextSvg ? cs.fill : cs.color;
      const fgRgba = parseRgba(rawColor);
      if (fgRgba && fgRgba[3] > 0.01) {
        const bgRgba = effectiveBg(isTextSvg ? el.closest('svg') || el : el);
        const paintedFg = composite(fgRgba, bgRgba);
        const hex = rgbToHex(paintedFg[0], paintedFg[1], paintedFg[2]);
        textColorsSeen.add(hex);
        if (!ALLOWED_COLORS.has(hex)) {
          disallowedTextColors.add(hex + ' @ ' + describeEl(el));
        }

        const weight = parseInt(cs.fontWeight, 10) || 400;
        const isLarge = fs >= 24 || (fs >= 18.67 && weight >= 700);
        const ratio = contrastRatio(paintedFg, bgRgba);
        const minReq = isLarge ? 3.0 : 4.5;
        if (ratio < minReq - 0.05) {
          lowContrastCount++;
          if (lowContrastSamples.length < 8) {
            lowContrastSamples.push(
              hex + ' on ' + rgbToHex(bgRgba[0], bgRgba[1], bgRgba[2]) + ' (' + ratio.toFixed(2) + ':1) ' + describeEl(el)
            );
          }
        }
      }
    }

    // Mid-word breaks on non-code, non-.civic-id-wrap visible text nodes (skip single-line elements)
    if (!isSvg && !el.closest('.civic-id-wrap, code, pre') && hasDirectText(el)) {
      const elRect = el.getBoundingClientRect();
      const elFs = parseFloat(cs.fontSize) || 14;
      if (elRect.height > elFs * 1.55) {
        for (const node of el.childNodes) {
          if (node.nodeType !== 3) continue;
          const text = node.textContent || '';
          const wordRe = /[A-Za-z]{4,}/g;
          let wm;
          while ((wm = wordRe.exec(text)) !== null) {
            const range = document.createRange();
            range.setStart(node, wm.index);
            range.setEnd(node, wm.index + wm[0].length);
            const rects = Array.from(range.getClientRects()).filter(r => r.width > 0.5 && r.height > 0.5);
            if (rects.length > 1) {
              const firstTop = rects[0].top;
              const wrapsLine = rects.some(r => Math.abs(r.top - firstTop) > 4);
              if (wrapsLine) {
                midWordBreakCount++;
                if (midWordSamples.length < 8) {
                  midWordSamples.push(wm[0] + ' in ' + describeEl(el));
                }
              }
            }
          }
        }
      }
    }

    // Crushed section heading check (h2/h3 narrower than 140px with >= 10 chars)
    if (!isSvg && (tag === 'h2' || tag === 'h3')) {
      const hRect = el.getBoundingClientRect();
      const hTxt = (el.textContent || '').replace(/\\s+/g, ' ').trim();
      if (hTxt.length >= 10 && hRect.width < 140) {
        crushedHeadingCount++;
        if (crushedHeadingSamples.length < 8) {
          crushedHeadingSamples.push(Math.round(hRect.width) + 'px ' + describeEl(el));
        }
      }
    }

    // Truncated numeric figure check (A2: never ellipsis/clip a number or unit)
    if (!isSvg && hasDirectText(el)) {
      const rawTxt = (el.textContent || '').replace(/\\s+/g, ' ').trim();
      const looksNumeric = /^[\\s$€£+-]*\\d[\\d,.\\s]*(?:%|T|B|M|K|k|m|b|x|d|yr|yrs|days)?$/.test(rawTxt);
      const isStatEl = Boolean(el.closest('[data-stat-value]')) || el.classList.contains('tabular-nums') || cs.fontFamily.toLowerCase().includes('mono');
      if (looksNumeric && isStatEl && rawTxt.length >= 1) {
        const hasEllipsis = cs.textOverflow === 'ellipsis' && el.scrollWidth > el.clientWidth + 1;
        const hasClip = cs.overflowX === 'hidden' && el.scrollWidth > el.clientWidth + 1;
        if (hasEllipsis || hasClip) {
          truncatedNumberCount++;
          if (truncatedNumberSamples.length < 8) {
            truncatedNumberSamples.push(el.scrollWidth + '>' + el.clientWidth + ' "' + rawTxt + '" in ' + describeEl(el));
          }
        }
      }
    }

    // Interactive control checks (sizes, clipping, primary CTA count)
    const isInteractive =
      tag === 'button' ||
      tag === 'input' ||
      tag === 'select' ||
      tag === 'textarea' ||
      tag === 'summary' ||
      tag === 'a' ||
      el.getAttribute('role') === 'button' ||
      el.getAttribute('role') === 'tab';

    if (isInteractive && !isSvg) {
      const rect = el.getBoundingClientRect();
      const isInlineLink =
        tag === 'a' &&
        cs.display === 'inline' &&
        Boolean(el.closest('p, li, td, dd, figcaption'));

      if (!isInlineLink) {
        if (rect.height < 23.5 || rect.width < 23.5) {
          smallTargetCount++;
          if (smallTargetSamples.length < 8) {
            smallTargetSamples.push(
              Math.round(rect.width) + 'x' + Math.round(rect.height) + ' ' + describeEl(el)
            );
          }
        }
        if (isPhone && rect.height < 43.5) {
          phoneSmallControlCount++;
          if (phoneSmallControlSamples.length < 8) {
            phoneSmallControlSamples.push(
              Math.round(rect.width) + 'x' + Math.round(rect.height) + ' ' + describeEl(el)
            );
          }
        }
      }

      // Clipped interactive control check (skip intentionally truncated text with ellipsis)
      const isTruncated = cs.textOverflow === 'ellipsis';
      if (!isTruncated && cs.overflowX === 'hidden' && el.scrollWidth > el.clientWidth + 2) {
        clippedControlCount++;
        if (clippedSamples.length < 8) {
          clippedSamples.push(
            el.scrollWidth + '>' + el.clientWidth + ' ' + describeEl(el)
          );
        }
      }

      // Primary button counting (skip selected FilterChip toggles/tabs)
      const isToggleChip = el.hasAttribute('aria-pressed') || el.hasAttribute('aria-selected');
      const bgRgba = parseRgba(cs.backgroundColor);
      const bgHex = bgRgba && bgRgba[3] >= 0.9 ? rgbToHex(bgRgba[0], bgRgba[1], bgRgba[2]) : '';
      if (el.getAttribute('data-primary-action') === 'true' || (!isToggleChip && bgHex === ACCENT_HEX)) {
        primaryButtonCount++;
        primaryButtonSamples.push(describeEl(el));
      }
    }
  }

  // Table row height (desktop/tablet <= 260px) & phone record height (<= 400px)
  if (!isPhone) {
    for (const tr of Array.from(document.querySelectorAll('tbody tr'))) {
      if (!isVisible(tr)) continue;
      const h = tr.getBoundingClientRect().height;
      if (h > 260.5) {
        oversizedRowCount++;
        if (oversizedRowSamples.length < 8) {
          oversizedRowSamples.push(Math.round(h) + 'px ' + describeEl(tr));
        }
      }
    }
  } else {
    for (const card of Array.from(document.querySelectorAll('[data-phone-record]'))) {
      if (!isVisible(card)) continue;
      const h = card.getBoundingClientRect().height;
      if (h > 400.5) {
        oversizedRowCount++;
        if (oversizedRowSamples.length < 8) {
          oversizedRowSamples.push(Math.round(h) + 'px ' + describeEl(card));
        }
      }
    }
  }

  // Amendment 5: single AT exposure (never both visible table and visible phone records in same container)
  for (const container of Array.from(document.querySelectorAll('section, article, main'))) {
    const hasTable = Array.from(container.querySelectorAll(':scope > div table, :scope > table')).some(isVisible);
    const hasPhoneCards = Array.from(container.querySelectorAll(':scope [data-phone-record]')).some(isVisible);
    if (hasTable && hasPhoneCards) {
      dualTableExposureCount++;
    }
  }

  // Control row sibling height alignment
  for (const row of Array.from(document.querySelectorAll('[data-control-row="true"]'))) {
    if (!isVisible(row)) continue;
    const controls = Array.from(row.querySelectorAll('button, a, input, select')).filter(el => {
      if (!isVisible(el)) return false;
      const cs = getComputedStyle(el);
      return !(el.tagName === 'A' && cs.display === 'inline');
    });
    if (controls.length < 2) continue;
    // Group by visual row (within 12px vertical top)
    const visualRows = [];
    for (const c of controls) {
      const r = c.getBoundingClientRect();
      let placed = false;
      for (const vr of visualRows) {
        if (Math.abs(vr.top - r.top) < 12) {
          vr.items.push({ el: c, h: r.height });
          placed = true;
          break;
        }
      }
      if (!placed) visualRows.push({ top: r.top, items: [{ el: c, h: r.height }] });
    }
    for (const vr of visualRows) {
      if (vr.items.length < 2) continue;
      const heights = vr.items.map(x => x.h);
      const diff = Math.max(...heights) - Math.min(...heights);
      if (diff > 2.5) {
        mismatchedControlRowCount++;
        if (mismatchedControlRowSamples.length < 8) {
          mismatchedControlRowSamples.push(
            vr.items.map(x => Math.round(x.h) + 'px ' + describeEl(x.el)).join(' vs ')
          );
        }
      }
    }
  }

  // SVG <text> overlap check
  for (const svg of Array.from(document.querySelectorAll('svg'))) {
    if (!isVisible(svg)) continue;
    const texts = Array.from(svg.querySelectorAll('text')).filter(t => {
      if (!isVisible(t)) return false;
      return (t.textContent || '').trim().length > 0;
    });
    const boxes = texts.map(t => ({
      text: (t.textContent || '').trim(),
      rect: t.getBoundingClientRect(),
    }));
    for (let i = 0; i < boxes.length; i++) {
      for (let j = i + 1; j < boxes.length; j++) {
        const a = boxes[i].rect;
        const b = boxes[j].rect;
        const overlapX = Math.min(a.right, b.right) - Math.max(a.left, b.left);
        const overlapY = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
        if (overlapX > 1.5 && overlapY > 1.5) {
          svgTextOverlapCount++;
          if (svgTextOverlapSamples.length < 8) {
            svgTextOverlapSamples.push('"' + boxes[i].text + '" overlaps "' + boxes[j].text + '"');
          }
        }
      }
    }
  }

  const scrollWidth = document.documentElement.scrollWidth;
  const innerWidth = window.innerWidth;
  const scrollHeight = document.documentElement.scrollHeight;

  return {
    route: location.hash || '#/',
    label: cfg.label,
    viewport: cfg.viewport,
    scrollWidth,
    innerWidth,
    scrollHeight,
    textUnder12Count,
    disallowedFontSizes: Array.from(disallowedFontSizes),
    disallowedTextColors: Array.from(disallowedTextColors).slice(0, 8),
    disallowedRadii: Array.from(disallowedRadii),
    midWordBreakCount,
    midWordSamples,
    horizontalOverflowPx: Math.max(0, scrollWidth - innerWidth),
    clippedControlCount,
    clippedSamples,
    oversizedRowCount,
    oversizedRowSamples,
    dualTableExposureCount,
    smallTargetCount,
    smallTargetSamples,
    phoneSmallControlCount,
    phoneSmallControlSamples,
    mismatchedControlRowCount,
    mismatchedControlRowSamples,
    primaryButtonCount,
    primaryButtonSamples,
    lowContrastCount,
    lowContrastSamples,
    svgTextOverlapCount,
    svgTextOverlapSamples,
    crushedHeadingCount,
    crushedHeadingSamples,
    truncatedNumberCount,
    truncatedNumberSamples,
    fontSizesSeen: Array.from(fontSizesSeen).sort((a, b) => a - b),
    textColorsSeen: Array.from(textColorsSeen).sort(),
  };
}`;

export function buildInPageEvaluatorSource(): string {
  return IN_PAGE_EVALUATOR_SOURCE;
}
