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
import type {
  EntityArchetypeId,
  InsightPillar,
} from '../types/navigation';

export interface DataTypeVisual {
  family:
    | 'agency'
    | 'law'
    | 'rule'
    | 'court'
    | 'money'
    | 'person'
    | 'topic'
    | 'identifier'
    | 'dashboard';
  shortLabel: string;
  Icon: LucideIcon;
}

const ARCHETYPE_VISUALS: Record<EntityArchetypeId, DataTypeVisual> = {
  'federal-agency': {
    family: 'agency',
    shortLabel: 'Federal agency',
    Icon: Landmark,
  },
  'congressional-committee': {
    family: 'agency',
    shortLabel: 'Committee',
    Icon: Users,
  },
  'popular-act': {
    family: 'law',
    shortLabel: 'Major law',
    Icon: BookOpen,
  },
  'usc-section': {
    family: 'law',
    shortLabel: 'U.S. Code',
    Icon: ScrollText,
  },
  'bill-diff': {
    family: 'law',
    shortLabel: 'Bill text',
    Icon: FileDiff,
  },
  'federal-rule': {
    family: 'rule',
    shortLabel: 'Federal rule',
    Icon: FileText,
  },
  'executive-order': {
    family: 'rule',
    shortLabel: 'Executive order',
    Icon: Stamp,
  },
  'hearing-video': {
    family: 'rule',
    shortLabel: 'Hearing',
    Icon: Video,
  },
  'court-case': {
    family: 'court',
    shortLabel: 'Court case',
    Icon: Scale,
  },
  court: {
    family: 'court',
    shortLabel: 'Court',
    Icon: Landmark,
  },
  'federal-judge': {
    family: 'court',
    shortLabel: 'Federal judge',
    Icon: Gavel,
  },
  'corporate-family': {
    family: 'money',
    shortLabel: 'Company',
    Icon: Building2,
  },
  'pac-committee': {
    family: 'money',
    shortLabel: 'PAC or committee',
    Icon: Coins,
  },
  'nonprofit-527': {
    family: 'money',
    shortLabel: 'Nonprofit or 527',
    Icon: HeartHandshake,
  },
  'foreign-principal': {
    family: 'money',
    shortLabel: 'Foreign principal',
    Icon: Globe,
  },
  'hospital-research': {
    family: 'person',
    shortLabel: 'Universities, hospitals and research centers',
    Icon: Hospital,
  },
  'member-of-congress': {
    family: 'person',
    shortLabel: 'Lawmaker',
    Icon: UserCheck,
  },
  'executive-official': {
    family: 'person',
    shortLabel: 'Official',
    Icon: UserCheck,
  },
  'lobbyist-witness': {
    family: 'person',
    shortLabel: 'Lobbyist or witness',
    Icon: Briefcase,
  },
  'corporate-insider': {
    family: 'person',
    shortLabel: 'Corporate insider',
    Icon: Briefcase,
  },
  'healthcare-provider': {
    family: 'person',
    shortLabel: 'Healthcare provider',
    Icon: Stethoscope,
  },
  'atlas-concept': {
    family: 'topic',
    shortLabel: 'Policy topic',
    Icon: Compass,
  },
  'place-district': {
    family: 'identifier',
    shortLabel: 'District or place',
    Icon: MapPin,
  },
};

export function getArchetypeVisual(
  archetype: EntityArchetypeId,
  options?: { isIdentifier?: boolean }
): DataTypeVisual {
  if (options?.isIdentifier) {
    return {
      family: 'identifier',
      shortLabel: 'Official federal ID',
      Icon: Hash,
    };
  }
  return (
    ARCHETYPE_VISUALS[archetype] ?? {
      family: 'agency',
      shortLabel: 'Public record',
      Icon: Landmark,
    }
  );
}

export function getTopicVisual(): DataTypeVisual {
  return {
    family: 'topic',
    shortLabel: 'Policy topic',
    Icon: Compass,
  };
}

export function getPillarVisual(pillar?: InsightPillar): DataTypeVisual {
  switch (pillar) {
    case 'reference':
      return {
        family: 'dashboard',
        shortLabel: 'Reference',
        Icon: Compass,
      };
    case 'fiscal':
      return {
        family: 'dashboard',
        shortLabel: 'Fiscal and budget',
        Icon: Landmark,
      };
    case 'money':
      return {
        family: 'dashboard',
        shortLabel: 'Money and power',
        Icon: Coins,
      };
    case 'ethics':
      return {
        family: 'dashboard',
        shortLabel: 'Ethics and disclosures',
        Icon: ShieldAlert,
      };
    case 'legislation':
      return {
        family: 'dashboard',
        shortLabel: 'Legislation',
        Icon: BookOpen,
      };
    case 'rulemaking':
      return {
        family: 'dashboard',
        shortLabel: 'Rulemaking',
        Icon: FileText,
      };
    case 'healthcare':
      return {
        family: 'dashboard',
        shortLabel: 'Healthcare',
        Icon: Stethoscope,
      };
    case 'courts':
      return {
        family: 'dashboard',
        shortLabel: 'Courts and policy',
        Icon: Scale,
      };
    default:
      return {
        family: 'dashboard',
        shortLabel: 'Live dashboard',
        Icon: BarChart3,
      };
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
