import type { LucideIcon } from 'lucide-react';
import {
  Activity,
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
  FeedStream,
  InsightPillar,
} from '../types/civic';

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
  /** Primary archival ink color for text & icon strokes */
  textHex: string;
  /** Soft background tint for the small icon well */
  bgHex: string;
  /** Subtle border / card top-accent tint */
  borderHex: string;
  /** Crisp 3px accent bar color */
  accentHex: string;
}

const PALETTE = {
  agency: {
    textHex: '#245c3a',
    bgHex: '#eaf2ec',
    borderHex: '#c6dacb',
    accentHex: '#245c3a',
  },
  law: {
    textHex: '#235070',
    bgHex: '#eaf2f8',
    borderHex: '#c2d6e6',
    accentHex: '#2b6187',
  },
  rule: {
    textHex: '#8a5210',
    bgHex: '#fbf3e6',
    borderHex: '#e6d2b0',
    accentHex: '#a36418',
  },
  court: {
    textHex: '#7a3345',
    bgHex: '#f8ecf0',
    borderHex: '#e2c2cb',
    accentHex: '#8f3d52',
  },
  money: {
    textHex: '#964724',
    bgHex: '#fbf0ea',
    borderHex: '#e7c8b7',
    accentHex: '#b0562e',
  },
  person: {
    textHex: '#1d5c66',
    bgHex: '#e8f4f5',
    borderHex: '#bdd9dc',
    accentHex: '#25707c',
  },
  topic: {
    textHex: '#4d632f',
    bgHex: '#eff4e8',
    borderHex: '#cfdcb9',
    accentHex: '#5c7639',
  },
  identifier: {
    textHex: '#43497a',
    bgHex: '#eeeef7',
    borderHex: '#cbcce6',
    accentHex: '#525992',
  },
} as const;

const ARCHETYPE_VISUALS: Record<EntityArchetypeId, DataTypeVisual> = {
  // Agencies & Committees
  'federal-agency': {
    family: 'agency',
    shortLabel: 'Federal Agency',
    Icon: Landmark,
    ...PALETTE.agency,
  },
  'congressional-committee': {
    family: 'agency',
    shortLabel: 'Committee',
    Icon: Users,
    ...PALETTE.agency,
  },

  // Laws, Statutes & Bills
  'popular-act': {
    family: 'law',
    shortLabel: 'Major Law',
    Icon: BookOpen,
    ...PALETTE.law,
  },
  'usc-section': {
    family: 'law',
    shortLabel: 'U.S. Code',
    Icon: ScrollText,
    ...PALETTE.law,
  },
  'bill-diff': {
    family: 'law',
    shortLabel: 'Bill Text',
    Icon: FileDiff,
    ...PALETTE.law,
  },

  // Rules, Executive Orders & Hearings
  'federal-rule': {
    family: 'rule',
    shortLabel: 'Federal Rule',
    Icon: FileText,
    ...PALETTE.rule,
  },
  'executive-order': {
    family: 'rule',
    shortLabel: 'Executive Order',
    Icon: Stamp,
    ...PALETTE.rule,
  },
  'hearing-video': {
    family: 'rule',
    shortLabel: 'Hearing',
    Icon: Video,
    ...PALETTE.rule,
  },

  // Courts & Judges
  'court-case': {
    family: 'court',
    shortLabel: 'Court Case',
    Icon: Scale,
    ...PALETTE.court,
  },
  'federal-judge': {
    family: 'court',
    shortLabel: 'Federal Judge',
    Icon: Gavel,
    ...PALETTE.court,
  },

  // Companies, Money, Nonprofits, Healthcare Orgs & Foreign Agents
  'corporate-family': {
    family: 'money',
    shortLabel: 'Company',
    Icon: Building2,
    ...PALETTE.money,
  },
  'pac-committee': {
    family: 'money',
    shortLabel: 'PAC / Committee',
    Icon: Coins,
    ...PALETTE.money,
  },
  'nonprofit-527': {
    family: 'money',
    shortLabel: 'Nonprofit / 527',
    Icon: HeartHandshake,
    ...PALETTE.money,
  },
  'foreign-principal': {
    family: 'money',
    shortLabel: 'Foreign Principal',
    Icon: Globe,
    ...PALETTE.money,
  },
  'hospital-research': {
    family: 'person',
    shortLabel: 'Hospital / Research',
    Icon: Hospital,
    ...PALETTE.person,
  },

  // People & Officials
  'member-of-congress': {
    family: 'person',
    shortLabel: 'Lawmaker',
    Icon: UserCheck,
    ...PALETTE.person,
  },
  'executive-official': {
    family: 'person',
    shortLabel: 'Official',
    Icon: UserCheck,
    ...PALETTE.person,
  },
  'lobbyist-witness': {
    family: 'person',
    shortLabel: 'Lobbyist / Witness',
    Icon: Briefcase,
    ...PALETTE.person,
  },
  'corporate-insider': {
    family: 'person',
    shortLabel: 'Corporate Insider',
    Icon: Briefcase,
    ...PALETTE.person,
  },
  'healthcare-provider': {
    family: 'person',
    shortLabel: 'Healthcare Provider',
    Icon: Stethoscope,
    ...PALETTE.person,
  },

  // Policy Topics & Places
  'atlas-concept': {
    family: 'topic',
    shortLabel: 'Policy Topic',
    Icon: Compass,
    ...PALETTE.topic,
  },
  'place-district': {
    family: 'identifier',
    shortLabel: 'District / Place',
    Icon: MapPin,
    ...PALETTE.identifier,
  },
};

