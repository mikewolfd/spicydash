import type { LiveActivityItem } from '../../../types/entities.ts';
import { asString as str } from '../../../utils/civicPrimitives.ts';
import { normalizeDisplayName } from '../../../utils/displayNormalization.ts';
import { titleCaseOrg } from '../../insights/core/coreTypes.ts';
import {
  clipActivityText,
  compareDescDate,
  parseStrictIsoDate,
  type ActivityStreamDefinition,
} from '../activityHelpers.ts';

const RELATIONSHIP_STATUS_LABELS: Record<string, string> = {
  no_termination_reported: 'No end date reported',
  terminated: 'Ended',
};

export function transformFaraPrincipalActivityRows(
  rows: Record<string, unknown>[],
  maxIsoDate?: string,
  registrantRows: Record<string, unknown>[] = []
): LiveActivityItem[] {
  const agentByRegistration = new Map(
    registrantRows.map((r) => [str(r.registration_number), str(r.registrant_name)])
  );
  const valid = rows
    .map((r) => ({
      reg: str(r.registration_number),
      rawPrincipal: str(r.principal_name),
      country: normalizeDisplayName(str(r.country)),
      date: parseStrictIsoDate(r.registration_date, maxIsoDate),
      status: RELATIONSHIP_STATUS_LABELS[str(r.relationship_status)] ?? '',
    }))
    .filter((r) => r.rawPrincipal && r.date)
    .sort((a, b) => compareDescDate(a.date, b.date));

  const items: LiveActivityItem[] = [];
  const seenPairs = new Set<string>();
  for (const r of valid) {
    if (items.length >= 4) break;
    // One firm registers for each foreign client separately, so the pair is the record.
    const pairKey = `${r.reg}::${r.rawPrincipal.toLowerCase()}`;
    if (seenPairs.has(pairKey)) continue;
    seenPairs.add(pairKey);
    const principal = titleCaseOrg(r.rawPrincipal);
    const agentAsFiled = agentByRegistration.get(r.reg);
    const agent = agentAsFiled ? titleCaseOrg(agentAsFiled) : '';
    const detailParts = [
      r.country,
      agent ? `Represented in the U.S. by ${agent}` : '',
      r.status,
    ].filter(Boolean);
    items.push({
      id: `fara-${pairKey}`,
      date: r.date,
      branch: 'money',
      stream: 'money',
      title: clipActivityText(principal, 104),
      entityName: principal,
      entitySubtitle: r.country || 'Foreign client',
      outcome: r.country,
      tone: 'neutral',
      plainDetail: detailParts.join(' · '),
      stafferCitation: `DOJ FARA | Reg #${r.reg || 'N/A'} | ${r.country}`,
      ddkTable: 'fara_foreign_principals',
      targetInsightId: 'foreign-agent-registrations',
      targetArchetype: r.reg ? 'foreign-principal' : undefined,
      targetKey: r.reg ? `${r.reg}::${r.rawPrincipal}` : undefined,
      sourceBrowse: {
        url: 'https://efile.fara.gov/ords/fara/f?p=1381:1',
        publisher: 'DOJ FARA',
        label: 'Browse DOJ FARA registry',
      },
    });
  }
  return items;
}

export const faraPrincipalsStream: ActivityStreamDefinition = {
  id: 'fara-principals',
  sourceName: 'foreign agent registrations',
  table: 'fara_foreign_principals',
  columns: [
    'registration_number',
    'principal_name',
    'country',
    'registration_date',
    'relationship_status',
  ],
  related: {
    table: 'fara_registrants',
    columns: ['registration_number', 'registrant_name'],
  },
  newestBy: 'registration_date',
  maxRows: 400,
  transform: transformFaraPrincipalActivityRows,
};
