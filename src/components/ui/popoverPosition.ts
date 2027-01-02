/**
 * Zero-dependency Floating-UI-compatible collision geometry for desktop popovers:
 * offset(8), flip(), shift({ padding: 16 }), and directional caret positioning.
 */
export const POPOVER_OFFSET_PX = 8;
export const POPOVER_SHIFT_PADDING_PX = 16;
export const POPOVER_CARET_MARGIN_PX = 14;
export const MOBILE_SHEET_MAX_WIDTH_PX = 639;

export interface TriggerRect {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

export interface Size {
  width: number;
  height: number;
}

export interface PopoverPlacement {
  left: number;
  top: number;
  side: 'bottom' | 'top';
  /** Horizontal offset of the caret center relative to the panel's left edge. */
  caretLeft: number;
}

export function computePopoverPosition(
  trigger: TriggerRect,
  panel: Size,
  viewport: Size,
  options: { offset?: number; padding?: number } = {}
): PopoverPlacement {
  const offset = options.offset ?? POPOVER_OFFSET_PX;
  const padding = options.padding ?? POPOVER_SHIFT_PADDING_PX;

  const belowTop = trigger.bottom + offset;
  const aboveTop = trigger.top - offset - panel.height;
  const fitsBelow = belowTop + panel.height <= viewport.height - padding;
  const fitsAbove = aboveTop >= padding;

  let side: 'bottom' | 'top';
  let top: number;
  if (fitsBelow) {
    side = 'bottom';
    top = belowTop;
  } else if (fitsAbove) {
    side = 'top';
    top = aboveTop;
  } else {
    // Pick whichever side gives more room, then clamp within viewport padding.
    const spaceBelow = viewport.height - trigger.bottom;
    const spaceAbove = trigger.top;
    side = spaceBelow >= spaceAbove ? 'bottom' : 'top';
    const rawTop = side === 'bottom' ? belowTop : aboveTop;
    const maxTop = Math.max(padding, viewport.height - panel.height - padding);
    top = Math.max(padding, Math.min(rawTop, maxTop));
  }

  const triggerCenter = (trigger.left + trigger.right) / 2;
  const idealLeft = triggerCenter - panel.width / 2;
  const maxLeft = Math.max(padding, viewport.width - panel.width - padding);
  const left = Math.max(padding, Math.min(idealLeft, maxLeft));

  const minCaret = Math.min(POPOVER_CARET_MARGIN_PX, panel.width / 2);
  const maxCaret = Math.max(minCaret, panel.width - POPOVER_CARET_MARGIN_PX);
  const caretLeft = Math.max(minCaret, Math.min(triggerCenter - left, maxCaret));

  return { left, top, side, caretLeft };
}