export function getArchetypeVisual(
  archetype: EntityArchetypeId,
  options?: { isIdentifier?: boolean }
): DataTypeVisual {
  if (options?.isIdentifier) {
    return {
      family: 'identifier',
      shortLabel: 'Official Federal ID',
      Icon: Hash,
      ...PALETTE.identifier,
    };
  }
  return (
    ARCHETYPE_VISUALS[archetype] ?? {
      family: 'agency',
      shortLabel: 'Public Record',
      Icon: Landmark,
      ...PALETTE.agency,
    }
  );
}

export function getTopicVisual(): DataTypeVisual {
  return {
    family: 'topic',
    shortLabel: 'Policy Topic',
    Icon: Compass,
    ...PALETTE.topic,
  };
}

export function getPillarVisual(pillar?: InsightPillar): DataTypeVisual {
  switch (pillar) {
    case 'reference':
      return getTopicVisual();
    case 'fiscal':
      return {
        family: 'dashboard',
        shortLabel: 'Fiscal & Budget',
        Icon: Landmark,
        ...PALETTE.agency,
      };
    case 'money':
      return {
        family: 'dashboard',
        shortLabel: 'Money & Power',
        Icon: Coins,
        ...PALETTE.money,
      };
    case 'ethics':
      return {
        family: 'dashboard',
        shortLabel: 'Ethics & Conflicts',
        Icon: ShieldAlert,
        ...PALETTE.court,
      };
    case 'legislation':
      return {
        family: 'dashboard',
        shortLabel: 'Legislation',
        Icon: BookOpen,
        ...PALETTE.law,
      };
    case 'rulemaking':
      return {
        family: 'dashboard',
        shortLabel: 'Rulemaking',
        Icon: FileText,
        ...PALETTE.rule,
      };
    case 'healthcare':
      return {
        family: 'dashboard',
        shortLabel: 'Healthcare',
        Icon: Stethoscope,
        ...PALETTE.person,
      };
    case 'courts':
      return {
        family: 'dashboard',
        shortLabel: 'Courts & Policy',
        Icon: Scale,
        ...PALETTE.court,
      };
    default:
      return {
        family: 'dashboard',
        shortLabel: 'Live Dashboard',
        Icon: BarChart3,
        ...PALETTE.agency,
      };
  }
}

export function getActivityStreamVisual(stream: FeedStream): DataTypeVisual {
  switch (stream) {
    case 'rulemaking':
      return {
        family: 'rule',
        shortLabel: 'Executive & Rules',
        Icon: FileText,
        ...PALETTE.rule,
      };
    case 'legislation':
      return {
        family: 'law',
        shortLabel: 'Legislation',
        Icon: BookOpen,
        ...PALETTE.law,
      };
    case 'courts':
      return {
        family: 'court',
        shortLabel: 'Courts',
        Icon: Scale,
        ...PALETTE.court,
      };
    case 'money':
      return {
        family: 'money',
        shortLabel: 'Money & Disclosures',
        Icon: Coins,
        ...PALETTE.money,
      };
    case 'oversight':
      return {
        family: 'agency',
        shortLabel: 'Oversight',
        Icon: ShieldAlert,
        ...PALETTE.agency,
      };
    default:
      return {
        family: 'agency',
        shortLabel: 'Federal Activity',
        Icon: Activity,
        ...PALETTE.agency,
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
