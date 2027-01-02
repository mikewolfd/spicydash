/**
 * Key operative statutory sections for landmark federal laws whose Popular Name table row points
 * only to the act's opening section. Citations are verified against the codified U.S. Code.
 */
export interface OperativeSectionEntry {
  actSection: string;
  uscKey: string;
  citation: string;
  summary: string;
}

const VOTING_RIGHTS_ACT_SECTIONS: readonly OperativeSectionEntry[] = [
  { actSection: 'Sec. 2', uscKey: '52-usc-10301', citation: '52 U.S.C. § 10301', summary: 'Denial or abridgement of right to vote on account of race or color' },
  { actSection: 'Sec. 3', uscKey: '52-usc-10302', citation: '52 U.S.C. § 10302', summary: 'Proceeding to enforce the right to vote (judicial remedies and bail-in)' },
  { actSection: 'Sec. 4', uscKey: '52-usc-10303', citation: '52 U.S.C. § 10303', summary: 'Suspension of the use of tests or devices and coverage formula' },
  { actSection: 'Sec. 5', uscKey: '52-usc-10304', citation: '52 U.S.C. § 10304', summary: 'Alteration of voting qualifications (preclearance requirement)' },
  { actSection: 'Sec. 11(b)', uscKey: '52-usc-10307', citation: '52 U.S.C. § 10307', summary: 'Prohibited acts, including voter intimidation, threats, or coercion (subsection (b))' },
  { actSection: 'Sec. 203', uscKey: '52-usc-10503', citation: '52 U.S.C. § 10503', summary: 'Bilingual election requirements and language assistance' },
];

const NVRA_SECTIONS: readonly OperativeSectionEntry[] = [
  { actSection: 'Sec. 2', uscKey: '52-usc-20501', citation: '52 U.S.C. § 20501', summary: 'Findings and purposes' },
  { actSection: 'Sec. 3', uscKey: '52-usc-20502', citation: '52 U.S.C. § 20502', summary: 'Definitions' },
  { actSection: 'Sec. 4', uscKey: '52-usc-20503', citation: '52 U.S.C. § 20503', summary: 'National procedures for voter registration for elections for Federal office' },
  { actSection: 'Sec. 5', uscKey: '52-usc-20504', citation: '52 U.S.C. § 20504', summary: 'Simultaneous application for voter registration and driver’s license' },
  { actSection: 'Sec. 6', uscKey: '52-usc-20505', citation: '52 U.S.C. § 20505', summary: 'Mail voter registration' },
  { actSection: 'Sec. 7', uscKey: '52-usc-20506', citation: '52 U.S.C. § 20506', summary: 'Voter registration agencies' },
  { actSection: 'Sec. 8', uscKey: '52-usc-20507', citation: '52 U.S.C. § 20507', summary: 'Administration of voter registration and list-maintenance limits' },
  { actSection: 'Sec. 9', uscKey: '52-usc-20508', citation: '52 U.S.C. § 20508', summary: 'Federal coordination and regulations' },
  { actSection: 'Sec. 10', uscKey: '52-usc-20509', citation: '52 U.S.C. § 20509', summary: 'Designation of chief State election official' },
  { actSection: 'Sec. 11', uscKey: '52-usc-20510', citation: '52 U.S.C. § 20510', summary: 'Civil enforcement and private right of action' },
  { actSection: 'Sec. 12', uscKey: '52-usc-20511', citation: '52 U.S.C. § 20511', summary: 'Criminal penalties' },
];

const OPERATIVE_SECTIONS_BY_LAW: Readonly<Record<string, readonly OperativeSectionEntry[]>> = {
  'voting rights act of 1965': VOTING_RIGHTS_ACT_SECTIONS,
  'national voter registration act of 1993': NVRA_SECTIONS,
};

export function findOperativeSectionsForAct(displayName: string): readonly OperativeSectionEntry[] {
  const normalized = displayName.trim().toLowerCase().replace(/^the\s+/, '').replace(/\s+/g, ' ');
  return OPERATIVE_SECTIONS_BY_LAW[normalized] ?? [];
}
