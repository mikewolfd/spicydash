import type { PublicationV2Manifest } from '../../types/spicyEntities.ts';

/** A file of a few bytes, so that Home and About need not read the list of every entities file for one number. */
export const CONNECTION_COUNT_FILE = 'connection-count';

const IN_WORDS = new Intl.NumberFormat('en-US', { notation: 'compact', compactDisplay: 'long', maximumFractionDigits: 1 });

export const countConnectionsIn = ({ tables }: PublicationV2Manifest): { connections: number } => ({
  connections: tables.projected_relationships?.rows ?? 0,
});

export function readConnectionCount(raw: unknown): string | null {
  const count = (raw as { connections?: unknown } | null)?.connections;
  return typeof count === 'number' && count > 0 ? IN_WORDS.format(count) : null;
}
