import { useRef, type KeyboardEvent } from 'react';
import {
  isCampaignRelationship,
  isCampaignStat,
  isCampaignTable,
  MEMBER_CAMPAIGN_FIREWALL,
} from '../../data/complianceNotices';
import type { RoleFilterOption } from '../../hooks/useArchetypeDossier';
import { useUrlWidgetParam } from '../../hooks/useUrlWidgetParams';
import type { LiveArchetypeDossier, MemberCampaignSection } from '../../types/entities';
import type { EntityRelationshipsPageResponse, GraphEdgeRecord } from '../../types/graph';
import type { DataTableSection } from '../../types/visualizations';
import { formatReadableDate } from '../../utils/homepageFormatting';
import { formatEdgeDates, groupProfileRelationships, type GroupedRelationship } from '../../utils/relationshipGrouping';
import { formatRelationshipLabel } from '../../utils/formatters';
import { ActionDestination } from '../ActionDestination';
import { Card } from '../ui/Card';
import { ExternalLink } from '../ui/ExternalLink';
import { Notice } from '../ui/Notice';
import { StatGrid } from '../ui/StatGrid';
import { StatTile } from '../ui/StatTile';
import { StatutoryNotice } from '../ui/StatutoryNotice';
import { DossierEvidenceTable } from './DossierEvidenceTable';
import { MoreConnectionsSection } from './MoreConnectionsSection';

export type MemberRecordView = 'official' | 'campaign';

export const MEMBER_OFFICIAL_PANEL_ID = 'member-official-panel';
export const MEMBER_CAMPAIGN_PANEL_ID = 'member-campaign-panel';
export const MEMBER_OFFICIAL_TAB_ID = 'member-official-tab';
export const MEMBER_CAMPAIGN_TAB_ID = 'member-campaign-tab';

function isFecIdentifier(ident: LiveArchetypeDossier['identifiers'][number]): boolean {
  return ident.system === 'fec_candidate' || /^fec\s+candidate/i.test(ident.label);
}

function isFecDdkTable(ref: LiveArchetypeDossier['ddkTables'][number]): boolean {
  return ref.tableName.trim().toLowerCase().startsWith('fec_') &&
    ref.tableName.trim().toLowerCase() !== 'fec_election_results';
}

/**
 * Strips FEC candidate IDs, campaign finance stats/tables, and campaign relationship edges
 * from a Member of Congress dossier so the default Official Congressional Record view never
 * blends campaign fundraising into official congressional sections (House Rule XXIII / Senate Ethics).
 * Also protects against older serialized JSON payloads built before `campaignSection` existed.
 */
export function filterOfficialMemberDossier(dossier: LiveArchetypeDossier): LiveArchetypeDossier {
  if (dossier.archetype !== 'member-of-congress') return dossier;
  return {
    ...dossier,
    identifiers: dossier.identifiers.filter((ident) => !isFecIdentifier(ident)),
    stats: dossier.stats.filter((st) => !isCampaignStat(st)),
    tables: dossier.tables.filter((tbl) => !isCampaignTable(tbl.sourceTable, tbl.id)),
    relationships: dossier.relationships.filter((edge) => !isCampaignRelationship(edge.relationshipType)),
    ddkTables: dossier.ddkTables.filter((ref) => !isFecDdkTable(ref)),
  };
}

/**
 * Filters `RecordOpening` identifiers for the Official header even while the full dossier loads.
 */
export function filterOfficialMemberIdentifiers(
  archetype: LiveArchetypeDossier['archetype'],
  identifiers: LiveArchetypeDossier['identifiers']
): LiveArchetypeDossier['identifiers'] {
  if (archetype !== 'member-of-congress') return identifiers;
  return identifiers.filter((ident) => !isFecIdentifier(ident));
}

/**
 * Returns the segregated Campaign & Political Filings payload for a Member of Congress,
 * pulling from `dossier.campaignSection` or falling back to legacy inline fields if present.
 */
