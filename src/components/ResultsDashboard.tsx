import { useMemo, useState } from 'react';
import { Clock, ExternalLink, MapPin } from 'lucide-react';
import { BRANCH_META } from '../data/civicGraph';
import { ALL_CIVIC_RECORDS } from '../data/extendedCivicRecords';
import {
  CivicRecord,
  EntityArchetypeId,
  InsightDashboard,
  LiveDdkIndex,
  PrecomputedTrail,
  TopicLens,
} from '../types/civic';
import { computeDaysRemaining } from '../utils/activityFeed';
import { exportRecordToCsv } from '../utils/ddkBridge';
import { triggerFileDownload } from '../utils/downloadFile';
import {
  composeExistingCommentsUrl,
  composeSubmitCommentUrl,
} from '../utils/officialUrlComposer';
import { resolveCrossBranchLinks } from '../utils/search';
import { CatalogTablesBlock } from './blocks/CatalogTablesBlock';
import { ConnectedTrailsStrip } from './blocks/ConnectedTrailsStrip';
import { CrossBranchLinksBlock } from './blocks/CrossBranchLinksBlock';
import { DashboardShell } from './blocks/DashboardShell';
import { DataTableBlock } from './blocks/DataTableBlock';
import { NarrativeBriefBlock } from './blocks/NarrativeBriefBlock';
import { ProportionalBarBlock } from './blocks/ProportionalBarBlock';
import { ScorecardListBlock } from './blocks/ScorecardListBlock';
import { StageStepperBlock } from './blocks/StageStepperBlock';
import { TimelineFeedBlock } from './blocks/TimelineFeedBlock';
import { CivicLink } from './CivicLink';

interface ResultsDashboardProps {
  record: CivicRecord;
  precomputedTrails?: PrecomputedTrail[];
  searchQuery: string;
  onSearchQueryChange: (val: string) => void;
  onSubmitSearch: (query: string) => void;
  onOpenRecord: (record: CivicRecord) => void;
  onOpenInsight: (insight: InsightDashboard) => void;
  onOpenTopic: (topic: TopicLens) => void;
  onOpenArchetype?: (archetype: EntityArchetypeId, key: string) => void;
  onBack: () => void;
  backLabel: string;
  onOpenDdkDrawer: (tableName?: string, trailId?: string) => void;
  liveDdkIndex: LiveDdkIndex | null;
}

