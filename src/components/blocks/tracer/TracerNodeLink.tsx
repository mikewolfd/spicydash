import { archetypeForNodeKind } from '../../../hooks/useConnectionTracer';
import type { CivicDestination } from '../../../types/navigation';
import { CivicLink } from '../../CivicLink';

/** Page address for each graph record, checked by the server and keyed by record id. */
export type NodeDestinations = Record<string, CivicDestination>;

/** Graph responses that carry `destinations`. Optional, so responses without it still render. */
export interface WithNodeDestinations {
  destinations?: NodeDestinations;
}

export function isOrganizationKind(kind: string): boolean {
  return kind.toLowerCase().includes('org');
}

/**
 * Where a graph record opens. The graph only says "person" or "organization", and
 * the server refuses an agency, committee or nonprofit opened as a company, so an
 * organization without a checked address is not linked.
 */
export function resolveNodeDestination(
  node: { id: string; kind: string },
  destinations: NodeDestinations | undefined
): CivicDestination {
  const checked = destinations?.[node.id];
  if (checked) return checked;
  if (isOrganizationKind(node.kind)) return { kind: 'none' };
  return { kind: 'archetype', archetype: archetypeForNodeKind(node.kind), key: node.id };
}

export function TracerNodeLink({
  node,
  destinations,
  text = node.label,
  className,
}: {
  node: { id: string; label: string; kind: string };
  destinations: NodeDestinations | undefined;
  text?: string;
  className: string;
}) {
  return (
    <CivicLink
      text={text}
      destination={resolveNodeDestination(node, destinations)}
      className={className}
    />
  );
}
