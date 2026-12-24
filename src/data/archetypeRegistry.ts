import type {
  ArchetypeEngineGroup,
  EntityArchetypeId,
  InsightPillar,
} from '../types/navigation.ts';
import { fromDefinitions } from './recordDefinitions.ts';

export interface ArchetypeSpec {
  id: EntityArchetypeId;
  label: string;
  engineGroup: ArchetypeEngineGroup;
  /** Main release table the profile reads; used as the last source caption. */
  servingTable: string;
  catalogs: ('refspec' | 'spicyentities' | 'spicygov' | 'congressional-tech')[];
  supportsParentRollup: boolean;
  sampleKey: string;
  sampleLabel: string;
  curatedRecordId?: string;
  /** Never set or shown. Delete once graphKernel.test.ts no longer reads it. */
  description?: string;
}

export const ENGINE_GROUP_META: Record<
  ArchetypeEngineGroup,
  { label: string }
> = {
  people: {
    label: 'People',
  },
  organizations: {
    label: 'Organizations and agencies',
  },
  'legal-policy': {
    label: 'Laws, rules, and policy',
  },
  geography: {
    label: 'Places and districts',
  },
};

export const ALL_ARCHETYPES: ArchetypeSpec[] = [
  // People
  {
    id: 'member-of-congress',
    label: 'Member of Congress',
    engineGroup: 'people',
    servingTable: 'members',
    catalogs: ['spicyentities', 'spicygov', 'congressional-tech'],
    supportsParentRollup: false,
    sampleKey: 'committee_member_of',
    sampleLabel: 'Members of Congress',
  },
  {
    id: 'federal-judge',
    label: 'Federal judge and justice',
    engineGroup: 'people',
    servingTable: 'fjc_judges',
    catalogs: ['spicyentities', 'spicygov'],
    supportsParentRollup: false,
    sampleKey: 'federal_judge',
    sampleLabel: 'Federal judges and justices',
  },
  {
    id: 'executive-official',
    label: 'Executive official and nominee',
    engineGroup: 'people',
    servingTable: 'spicyentities.projected_relationships',
    catalogs: ['spicyentities', 'spicygov', 'refspec', 'congressional-tech'],
    supportsParentRollup: false,
    sampleKey: 'former_official_of',
    sampleLabel: 'Former agency officials',
  },
  {
    id: 'lobbyist-witness',
    label: 'Lobbyist, witness, and foreign agent',
    engineGroup: 'people',
    servingTable: 'spicyentities.projected_relationships',
    catalogs: ['spicyentities', 'spicygov', 'congressional-tech'],
    supportsParentRollup: false,
    sampleKey: 'witness_lobbyist',
    sampleLabel: 'Witnesses and registered lobbyists',
  },
  {
    id: 'corporate-insider',
    label: 'Corporate insider and 10% owner',
    engineGroup: 'people',
    servingTable: 'spicyentities.projected_relationships',
    catalogs: ['spicyentities', 'spicygov'],
    supportsParentRollup: false,
    sampleKey: 'director_of',
    sampleLabel: 'Interlocking board directors',
  },
  {
    id: 'healthcare-provider',
    label: 'Healthcare provider and physician',
    engineGroup: 'people',
    servingTable: 'cms_medicare_provider',
    catalogs: ['spicyentities', 'spicygov'],
    supportsParentRollup: false,
    sampleKey: 'npi-medicare-provider',
    sampleLabel: 'Medicare provider NPI profile',
  },

  // Organizations & Institutions
  {
    id: 'corporate-family',
    label: 'Company and parent group',
    engineGroup: 'organizations',
    servingTable: 'spicyentities.projected_relationships',
    catalogs: ['spicyentities', 'spicygov'],
    supportsParentRollup: true,
    sampleKey: 'Eli Lilly and Company',
    sampleLabel: 'Eli Lilly and Company',
  },
  {
    id: 'nonprofit-527',
    label: 'Nonprofit, foundation, and 527 group',
    engineGroup: 'organizations',
    servingTable: 'irs527_form8871',
    catalogs: ['spicyentities', 'spicygov'],
    supportsParentRollup: true,
    sampleKey: 'irs527-organizations',
    sampleLabel: 'Tax-exempt and 527 organizations',
  },
  {
    id: 'pac-committee',
    label: 'PAC, Super PAC, and joint fundraising',
    engineGroup: 'organizations',
    servingTable: 'fec_committees',
    catalogs: ['spicyentities', 'spicygov'],
    supportsParentRollup: true,
    sampleKey: 'connected_organization',
    sampleLabel: 'Corporate and Super PAC network',
  },
  {
    id: 'hospital-research',
    label: 'Universities, hospitals and research centers',
    engineGroup: 'organizations',
    servingTable: 'hospital_cost_reports',
    catalogs: ['spicyentities', 'spicygov'],
    supportsParentRollup: true,
    sampleKey: 'teaching-hospitals',
    sampleLabel: 'Universities, hospitals and research centers',
  },
  {
    id: 'federal-agency',
    label: 'Federal agency',
    engineGroup: 'organizations',
    servingTable: 'refspec.agency-registry-organizations',
    catalogs: ['refspec', 'spicyentities', 'spicygov'],
    supportsParentRollup: false,
    sampleKey: 'urn:ref:federal-register-agency:145',
    sampleLabel: 'Environmental Protection Agency',
  },
  {
    id: 'foreign-principal',
    label: 'Foreign client and country',
    engineGroup: 'organizations',
    servingTable: 'fara_foreign_principals',
    catalogs: ['spicygov', 'spicyentities'],
    supportsParentRollup: false,
    sampleKey: 'fara-foreign-principals',
    sampleLabel: 'Foreign client registry',
  },
  {
    id: 'congressional-committee',
    label: 'Congressional committee',
    engineGroup: 'organizations',
    servingTable: 'congressional-tech.committees',
    catalogs: ['spicygov', 'spicyentities', 'congressional-tech'],
    supportsParentRollup: false,
    sampleKey: 'Committee on Commerce, Science, and Transportation',
    sampleLabel: 'Senate Commerce, Science, and Transportation',
  },

  // Legal, Policy & Concepts
  {
    id: 'popular-act',
    label: 'Major federal law',
    engineGroup: 'legal-policy',
    servingTable: 'refspec.usc-popular-names',
    catalogs: ['refspec', 'spicygov'],
    supportsParentRollup: false,
    sampleKey: 'Clean Water Act',
    sampleLabel: 'Clean Water Act',
  },
  {
    id: 'usc-section',
    label: 'U.S. Code title and section',
    engineGroup: 'legal-policy',
    servingTable: 'refspec.usc-popular-names',
    catalogs: ['refspec', 'spicygov'],
    supportsParentRollup: false,
    sampleKey: '33 U.S.C. 1251',
    sampleLabel: '33 U.S.C. 1251 (water pollution)',
  },
  {
    id: 'bill-diff',
    label: 'Bill and text changes',
    engineGroup: 'legal-policy',
    servingTable: 'congress_bills',
    catalogs: ['spicygov', 'refspec', 'congressional-tech'],
    supportsParentRollup: false,
    sampleKey: 'hr815-118',
    sampleLabel: 'H.R. 815 (118th Congress)',
  },
  {
    id: 'federal-rule',
    label: 'Federal rule, docket, and CFR',
    engineGroup: 'legal-policy',
    servingTable: 'oira_reviews',
    catalogs: ['spicygov', 'refspec', 'spicyentities'],
    supportsParentRollup: false,
    sampleKey: '2060-AV09',
    sampleLabel: 'EPA rulemaking docket (RIN 2060-AV09)',
  },
  {
    id: 'executive-order',
    label: 'Executive order and White House action',
    engineGroup: 'legal-policy',
    servingTable: 'executive_order_observations',
    catalogs: ['spicygov', 'refspec'],
    supportsParentRollup: false,
    sampleKey: 'eo-12866',
    sampleLabel: 'Executive Order 12866 (regulatory review)',
  },
  {
    id: 'court-case',
    label: 'Court case and SCOTUS precedent',
    engineGroup: 'legal-policy',
    servingTable: 'scdb_cases',
    catalogs: ['spicygov', 'spicyentities', 'refspec'],
    supportsParentRollup: false,
    sampleKey: 'Loper Bright Enterprises v. Raimondo',
    sampleLabel: 'Loper Bright Enterprises v. Raimondo',
  },
  {
    id: 'court',
    label: 'Court',
    engineGroup: 'organizations',
    servingTable: 'spicyentities.projected_relationships',
    catalogs: ['spicyentities', 'spicygov'],
    supportsParentRollup: false,
    sampleKey: 'org:6c6ab6a741ef4ab8',
    sampleLabel: 'Supreme Court of the United States',
  },
  {
    id: 'hearing-video',
    label: 'Congressional hearing and video room',
    engineGroup: 'legal-policy',
    servingTable: 'hearing_transcripts',
    catalogs: ['congressional-tech', 'spicyentities', 'spicygov'],
    supportsParentRollup: false,
    sampleKey: 'Committee on Commerce, Science, and Transportation',
    sampleLabel: 'Congressional hearing witness room',
  },
  {
    id: 'atlas-concept',
    label: 'Policy topic',
    engineGroup: 'legal-policy',
    servingTable: 'refspec.atlas-concepts',
    catalogs: ['refspec', 'spicygov'],
    supportsParentRollup: false,
    sampleKey: 'Energy',
    sampleLabel: 'Energy policy topic',
  },

  ...Object.values(
    fromDefinitions(({ label, engineGroup, table, sample }, id): ArchetypeSpec => ({
      id,
      label,
      engineGroup,
      servingTable: table,
      catalogs: ['spicygov'],
      supportsParentRollup: false,
      sampleKey: sample.key,
      sampleLabel: sample.label,
    }))
  ),

  // Geography
  {
    id: 'place-district',
    label: 'District, county, and ZIP code',
    engineGroup: 'geography',
    servingTable: 'census_acs_congressional_district_observations',
    catalogs: ['spicygov', 'spicyentities', 'refspec'],
    supportsParentRollup: false,
    sampleKey: 'District of Columbia',
    sampleLabel: 'District of Columbia federal footprint',
  },
];

export const PILLAR_ORDER: InsightPillar[] = [
  'fiscal',
  'money',
  'ethics',
  'legislation',
  'rulemaking',
  'healthcare',
  'courts',
  'reference',
];
