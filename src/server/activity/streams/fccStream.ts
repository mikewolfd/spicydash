import type { LiveActivityItem } from '../../../types/civic.ts';
import { asString as str } from '../../../utils/civicPrimitives.ts';
import {
  composeFccFilingUrl,
  composeFccProceedingUrl,
} from '../../../utils/officialUrlComposer.ts';
import {
  clipActivityText,
  compareDescDate,
  parseStrictIsoDate,
  type ActivityStreamDefinition,
} from '../activityHelpers.ts';

export function transformFccActivityRows(
  rows: Record<string, unknown>[],
  maxIsoDate?: string
): LiveActivityItem[] {
  const valid = rows
    .map((r) => {
      const procs = Array.isArray(r.proceedings)
        ? (r.proceedings as Record<string, unknown>[])
        : [];
      const filers = Array.isArray(r.filers)
        ? (r.filers as Record<string, unknown>[])
        : [];
      const bureaus = Array.isArray(r.bureaus)
        ? (r.bureaus as Record<string, unknown>[])
        : [];
      const firstProc = procs[0] ?? {};
      const firstFiler = filers[0] ?? {};
      const firstBureau = bureaus[0] ?? {};
      const filerName = str(firstFiler.name);
      const procDesc = str(firstProc.description_display || firstProc.description);
      const bureauName = str(firstBureau.name || firstProc.bureau_name);
      const isBareBureau =
        !filerName ||
        (bureauName && filerName.toLowerCase() === bureauName.toLowerCase()) ||
        /\b(?:bureau|office of|division|commission)\b/i.test(filerName);
      const headline =
        procDesc && isBareBureau
          ? procDesc
          : procDesc && filerName
            ? `${filerName}: ${procDesc}`
            : procDesc || filerName;
      return {
        submissionId: str(r.id_submission),
        name: headline,
        proc: str(firstProc.name || firstProc.id_proceeding),
        bureau: bureauName,
        date: parseStrictIsoDate(r.date_received || firstProc.created_date, maxIsoDate),
        subType: str(r.submission_type, 'Filing'),
      };
    })
    .filter((r) => r.name && r.date)
    .sort((a, b) => compareDescDate(a.date, b.date));

  const items: LiveActivityItem[] = [];
  const seenSub = new Set<string>();
  let added = 0;
  for (const r of valid) {
    if (added >= 4) break;
    if (r.submissionId) {
      if (seenSub.has(r.submissionId)) continue;
      seenSub.add(r.submissionId);
    }
    const detailParts = [
      r.bureau ? `FCC ${r.bureau}` : 'Federal Communications Commission',
      r.proc ? `Docket ${r.proc}` : '',
      r.subType,
    ].filter(Boolean);
    const filingUrl = r.submissionId
      ? composeFccFilingUrl(r.submissionId)
      : r.proc
        ? composeFccProceedingUrl(r.proc)
        : undefined;
    items.push({
      id: `fcc-${r.submissionId || `${r.date}-${added}`}`,
      date: r.date,
      branch: 'executive',
      stream: 'rulemaking',
      title: clipActivityText(r.name, 114),
      entityName: 'Federal Communications Commission',
      entitySubtitle: r.bureau || 'FCC ECFS',
      outcome: r.proc ? `Docket ${r.proc}` : r.subType,
      tone: 'neutral',
      plainDetail: detailParts.join(' · '),
      stafferCitation: `FCC ECFS | Proceeding ${r.proc || 'N/A'} | ${r.subType}`,
      ddkTable: 'fcc_filings',
      targetInsightId: 'insight-telecom-independent',
      targetArchetype: 'federal-agency',
      targetKey: 'Federal Communications Commission',
      externalUrl: filingUrl,
      externalLabel: r.submissionId
        ? 'FCC ECFS Filing'
        : r.proc
          ? 'FCC ECFS'
          : undefined,
    });
    added++;
  }
  return items;
}

export const fccStream: ActivityStreamDefinition = {
  id: 'fcc',
  table: 'fcc_filings',
  columns: [
    'id_submission',
    'proceedings',
    'filers',
    'bureaus',
    'date_received',
    'submission_type',
  ],
  maxRows: 20_000,
  hardCap: 20_000,
  transform: transformFccActivityRows,
};
