/** Shortest time between two reader-requested reloads of the same data. */
export const REFRESH_COOLDOWN_MS = 30 * 1000;

/**
 * Limits how often readers can force a reload with `?refresh=1`. `allow` returns true
 * at most once per cooldown; every other request gets the cached copy.
 */
export function createRefreshGate(cooldownMs = REFRESH_COOLDOWN_MS): {
  allow: (requested: boolean) => boolean;
} {
  let lastRefreshAt = -Infinity;
  return {
    allow(requested) {
      if (!requested) return false;
      const now = Date.now();
      if (now - lastRefreshAt < cooldownMs) return false;
      lastRefreshAt = now;
      return true;
    },
  };
}
