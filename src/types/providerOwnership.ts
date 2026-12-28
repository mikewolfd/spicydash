import type { Attribution } from './recordEvidence.ts';
import type { EvidenceGrade } from './spicyEntities.ts';

export interface ProviderLink {
  from: string;
  to: string;
  role: string;
  date: string;
  grade: EvidenceGrade | 'as-filed';
  assumedOpen: boolean;
  excluded?: boolean;
  credits?: Attribution[];
}