export function ResultsDashboard({
  record,
  precomputedTrails = [],
  searchQuery,
  onSearchQueryChange,
  onSubmitSearch,
  onOpenRecord,
  onOpenInsight,
  onOpenTopic,
  onOpenArchetype,
  onBack,
  backLabel,
  onOpenDdkDrawer,
  liveDdkIndex,
}: ResultsDashboardProps) {
  const [csvSaved, setCsvSaved] = useState(false);

  const meta = BRANCH_META[record.branch];
  const resolvedLinks = useMemo(
    () => resolveCrossBranchLinks(record, ALL_CIVIC_RECORDS),
    [record]
  );

  const recordsById = useMemo(
    () => new Map(ALL_CIVIC_RECORDS.map((r) => [r.id, r])),
    []
  );

  function handleOpenRecordId(recordId: string) {
    const target = recordsById.get(recordId);
    if (target) onOpenRecord(target);
  }

  function handleExportCsv() {
    const csv = exportRecordToCsv(record);
    triggerFileDownload(
      csv,
      `${record.id}-public-record.csv`,
      'text/csv;charset=utf-8'
    );
    setCsvSaved(true);
    setTimeout(() => setCsvSaved(false), 1800);
  }

  const topBanner = useMemo(() => {
    if (record.openComment && !record.lifecycle) {
      const daysLeft = computeDaysRemaining(record.openComment.closesDate);
      return (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#245c3a]/30 bg-[#f3f6f1] px-5 py-3.5 text-sm">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <span className="inline-flex items-center gap-1.5 font-semibold text-[#245c3a]">
              <Clock className="h-4 w-4" aria-hidden="true" />
              <span>
                Open for public comment · Closes in {daysLeft} days (
                {record.openComment.closesDate})
              </span>
            </span>
            <span className="font-mono text-xs text-[#4f6055] tabular-nums">
              <a
                href={composeExistingCommentsUrl(record.openComment)}
                target="_blank"
                rel="noopener noreferrer"
                title={`Read existing comments on docket ${record.openComment.docketId}`}
                className="underline decoration-[#bbcaba] underline-offset-2 hover:text-[#245c3a] hover:decoration-[#245c3a]"
              >
                {record.openComment.commentCount.toLocaleString('en-US')} public
                comments filed
              </a>{' '}
              · Docket{' '}
              <CivicLink
                text={record.openComment.docketId}
                colKey="docket"
                accent
                className="font-semibold"
              />
            </span>
          </div>
          <a
            href={composeSubmitCommentUrl(record.openComment)}
            target="_blank"
            rel="noopener noreferrer"
            title={`Submit a public comment for docket ${record.openComment.docketId}`}
            className="inline-flex items-center gap-1.5 rounded-md bg-[#245c3a] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#1b472c]"
          >
            <span>Submit public comment ({record.openComment.docketId})</span>
            <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
          </a>
        </div>
      );
    }

    if (record.zipCodes && record.zipCodes.length > 0) {
      return (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#dfe5dc] bg-[#f3f6f1]/80 px-5 py-3 text-xs text-[#3a4a40]">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <MapPin className="h-3.5 w-3.5 text-[#245c3a]" aria-hidden="true" />
            <span className="font-semibold text-[#1a211d]">
              Covered ZIP codes:
            </span>
            <span className="font-mono text-[#4f6055] flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
              {record.zipCodes.map((zip, idx) => (
                <span key={zip}>
                  <CivicLink text={zip} colKey="zip" accent />
                  {idx < record.zipCodes!.length - 1 ? ',' : ''}
                </span>
              ))}
            </span>
          </div>
          <span className="text-[11px] text-[#6c7d72]">
            Covers Census population data, congressional district boundaries,
            and federal spending in these ZIP codes
          </span>
        </div>
      );
    }

    return null;
  }, [record]);

  return (
    <DashboardShell
      backLabel={backLabel}
      onBack={onBack}
      searchQuery={searchQuery}
      onSearchQueryChange={onSearchQueryChange}
      onSubmitSearch={onSubmitSearch}
      onSelectRecord={onOpenRecord}
      onSelectInsight={onOpenInsight}
      onSelectTopic={onOpenTopic}
      kickerText={meta.label}
      kickerClassName={meta.textClass}
      metaItems={[
        record.kind,
        record.jurisdiction,
        `Updated ${record.updatedDate}`,
      ]}
      title={record.name}
      subtitle={record.subtitle}
      onOpenCatalogDrawer={() => onOpenDdkDrawer()}
      onExportCsv={handleExportCsv}
      csvSaved={csvSaved}
      stats={record.stats}
      topBanner={topBanner}
      mainColumn={
        <>
          {record.lifecycle && (
            <StageStepperBlock
              title={record.lifecycle.title}
              subtitle={record.lifecycle.subtitle}
              stages={record.lifecycle.stages}
              openComment={record.openComment}
            />
          )}

          <NarrativeBriefBlock
            plainSummary={record.plainSummary}
            whyItMatters={record.whyItMatters}
            takeaways={record.takeaways}
            identifiers={record.identifiers}
          />

          {precomputedTrails.length > 0 && (
            <ConnectedTrailsStrip
              trails={precomputedTrails}
              onInspectTrail={(trailId) => onOpenDdkDrawer(undefined, trailId)}
              onOpenRecordId={handleOpenRecordId}
              onOpenArchetype={onOpenArchetype}
            />
          )}

          <ProportionalBarBlock
            title={record.moneySectionTitle}
            note={record.moneySectionNote}
            items={record.moneyItems}
            barClass={meta.barClass}
          />

          {record.tables?.map((section) => (
            <DataTableBlock
              key={section.id}
              section={section}
              onOpenRecordId={handleOpenRecordId}
              onOpenCatalogTable={(tableName) => onOpenDdkDrawer(tableName)}
            />
          ))}

          <TimelineFeedBlock
            events={record.events}
            resetKey={record.id}
          />
        </>
      }
      sideRail={
        <>
          <CrossBranchLinksBlock
            selfBranch={record.branch}
            record={record}
            resolvedLinks={resolvedLinks}
            onOpenRecord={onOpenRecord}
          />

          <ScorecardListBlock
            title={record.scorecardSectionTitle}
            scorecards={record.scorecards}
          />

          <CatalogTablesBlock
            tables={record.ddkTables}
            liveDdkIndex={liveDdkIndex}
            onOpenCatalogDrawer={(tableName) => onOpenDdkDrawer(tableName)}
          />
        </>
      }
    />
  );
}
