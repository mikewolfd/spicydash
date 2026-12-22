import type { LiveActivityItem } from '../../../types/entities.ts';
import { asString as str } from '../../../utils/civicPrimitives.ts';
import {
  clipActivityText,
  compareDescDate,
  parseStrictIsoDate,
  type ActivityStreamDefinition,
} from '../activityHelpers.ts';

export function transformFaraPrincipalActivityRows(
  rows: Record<string, unknown>[],
  maxIsoDate?: string
): LiveActivityItem[] {
  const valid = rows
    .map((r) => ({
      reg: str(r.registration_number),
      principal: str(r.principal_name),
      country: str(r.country),
      date: parseStrictIsoDate(r.registration_date, maxIsoDate),
      status: str(r.relationship_status),
    }))
    .filter((r) => r.principal && r.date)
    .sort((a, b) => compareDescDate(a.date, b.date));

  const items: LiveActivityItem[] = [];
  const seenFara = new Set<string>();
  let added = 0;
  for (const r of valid) {
    if (added >= 4) break;
    if (r.reg) {
      if (seenFara.has(r.reg)) continue;
      seenFara.add(r.reg);
    }
    const detailParts = [
      r.country,
      r.reg ? `Registration ${r.reg}` : '',
      r.status,
    ].filter(Boolean);
    items.push({
      id: `fara-${r.reg || `${r.date}-${added}`}`,
      date: r.date,
      branch: 'money',
      stream: 'money',
      title: clipActivityText(r.principal, 104),
      entityName: r.principal,
      entitySubtitle: r.country || 'FARA foreign principal',
      outcome: r.country,
      tone: 'neutral',
      plainDetail: detailParts.join(' · '),
      stafferCitation: `DOJ FARA | Reg #${r.reg || 'N/A'} | ${r.country}`,
      ddkTable: 'fara_foreign_principals',
      targetInsightId: 'foreign-agent-registrations',
      sourceBrowse: {
        url: 'https://efile.fara.gov/ords/fara/f?p=1381:1',
        publisher: 'DOJ FARA',
        label: 'Browse DOJ FARA registry',
      },
    });
    added++;
  }
  return items;
}

export const faraPrincipalsStream: ActivityStreamDefinition = {
  id: 'fara-principals',
  table: 'fara_foreign_principals',
  columns: [
    'registration_number',
    'principal_name',
    'country',
    'registration_date',
    'relationship_status',
  ],
  maxRows: 400,
  fromHead: true,
  transform: transformFaraPrincipalActivityRows,
};