export function extractMemberCampaignSection(dossier: LiveArchetypeDossier): MemberCampaignSection {
  if (dossier.campaignSection) return dossier.campaignSection;
  const fecIdent = dossier.identifiers.find(isFecIdentifier);
  const candidateId = fecIdent?.value.trim().toUpperCase() || undefined;
  return {
    candidateId,
    priorCandidateIds: [],
    candidateUrl: candidateId
      ? fecIdent?.href || `https://www.fec.gov/data/candidate/${encodeURIComponent(candidateId)}/`
      : undefined,
    stats: dossier.stats.filter(isCampaignStat),
    tables: dossier.tables.filter((tbl) => isCampaignTable(tbl.sourceTable, tbl.id)),
    ddkTables: dossier.ddkTables.filter(isFecDdkTable),
  };
}

/** URL-synced Official vs. opt-in Campaign view switch (always defaults to Official). */
export function useMemberRecordView(): [MemberRecordView, (view: MemberRecordView) => void] {
  const [raw, setRaw] = useUrlWidgetParam('view', 'official');
  const view: MemberRecordView = raw === 'campaign' ? 'campaign' : 'official';
  return [view, (next) => setRaw(next === 'campaign' ? 'campaign' : '')];
}

export function MemberRecordTabList({
  activeView,
  onChangeView,
}: {
  activeView: MemberRecordView;
  onChangeView: (view: MemberRecordView) => void;
}) {
  const officialRef = useRef<HTMLButtonElement>(null);
  const campaignRef = useRef<HTMLButtonElement>(null);

  const handleKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    let next: MemberRecordView | null = null;
    if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
      next = activeView === 'official' ? 'campaign' : 'official';
    } else if (e.key === 'Home') {
      next = 'official';
    } else if (e.key === 'End') {
      next = 'campaign';
    }
    if (!next) return;
    e.preventDefault();
    onChangeView(next);
    (next === 'official' ? officialRef : campaignRef).current?.focus();
  };

  const tabClass = (selected: boolean, isCampaign: boolean) =>
    `min-h-11 rounded-md border px-3.5 py-2 text-left text-sm font-semibold transition-colors cursor-pointer ${
      selected
        ? isCampaign
          ? 'border-warn-line bg-warn-bg text-warn-ink'
          : 'border-accent-line bg-card text-ink'
        : 'border-line bg-subtle text-ink-secondary hover:border-line-strong hover:text-ink'
    }`;

  return (
    <div
      role="tablist"
      aria-label="Member record sections"
      onKeyDown={handleKeyDown}
      className="flex flex-col sm:flex-row gap-2 rounded-lg border border-line bg-subtle p-1.5"
    >
      <button
        ref={officialRef}
        id={MEMBER_OFFICIAL_TAB_ID}
        type="button"
        role="tab"
        aria-selected={activeView === 'official'}
        aria-controls={MEMBER_OFFICIAL_PANEL_ID}
        tabIndex={activeView === 'official' ? 0 : -1}
        onClick={() => onChangeView('official')}
        className={tabClass(activeView === 'official', false)}
      >
        {MEMBER_CAMPAIGN_FIREWALL.officialTabLabel}
      </button>
      <button
        ref={campaignRef}
        id={MEMBER_CAMPAIGN_TAB_ID}
        type="button"
        role="tab"
        aria-selected={activeView === 'campaign'}
        aria-controls={MEMBER_CAMPAIGN_PANEL_ID}
        tabIndex={activeView === 'campaign' ? 0 : -1}
        onClick={() => onChangeView('campaign')}
        className={tabClass(activeView === 'campaign', true)}
      >
        {MEMBER_CAMPAIGN_FIREWALL.campaignTabLabel}
      </button>
    </div>
  );
}

function isOfficialEdge(edge: GraphEdgeRecord): boolean {
  return !isCampaignRelationship(edge.relationshipType);
}

/**
 * Filters async `/relationships` pagination results, role filter chips, and grouped rows so
 * FEC campaign edges never leak into the Official Congressional Record view even after load.
 */
