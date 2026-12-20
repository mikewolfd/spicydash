import { ReactNode } from 'react';
import type {
  CivicDestination,
  EntityArchetypeId,
} from '../types/navigation';
import { resolveVerifiedDestination } from '../utils/entityLinkResolver';
import { ActionDestination } from './ActionDestination';

interface CivicLinkProps {
  text: string;
  destination?: CivicDestination;
  colKey?: string;
  colLabel?: string;
  targetRecordId?: string;
  explicitArchetype?: EntityArchetypeId;
  explicitKey?: string;
  className?: string;
  fallbackClassName?: string;
  children?: ReactNode;
  accent?: boolean;
}

/**
 * Thin compatibility wrapper over the single shared `ActionDestination` component.
 * Resolves only verified destinations (explicit destination, explicit archetype+key,
 * or strictly self-describing canonical identifiers) — never guesses from loose text.
 */
export function CivicLink({
  text,
  destination,
  colKey,
  colLabel,
  targetRecordId,
  explicitArchetype,
  explicitKey,
  className = '',
  fallbackClassName = '',
  children,
  accent = false,
}: CivicLinkProps) {
  const resolved = resolveVerifiedDestination(text, {
    destination,
    colKey,
    colLabel,
    targetRecordId,
    explicitArchetype,
    explicitKey,
  });

  return (
    <ActionDestination
      destination={resolved}
      text={text}
      className={className}
      fallbackClassName={fallbackClassName}
      accent={accent}
    >
      {children}
    </ActionDestination>
  );
}
