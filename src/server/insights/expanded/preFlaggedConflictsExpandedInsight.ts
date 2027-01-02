import type { InsightDashboard } from '../../../types/entities.ts';
import type { GraphEdgeRecord } from '../../../types/graph.ts';
import type { DataTableSection } from '../../../types/visualizations.ts';
import { SITE_NAME } from '../../../data/siteName.ts';
import { cleanRoleDetail, normalizeDisplayName } from '../../../utils/displayNormalization.ts';
import { knownIsoDate } from '../../../utils/recordDates.ts';
import { formatRelationshipLabel } from '../../../utils/formatters.ts';
import { directoryDestination } from '../../graph/graphIndexBuilders.ts';
import { namesOfOneEntity } from '../../tableFilterNames.ts';
import { countStat, shareOf } from '../insightStats.ts';
import { rankByLinkedRecords } from './entityLinkRankings.ts';
import type { ExpandedGraphHydrationContext } from './expandedGraphHelpers.ts';

export const FORMER_OFFICIALS_TABLE_ID = 'former-officials-table';
const FORMER_OFFICIAL_ROWS = 15;
const DISAGREEMENT_ROWS = 15;

const byNewestStart = (a: GraphEdgeRecord, b: GraphEdgeRecord): number =>
  (b.validFrom ?? '').localeCompare(a.validFrom ?? '') ||
  a.subjectLabel.localeCompare(b.subjectLabel);

/** The date as far as the source knows it. For a year-only date the stored day is a stand-in. */
const recordedDate = (edge: GraphEdgeRecord & { datePrecision?: string }): string =>
  (edge.validFrom && knownIsoDate(edge.validFrom, edge.datePrecision ?? 'exact_day')) || 'Not reported';

function formerOfficialsTable(
  jobs: GraphEdgeRecord[],
  ctx: ExpandedGraphHydrationContext
): DataTableSection {
  const { data, relationshipsTable } = ctx;
  return {
    id: FORMER_OFFICIALS_TABLE_ID,
    title: 'Former officials, newest disclosures first',
    subtitle: `Shows ${Math.min(FORMER_OFFICIAL_ROWS, jobs.length)} of ${jobs.length.toLocaleString('en-US')} past government jobs that people disclosed in lobbying filings.`,
    sourceTable: relationshipsTable,
    totalMatches: jobs.length,
    columns: [
      { key: 'person', label: 'Person' },
      { key: 'job', label: 'Past job' },
      { key: 'office', label: 'Worked for' },
      { key: 'disclosed', label: 'Disclosed', align: 'right', mono: true },
    ],
    rows: [...jobs]
      .sort(byNewestStart)
      .slice(0, FORMER_OFFICIAL_ROWS)
      .map((edge) => ({
        id: edge.key,
        cells: {
          person: normalizeDisplayName(edge.subjectLabel),
          job: cleanRoleDetail(edge.roleDetail, edge.subjectLabel) || 'Not reported',
          office: edge.objectLabel,
          disclosed: recordedDate(edge),
        },
        sortValues: { disclosed: edge.validFrom ?? '' },
        cellDestinations: {
          person: directoryDestination(data, edge.subjectId),
          office: directoryDestination(data, edge.objectId),
        },
      })),
  };
}

function disagreementsTable(
  base: InsightDashboard,
  disagreements: GraphEdgeRecord[],
  ctx: ExpandedGraphHydrationContext
): DataTableSection {
  return {
    ...base.tables[0],
    title: 'Records that conflict with another public record',
    subtitle: `Shows ${Math.min(DISAGREEMENT_ROWS, disagreements.length)} of ${disagreements.length.toLocaleString('en-US')} records. Current ones come first, then the newest.`,
    scopeNote:
      'Another public record gives a different name or date for the same thing. This is not a finding of wrongdoing.',
    sourceTable: ctx.relationshipsTable,
    totalMatches: disagreements.length,
    columns: [
      { key: 'subject', label: 'Person or organization' },
      { key: 'relType', label: 'Disputed link' },
      { key: 'object', label: 'Linked to' },
      { key: 'since', label: 'Since', mono: true },
      { key: 'status', label: 'Current?' },
    ],
    rows: [...disagreements]
      .sort((a, b) => Number(b.isCurrent ?? false) - Number(a.isCurrent ?? false) || byNewestStart(a, b))
      .slice(0, DISAGREEMENT_ROWS)
      .map((edge) => ({
        id: edge.key,
        cells: {
          subject: normalizeDisplayName(edge.subjectLabel),
          relType: formatRelationshipLabel(edge.relationshipType),
          object: normalizeDisplayName(edge.objectLabel),
          since: recordedDate(edge),
          status: edge.isCurrent ? 'Yes' : 'No',
        },
        sortValues: { since: edge.validFrom ?? '' },
        cellDestinations: {
          subject: directoryDestination(ctx.data, edge.subjectId),
          object: directoryDestination(ctx.data, edge.objectId),
        },
      })),
  };
}

