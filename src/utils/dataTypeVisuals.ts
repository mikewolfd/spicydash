import type { LucideIcon } from 'lucide-react';
import {
  BarChart3,
  BookOpen,
  Briefcase,
  Building2,
  Coins,
  Compass,
  FileDiff,
  FileText,
  Gavel,
  Globe,
  Hash,
  HeartHandshake,
  Hospital,
  Landmark,
  MapPin,
  Scale,
  ScrollText,
  ShieldAlert,
  Stamp,
  Stethoscope,
  UserCheck,
  Users,
  Video,
} from 'lucide-react';
import { fromDefinitions } from '../data/recordDefinitions.ts';
import type {
  EntityArchetypeId,
  InsightPillar,
} from '../types/navigation';

export interface DataTypeVisual {
  Icon: LucideIcon;
}

const ARCHETYPE_VISUALS: Record<EntityArchetypeId, DataTypeVisual> = {
  'federal-agency': { Icon: Landmark },
  'congressional-committee': { Icon: Users },
  'popular-act': { Icon: BookOpen },
  'usc-section': { Icon: ScrollText },
  'bill-diff': { Icon: FileDiff },
  'federal-rule': { Icon: FileText },
  'executive-order': { Icon: Stamp },
  'hearing-video': { Icon: Video },
  'court-case': { Icon: Scale },
  court: { Icon: Landmark },
  'federal-judge': { Icon: Gavel },
  'corporate-family': { Icon: Building2 },
  'pac-committee': { Icon: Coins },
  'nonprofit-527': { Icon: HeartHandshake },
  'foreign-principal': { Icon: Globe },
  'hospital-research': { Icon: Hospital },
  'member-of-congress': { Icon: UserCheck },
  'executive-official': { Icon: UserCheck },
  'lobbyist-witness': { Icon: Briefcase },
  'corporate-insider': { Icon: Briefcase },
  'healthcare-provider': { Icon: Stethoscope },
  'atlas-concept': { Icon: Compass },
  'place-district': { Icon: MapPin },
  ...fromDefinitions(({ Icon }) => ({ Icon })),
};

export function getArchetypeVisual(
  archetype: EntityArchetypeId,
  options?: { isIdentifier?: boolean }
): DataTypeVisual {
  if (options?.isIdentifier) {
    return { Icon: Hash };
  }
  return (
    ARCHETYPE_VISUALS[archetype] ?? { Icon: Landmark }
  );
}

export function getTopicVisual(): DataTypeVisual {
  return { Icon: Compass };
}

export function getPillarVisual(pillar?: InsightPillar): DataTypeVisual {
  switch (pillar) {
    case 'reference':
      return { Icon: Compass };
    case 'fiscal':
      return { Icon: Landmark };
    case 'money':
      return { Icon: Coins };
    case 'ethics':
      return { Icon: ShieldAlert };
    case 'legislation':
      return { Icon: BookOpen };
    case 'rulemaking':
      return { Icon: FileText };
    case 'healthcare':
      return { Icon: Stethoscope };
    case 'courts':
      return { Icon: Scale };
    default:
      return { Icon: BarChart3 };
  }
}

/**
 * Cleans occasional raw underscore separators in CFR subject-index labels
 * (e.g. "Program integrity_Medicare..." -> "Program integrity: Medicare...")
 * without altering official statutory or docket identifiers.
 */
export function formatDisplayRecordTitle(title: string): string {
  if (!title.includes('_')) return title;
  if (/^[A-Z0-9_-]+$/.test(title)) return title;
  return title.replace(/_+/g, ': ').replace(/\s*:\s*/g, ': ');
}
