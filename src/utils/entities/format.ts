import type { EntitiesTab } from '../../types/spicyEntities.ts';
import { classifyFetchError } from '../userSafeError.ts';

export function isSafeHttpsHref(href: string | undefined): href is string {
  if (typeof href !== 'string' || !href.trim()) return false;
  try {
    const parsed = new URL(href);
    return parsed.protocol === 'https:' && !parsed.username && !parsed.password;
  } catch {
    // Expected: malformed URLs are treated as unsafe and never rendered as links.
    return false;
  }
}

export function formatEntityRelLabel(relType: string): string {
  return relType
    .replace(/_/g, ' ')
    .replace(/\bfara\b/gi, 'FARA')
    .replace(/\bsec\b/gi, 'SEC')
    .replace(/\bcms\b/gi, 'CMS')
    .replace(/\bgleif\b/gi, 'GLEIF')
    .replace(/\bofac\b/gi, 'OFAC')
    .replace(/\bsam\b/gi, 'SAM')
    .replace(/\bepa\b/gi, 'EPA')
    .replace(/^./, (c) => c.toUpperCase());
}

export function formatEntityDateSpan(
  from: string | null,
  through: string | null,
  isCurrent: boolean
): string {
  if (from && through) return `${from} – ${through}`;
  if (from) return isCurrent ? `${from} – present` : `From ${from}`;
  if (through) return `Through ${through}`;
  return isCurrent ? 'Current' : 'Historical';
}

export function formatEntityEpisodeMeta(item: {
  episodeCount?: number | null;
  datePrecision?: string | null;
  dateBasis?: string | null;
  endKind?: string | null;
  observedAt?: string | null;
}): string[] {
  const parts: string[] = [];
  if (item.episodeCount != null && item.episodeCount > 0) {
    parts.push(`${item.episodeCount} ${item.episodeCount === 1 ? 'episode' : 'episodes'}`);
  }
  if (item.datePrecision) parts.push(`precision: ${item.datePrecision}`);
  if (item.dateBasis) parts.push(`basis: ${item.dateBasis.replace(/_/g, ' ')}`);
  if (item.endKind) parts.push(`end: ${item.endKind.replace(/_/g, ' ')}`);
  if (item.observedAt) parts.push(`observed ${item.observedAt}`);
  return parts;
}

export function formatEntityLabelKind(kind: string | null): string {
  if (!kind) return 'Alias';
  const low = kind.toLowerCase();
  if (low === 'dba') return 'DBA';
  if (low === 'former') return 'Former';
  if (low === 'short') return 'Short';
  if (low === 'canonical') return 'Canonical';
  return low.charAt(0).toUpperCase() + low.slice(1).replace(/_/g, ' ');
}

export function formatEntitySharePct(share: number): string {
  const pct = share * 100;
  return pct >= 99.95 ? '100%' : `${pct.toFixed(1)}%`;
}

export function entitiesRouteHref(options: {
  tab?: EntitiesTab;
  entityId?: string;
  src?: string;
  dst?: string;
}): string {
  const tab = options.tab ?? 'dossier';
  if (tab === 'six-degrees') {
    const params = new URLSearchParams();
    if (options.src?.trim()) params.set('src', options.src.trim());
    if (options.dst?.trim()) params.set('dst', options.dst.trim());
    const qs = params.toString();
    return qs ? `#/entities/six-degrees?${qs}` : '#/entities/six-degrees';
  }
  if (tab === 'power-diff') return '#/entities/power-diff';
  const id = options.entityId?.trim();
  return id ? `#/entities/${encodeURIComponent(id)}` : '#/entities';
}

/**
 * Translates SpicyEntities client/graph failures into plain, citizen-safe sentences
 * so raw exception text or HTTP status dumps never reach rendered UI components.
 */
export function formatEntitiesErrorForReader(err: unknown, subject: string): string {
  const raw = err instanceof Error ? err.message : '';
  if (/exceeds browser limit/i.test(raw)) {
    return 'This full-network shard is larger than the 20 MB browser limit. Select a single relationship family to run the search locally in your browser.';
  }
  if (/does not include CSR graph/i.test(raw)) {
    return 'This release does not include browser connection shards for path searches.';
  }
  if (/Invalid SpicyEntities ID/i.test(raw)) {
    return 'That entity ID format is not recognized. Paste a canonical organization, person, or government-unit ID, or choose a suggestion.';
  }
  if (/privacy/i.test(raw)) {
    return 'This release could not pass the public privacy verification check and was refused.';
  }
  if (/SHA-256 mismatch|row count mismatch|byte length mismatch/i.test(raw)) {
    return `The downloaded file for ${subject} failed integrity verification. Please try again.`;
  }
  if (/Graph shard .* is not loaded/i.test(raw)) {
    return 'The browser connection shard expired from memory. Run the request again to reload it.';
  }
  return classifyFetchError(err, subject).userMessage;
}
