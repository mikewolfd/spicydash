import type {
  NetworkBridgeEvidence,
  NetworkClusterId,
  WeightedNetworkLink,
} from '../types/graph.ts';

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

function nameTokens(label: string): string[] {
  return label
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .split(' ')
    .filter(Boolean);
}

function middleInitials(tokens: string[]): string[] {
  return tokens.length >= 3 ? tokens.slice(1, -1).filter((t) => t.length === 1) : [];
}

/**
 * Name with single-letter middle initials removed for people, so "Jason C. Scism"
 * and "Jason Scism" can be compared. This is a candidate key, not an identity:
 * use `assignBridgeIdentityKeys` to decide which records are counted as one.
 */
export function normalizeBridgeIdentityKey(label: string, kind: string): string {
  const tokens = nameTokens(label);
  if (!kind.toLowerCase().includes('person') || tokens.length < 3) return tokens.join(' ');
  const middle = tokens.slice(1, -1).filter((t) => t.length > 1);
  return [tokens[0], ...middle, tokens[tokens.length - 1]].join(' ');
}

/**
 * Gives each connector a key so duplicate directory entries are not counted twice.
 * Records with the same name share a key. A record without a middle initial joins
 * one with an initial only when a single initial is in use: "John A. Smith" and
 * "John B. Smith" stay apart, and a plain "John Smith" next to both stays apart too.
 */
export function assignBridgeIdentityKeys(
  records: readonly { id: string; label: string; kind: string }[]
): Map<string, string> {
  const byName = new Map<string, { id: string; initials: string }[]>();
  const keys = new Map<string, string>();
  for (const record of records) {
    const name = normalizeBridgeIdentityKey(record.label, record.kind);
    if (!name) {
      keys.set(record.id, record.id);
      continue;
    }
    const isPerson = record.kind.toLowerCase().includes('person');
    const group = byName.get(name) ?? [];
    group.push({
      id: record.id,
      initials: isPerson ? middleInitials(nameTokens(record.label)).join('') : '',
    });
    byName.set(name, group);
  }
  for (const [name, group] of byName) {
    const distinctInitials = new Set(group.map((r) => r.initials).filter(Boolean));
    for (const { id, initials } of group) {
      keys.set(id, distinctInitials.size <= 1 ? name : `${name}|${initials || id}`);
    }
  }
  return keys;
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
 * Groups single-connector rows that pass through the same bridge record (same
 * directory ID) into one card listing every linked institution once. The card
 * names one person, so a shared name alone is not enough. Rows with several
 * connectors stay as they are.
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
      const bKey = bridge.id.toLowerCase();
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
      const bKey = bridge.id.toLowerCase();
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
          // Badges describe the whole card, so they must hold for every target on it.
          isClosedTriangle: bucket.every((l) => l.isClosedTriangle),
          hasConflict: bucket.every((l) => l.hasConflict),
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
