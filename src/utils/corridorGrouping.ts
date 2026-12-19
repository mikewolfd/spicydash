import type {
  NetworkBridgeEvidence,
  NetworkClusterId,
  WeightedNetworkLink,
} from '../types/civic.ts';

export type CorridorDisplayItem =
  | {
      kind: 'corridor';
      id: string;
      link: WeightedNetworkLink;
    }
  | {
      kind: 'shared-connector';
      id: string;
      bridge: NetworkBridgeEvidence;
      targets: WeightedNetworkLink[];
      clusterId: NetworkClusterId;
      clusterLabel: string;
      relativeStrength: number;
      isClosedTriangle: boolean;
      hasConflict: boolean;
    };

/**
 * Normalizes a person or organization name for bridge deduplication.
 * For people, strips single-letter middle initials (e.g. "Jason C. Scism" -> "jason scism")
 * so minor filing variations for the same person do not double-count in one corridor.
 */
export function normalizeBridgeIdentityKey(label: string, kind: string): string {
  const tokens = label
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .split(' ')
    .filter(Boolean);

  if (tokens.length === 0) return '';

  if (kind.toLowerCase().includes('person') && tokens.length >= 3) {
    const first = tokens[0];
    const last = tokens[tokens.length - 1];
    const middle = tokens.slice(1, -1).filter((t) => t.length > 1);
    return [first, ...middle, last].join(' ');
  }

  return tokens.join(' ');
}

/**
 * Joins a relationship label with an anchor institution name cleanly without
 * awkward double prepositions (e.g. "Testified for FCC", "Former official at FCC").
 */
export function formatAnchorRolePhrase(
  relToAnchor: string,
  anchorLabel: string
): string {
  const rel = relToAnchor.trim();
  const anchor = anchorLabel.trim();
  if (!rel) return anchor;
  if (!anchor) return rel;
  if (/\b(for|of|with|at|to|on|in)$/i.test(rel)) {
    return `${rel} ${anchor}`;
  }
  return `${rel} at ${anchor}`;
}

function mergeRoleDetails(a?: string, b?: string): string | undefined {
  const parts: string[] = [];
  const seen = new Set<string>();
  for (const raw of [a, b]) {
    if (!raw) continue;
    for (const piece of raw.split(/\s*·\s*/)) {
      const cleaned = piece.trim();
      if (!cleaned) continue;
      const key = cleaned.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      parts.push(cleaned);
    }
  }
  return parts.length > 0 ? parts.join(' · ') : undefined;
}

function pickBestBridge(
  a: NetworkBridgeEvidence,
  b: NetworkBridgeEvidence
): NetworkBridgeEvidence {
  return {
    ...a,
    label: b.label.length > a.label.length ? b.label : a.label,
    roleDetail: mergeRoleDetails(a.roleDetail, b.roleDetail),
    conflict: a.conflict || b.conflict,
    degree: Math.max(a.degree, b.degree),
  };
}

/**
 * Groups consecutive or repeated single-connector corridor rows that all pass
 * through the exact same bridge person/organization into one clean card listing
 * all linked institutions once, while preserving multi-bridge corridors intact.
 */
export function groupCorridorLinks(
  links: WeightedNetworkLink[]
): CorridorDisplayItem[] {
  if (links.length === 0) return [];

  // Map bridgeKey -> list of indices of single-bridge links sharing that bridge
  const singleByBridge = new Map<string, WeightedNetworkLink[]>();

  for (const link of links) {
    if (link.sharedBridgeCount === 1 && link.bridges.length === 1) {
      const bridge = link.bridges[0];
      const bKey =
        normalizeBridgeIdentityKey(bridge.label, bridge.kind) ||
        bridge.id.toLowerCase();
      const bucket = singleByBridge.get(bKey);
      if (bucket) bucket.push(link);
      else singleByBridge.set(bKey, [link]);
    }
  }

  const emittedBridgeKeys = new Set<string>();
  const items: CorridorDisplayItem[] = [];

  for (const link of links) {
    if (link.sharedBridgeCount === 1 && link.bridges.length === 1) {
      const bridge = link.bridges[0];
      const bKey =
        normalizeBridgeIdentityKey(bridge.label, bridge.kind) ||
        bridge.id.toLowerCase();
      const bucket = singleByBridge.get(bKey);
      if (bucket && bucket.length >= 2) {
        if (emittedBridgeKeys.has(bKey)) continue;
        emittedBridgeKeys.add(bKey);

        let mergedBridge = bucket[0].bridges[0];
        for (let i = 1; i < bucket.length; i++) {
          mergedBridge = pickBestBridge(mergedBridge, bucket[i].bridges[0]);
        }

        items.push({
          kind: 'shared-connector',
          id: `bridge:${bKey}`,
          bridge: mergedBridge,
          targets: bucket,
          clusterId: bucket[0].clusterId,
          clusterLabel: bucket[0].clusterLabel,
          relativeStrength: Math.max(...bucket.map((l) => l.relativeStrength)),
          isClosedTriangle: bucket.some((l) => l.isClosedTriangle),
          hasConflict: bucket.some((l) => l.hasConflict),
        });
        continue;
      }
    }

    items.push({
      kind: 'corridor',
      id: link.target.id,
      link,
    });
  }

  return items;
}