export function filterOfficialMemberRelationships(input: {
  dossier: LiveArchetypeDossier;
  relPageData: EntityRelationshipsPageResponse | null;
  roleFilterOptions: RoleFilterOption[];
  groupedRelationships: GroupedRelationship[];
}): {
  relPageData: EntityRelationshipsPageResponse | null;
  roleFilterOptions: RoleFilterOption[];
  groupedRelationships: GroupedRelationship[];
} {
  if (input.dossier.archetype !== 'member-of-congress') return input;
  const relPageData = input.relPageData
    ? (() => {
        const officialEdges = input.relPageData.relationships.filter(isOfficialEdge);
        const removedCount = input.relPageData.relationships.length - officialEdges.length;
        return {
          ...input.relPageData,
          relationships: officialEdges,
          roleCounts: input.relPageData.roleCounts.filter((rc) => !isCampaignRelationship(rc.role)),
          totalRelationships: Math.max(0, input.relPageData.totalRelationships - removedCount),
          filteredTotal: Math.max(0, input.relPageData.filteredTotal - removedCount),
        };
      })()
    : null;
  const roleFilterOptions = input.roleFilterOptions.filter(
    (opt) => opt.id === 'all' || !isCampaignRelationship(opt.id)
  );
  const activeEdges = relPageData ? relPageData.relationships : input.dossier.relationships.filter(isOfficialEdge);
  const groupedRelationships = groupProfileRelationships(activeEdges, {
    dossierKey: input.dossier.key,
    graphNodeId: input.dossier.graphNodeId,
    canonicalId: relPageData?.key,
    selfTitle: input.dossier.title,
  });
  return { relPageData, roleFilterOptions, groupedRelationships };
}

function campaignEdgesToTable(
  edges: GraphEdgeRecord[],
  destinations: LiveArchetypeDossier['destinations'],
  selfIds: ReadonlySet<string>
): DataTableSection | null {
  const campaignEdges = edges.filter((e) => isCampaignRelationship(e.relationshipType));
  if (campaignEdges.length === 0) return null;
  return {
    id: 'member-campaign-committees',
    title: 'Linked campaign committees and PACs',
    subtitle:
      'Campaign committees, leadership PACs, joint fundraising committees, and outside spending linked in FEC records. Separate from official congressional duties.',
    sourceTable: 'fec_committees',
    totalMatches: campaignEdges.length,
    columns: [
      { key: 'committee', label: 'Committee or organization' },
      { key: 'relation', label: 'FEC relationship' },
      { key: 'dates', label: 'Dates or status', mono: true },
      { key: 'detail', label: 'Detail' },
    ],
    rows: campaignEdges.map((edge) => {
      const selfIsObject = selfIds.has(edge.objectId.toLowerCase());
      const counterpartId = selfIsObject ? edge.subjectId : edge.objectId;
      const targetName = selfIsObject
        ? edge.subjectLabel || edge.objectLabel
        : edge.objectLabel || edge.subjectLabel;
      const dest = destinations?.[counterpartId];
      return {
        id: edge.key,
        cells: {
          committee: targetName,
          relation: formatRelationshipLabel(edge.relationshipType),
          dates: formatEdgeDates(edge, 'Not reported'),
          detail: edge.roleDetail || '—',
        },
        ...(dest ? { cellDestinations: { committee: dest } } : {}),
      };
    }),
  };
}

/**
 * Opt-in boxed Campaign & Political Filings view (House Rule XXIII / Senate Ethics firewall).
 * Mounted only when the user explicitly selects the Campaign tab or `?view=campaign`.
 */
