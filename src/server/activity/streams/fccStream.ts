import type { LiveActivityItem } from '../../../types/entities.ts';
import {
  composeFccFilingUrl,
  composeFccProceedingUrl,
} from '../../../utils/officialUrlComposer.ts';
import {
  FCC_FILINGS_BASE_COLUMNS,
  parseFccFilingRow,
} from '../../core/fccFilings.ts';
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
      const parsed = parseFccFilingRow(r);
      const filerName = parsed.firstFilerName;
      const procDesc = parsed.firstProceedingDescription;
      const bureauName = parsed.firstBureauName || parsed.firstProceedingBureauName;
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
        submissionId: parsed.submissionId,
        name: headline,
        proc: parsed.firstProceedingName || parsed.firstProceedingId,
        bureau: bureauName,
        date: parseStrictIsoDate(
          parsed.rawDateReceived || parsed.firstProceedingCreatedDate,
          maxIsoDate
        ),
        subType: parsed.submissionType || 'Filing',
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
      targetInsightId: 'fcc-filings',
      targetArchetype: 'federal-agency',
      targetKey: 'Federal Communications Commission',
      externalUrl: filingUrl,
      externalLabel: r.submissionId
        ? 'FCC ECFS filing'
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
  columns: [...FCC_FILINGS_BASE_COLUMNS],
  maxRows: 20_000,
  hardCap: 20_000,
  fromHead: true,
  transform: transformFccActivityRows,
};
