import type { LiveActivityItem } from '../../../types/entities.ts';
import {
  composeFccFilingUrl,
  composeFccProceedingUrl,
} from '../../../utils/officialUrlComposer.ts';
import { NAME_NOT_SHOWN } from '../../../utils/organizationNames.ts';
import {
  FCC_FILINGS_BASE_COLUMNS,
  parseFccFilingRow,
  type ParsedFccFilingRow,
} from '../../core/fccFilings.ts';
import {
  clipActivityText,
  compareDescDate,
  parseStrictIsoDate,
  type ActivityStreamDefinition,
} from '../activityHelpers.ts';

function officeKey(name: string): string {
  return name.toLowerCase().replace(/&/g, 'and').replace(/\s+/g, ' ').trim();
}

/** FCC offices are the ones the filings themselves name as the handling bureau. */
function collectFccOfficeNames(rows: ParsedFccFilingRow[]): Set<string> {
  const names = new Set(['federal communications commission']);
  for (const row of rows) {
    for (const name of [row.firstBureauName, row.firstProceedingBureauName]) {
      if (name) names.add(officeKey(name));
    }
  }
  return names;
}

export function transformFccActivityRows(
  rows: Record<string, unknown>[],
  maxIsoDate?: string
): LiveActivityItem[] {
  const parsedRows = rows.map(parseFccFilingRow);
  const officeNames = collectFccOfficeNames(parsedRows);
  const valid = parsedRows
    .map((parsed) => {
      const filerName = parsed.firstFilerName === NAME_NOT_SHOWN ? '' : parsed.firstFilerName;
      const procDesc = parsed.firstProceedingDescription;
      const bureauName = parsed.firstBureauName || parsed.firstProceedingBureauName;
      const filedByFcc = !filerName || officeNames.has(officeKey(filerName));
      const headline =
        procDesc && filedByFcc
          ? procDesc
          : procDesc && filerName
            ? `${filerName}: ${procDesc}`
            : procDesc || filerName;
      return {
        submissionId: parsed.submissionId,
        name: headline,
        proc: parsed.firstProceedingName || parsed.firstProceedingId,
        bureau: bureauName,
        date: parseStrictIsoDate(parsed.rawDateReceived, maxIsoDate),
        subType: describeFilingType(parsed.submissionType),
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
      targetArchetype: r.proc ? 'fcc-proceeding' : 'federal-agency',
      targetKey: r.proc || 'Federal Communications Commission',
      ...(r.proc ? { relatedRecord: { archetype: 'federal-agency', key: 'Federal Communications Commission', label: 'Federal Communications Commission' } } : {}),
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

/** The FCC writes its filing types in capitals; "OTHER" says nothing a reader can use. */
function describeFilingType(type: string): string {
  const name = type.trim();
  if (!name || /^other$/i.test(name)) return 'Filing';
  return name === name.toUpperCase() ? name.charAt(0) + name.slice(1).toLowerCase() : name;
}

export const fccStream: ActivityStreamDefinition = {
  id: 'fcc',
  sourceName: 'FCC filings',
  table: 'fcc_filings',
  columns: [...FCC_FILINGS_BASE_COLUMNS],
  newestBy: 'date_received',
  maxRows: 20_000,
  hardCap: 20_000,
  transform: transformFccActivityRows,
};