export function MemberCampaignPanel({
  dossier,
  relPageData,
  entityId,
  dataDateLabel,
}: {
  dossier: LiveArchetypeDossier;
  relPageData?: EntityRelationshipsPageResponse | null;
  entityId?: string;
  dataDateLabel?: string;
}) {
  const campaign = extractMemberCampaignSection(dossier);
  const allEdges = relPageData?.relationships.length ? relPageData.relationships : dossier.relationships;
  const selfIds = new Set(
    [dossier.key, dossier.graphNodeId ?? '', entityId ?? ''].filter(Boolean).map((id) => id.toLowerCase())
  );
  const mergedDestinations = {
    ...(dossier.destinations ?? {}),
    ...(relPageData?.destinations ?? {}),
  };
  const committeeTable = campaignEdgesToTable(allEdges, mergedDestinations, selfIds);
  const asOfLabel =
    dataDateLabel ??
    (dossier.asOfDate ? `As of ${formatReadableDate(dossier.asOfDate)}` : undefined);
  const hasAnyData =
    Boolean(campaign.candidateId) ||
    campaign.stats.length > 0 ||
    campaign.tables.length > 0 ||
    committeeTable !== null;

  return (
    <section
      id={MEMBER_CAMPAIGN_PANEL_ID}
      role="tabpanel"
      aria-labelledby={MEMBER_CAMPAIGN_TAB_ID}
      className="space-y-5 rounded-lg border-2 border-warn-line bg-subtle p-4 sm:p-6"
    >
      <div className="space-y-3">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="font-editorial text-xl sm:text-2xl font-semibold text-ink">
            {MEMBER_CAMPAIGN_FIREWALL.campaignTabLabel}
          </h2>
          {asOfLabel && (
            <span className="text-xs font-medium text-ink-secondary">{asOfLabel}</span>
          )}
        </div>
        <Notice tone="warn" role="note" title={MEMBER_CAMPAIGN_FIREWALL.bannerHeading}>
          {MEMBER_CAMPAIGN_FIREWALL.bannerBody}
        </Notice>
        <StatutoryNotice kind="fec_campaign_finance" />
      </div>

      {campaign.candidateId && (
        <Card>
          <h3 className="text-sm font-semibold text-ink">FEC candidate registration</h3>
          <dl className="mt-2 space-y-1.5 text-sm">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <dt className="text-ink-secondary">
                {campaign.isPriorOffice ? 'Prior-office FEC candidate ID' : 'Current FEC candidate ID'}
              </dt>
              <dd className="font-mono text-ink">
                {campaign.candidateUrl ? (
                  <ExternalLink
                    href={campaign.candidateUrl}
                    variant="plain"
                    className="inline-flex items-center gap-1 whitespace-nowrap font-mono font-semibold text-link underline underline-offset-2"
                  >
                    {campaign.candidateId}
                  </ExternalLink>
                ) : (
                  campaign.candidateId
                )}
              </dd>
            </div>
            {campaign.priorCandidateIds && campaign.priorCandidateIds.length > 0 && (
              <div className="flex flex-wrap items-baseline justify-between gap-2 text-xs">
                <dt className="text-ink-muted">Earlier or other-office FEC IDs</dt>
                <dd className="font-mono text-ink-secondary">
                  {campaign.priorCandidateIds.join(', ')}
                </dd>
              </div>
            )}
          </dl>
          {campaign.isPriorOffice && (
            <p className="mt-2 text-xs text-warn-ink">
              Only a prior-office FEC candidate ID was matched in our records. Check FEC.gov for any current-seat registration.
            </p>
          )}
        </Card>
      )}

      {campaign.stats.length > 0 && (
        <StatGrid>
          {campaign.stats.map((st) => (
            <StatTile
              key={st.label}
              label={st.label}
              value={st.value}
              unit={st.unit}
              sublabel={st.plainNote}
              scopeNote={st.scopeNote}
              coverage={st.coverage}
            />
          ))}
        </StatGrid>
      )}

      {campaign.tables.map((tbl) => (
        <DossierEvidenceTable
          key={tbl.id}
          tbl={tbl}
          dataDateLabel={asOfLabel}
          fallbackSourceTable="fec_financial_profiles"
          hideStatutoryNotice
        />
      ))}

      {committeeTable && (
        <DossierEvidenceTable
          tbl={committeeTable}
          dataDateLabel={asOfLabel}
          fallbackSourceTable="fec_committees"
          hideStatutoryNotice
        />
      )}

      {entityId && (
        <MoreConnectionsSection
          key={`campaign-more-${entityId}`}
          entityId={entityId}
          includeOnlyLists={['campaigns']}
        />
      )}

      {!hasAnyData && (
        <Card>
          <p className="text-sm text-ink-secondary">
            No FEC campaign finance filings were matched to this member in the current catalog release.
          </p>
        </Card>
      )}

      <div className="flex flex-wrap items-center gap-4 border-t border-line pt-3 text-sm">
        <ActionDestination
          destination={{ kind: 'dashboard', insightId: 'campaign-committees-and-groups' }}
          text="Open campaign committees dashboard"
          className="font-medium text-link underline-offset-2 hover:underline"
        />
        <ExternalLink
          href="https://www.fec.gov/data/"
          variant="plain"
          className="inline-flex items-center gap-1 whitespace-nowrap font-medium text-link underline underline-offset-2"
        >
          Search FEC.gov directly
        </ExternalLink>
      </div>
    </section>
  );
}
