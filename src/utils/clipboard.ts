export interface ClipboardLike {
  writeText?: (text: string) => Promise<void>;
}

/**
 * Attempts to write text to the browser clipboard and resolves to `true` ONLY
 * when the write succeeds. Returns `false` when the Clipboard API is missing
 * or blocked (for example inside restricted iframes).
 */
export async function copyTextToClipboard(
  text: string,
  clipboard: ClipboardLike | null | undefined = typeof navigator !== 'undefined'
    ? navigator.clipboard
    : undefined
): Promise<boolean> {
  if (!clipboard || typeof clipboard.writeText !== 'function') {
    return false;
  }
  try {
    await clipboard.writeText(text);
    return true;
  } catch {
    // Expected: clipboard API denied or blocked in restricted iframe; caller surfaces copyError
    return false;
  }
}