export function hydratePreFlaggedConflictsInsight(
  base: InsightDashboard,
  ctx: ExpandedGraphHydrationContext
): InsightDashboard {
  const { data, relationshipSources, relationshipsTable, nowSuffix, entitiesDate } = ctx;
  const jobs = data.edges.filter((e) => e.relationshipType === 'former_official_of');
  const people = rankByLinkedRecords(data.edges, ['former_official_of'], 'subject');
  const offices = rankByLinkedRecords(data.edges, ['former_official_of'], 'object');
  const disagreements = data.edges.filter((e) => e.conflict);
  const current = disagreements.filter((e) => e.isCurrent).length;
  const officeCounts = new Map<string, { label: string; id: string; linked: Set<string> }>();
  const normalizedOfficeLabel = (raw: string): string => {
    const clean = raw.replace(/^The\s+/i, '').trim();
    if (/^(?:u\.?s\.?\s+)?house(?:\s+of\s+representatives)?$/i.test(clean)) return 'U.S. House of Representatives';
    if (/^(?:u\.?s\.?\s+)?senate$/i.test(clean)) return 'U.S. Senate';
    if (/^(?:u\.?s\.?\s+)?congress$/i.test(clean)) return 'U.S. Congress (chamber unspecified)';
    return raw;
  };
  for (const office of offices) {
    const label = normalizedOfficeLabel(office.label);
    const key = label.toLowerCase();
    const entry = officeCounts.get(key) ?? { label, id: office.id, linked: new Set<string>() };
    for (const personId of office.linked) entry.linked.add(String(personId));
    officeCounts.set(key, entry);
  }
  const mergedOffices = [...officeCounts.values()].sort((a, b) => b.linked.size - a.linked.size || a.label.localeCompare(b.label));
  const topOffice = mergedOffices[0];
  const isOneOffice = namesOfOneEntity(offices.map((o) => o.label));
  const topOfficeShare = topOffice ? shareOf(topOffice.linked.size, people.length) : null;
  const peopleCount = people.length.toLocaleString('en-US');
  const headline =
    topOffice && topOfficeShare != null
      ? `${Math.round(topOfficeShare)}% of the ${peopleCount} people who listed a past federal job in lobbying filings once worked for the ${topOffice.label.replace(/^The /, '')}`
      : `${disagreements.length.toLocaleString('en-US')} records conflict with another public record`;
  const summary = `${headline}. Separately, ${disagreements.length.toLocaleString('en-US')} records conflict with another public record${nowSuffix}. That is not a finding of misconduct.`;

  return {
    ...base,
    title: base.title,
    ddkTables: relationshipSources,
    dataSource: 'live',
    releaseId: data.entitiesRelease,
    updatedDate: entitiesDate,
    cardHeadline: headline,
    cardSummary: summary,
    plainSummary: summary,
    stats: [
      countStat({
        key: 'former-officials',
        label: 'Former officials',
        value: people.length,
        plainNote: `People who disclosed a past government job in a lobbying filing, ${jobs.length.toLocaleString('en-US')} jobs in all`,
        stafferNote: `${relationshipsTable} · former_official_of, distinct people`,
        targetSectionId: FORMER_OFFICIALS_TABLE_ID,
      }),
      ...(topOffice
        ? [
            countStat({
              key: 'top-former-employer',
              label: `From the ${topOffice.label.replace(/^The /, '')}`,
              value: topOffice.linked.size,
              plainNote: 'The most common past employer. One person can list several.',
              stafferNote: `${relationshipsTable} · former_official_of, distinct people`,
            }),
          ]
        : []),
      countStat({
        key: 'disagreements',
        label: 'Source disagreements',
        value: disagreements.length,
        scopeNote: 'Not ethics violations',
        plainNote: 'Records where two public sources give different values or dates',
        stafferNote: `${relationshipsTable} · conflict = true`,
      }),
      countStat({
        key: 'current-disagreements',
        label: 'Current source disagreements',
        value: current,
        scopeNote: `Out of ${disagreements.length.toLocaleString('en-US')} in total`,
        plainNote: 'Disagreements about a link that is still in effect',
        stafferNote: `${relationshipsTable} · conflict and is_current`,
      }),
    ],
    comparisonChart: {
      id: 'former-officials-by-office',
      title: 'Where former officials worked',
      subtitle: `People who disclosed a past job at each office in a lobbying filing${nowSuffix}. One person can count for several offices, and the records table lists every job.`,
      variant: 'horizontal',
      primarySeriesName: 'Former officials',
      unit: 'count',
      sourceTable: relationshipsTable,
      sourceAttribution: `Source: Senate Lobbying Disclosure Act (LDA) filings, matched by ${SITE_NAME}.`,
      points: mergedOffices.slice(0, 8).map((office) => ({
        label: office.label,
        primaryValue: office.linked.size,
        primaryLabel: `${office.linked.size.toLocaleString('en-US')} people`,
        destination: directoryDestination(data, office.id),
        tableFilter: isOneOffice(office.label)
          ? { tab: 'former', filter: normalizeDisplayName(office.label) }
          : undefined,
      })),
    },
    tables: [
      ...(jobs.length > 0 ? [formerOfficialsTable(jobs, ctx)] : []),
      disagreementsTable(base, disagreements, ctx),
    ],
  };
}
