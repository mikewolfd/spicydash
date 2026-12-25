import { ArrowDown, GitBranch, Network } from 'lucide-react';
import { ENTITY_ID_RE } from '../../data/spicyEntitiesMeta';
import type { LiveArchetypeDossier } from '../../types/entities';
import type { EntityArchetypeId } from '../../types/navigation';
import { buildProfileAtAGlance } from '../../utils/atAGlanceSummary';
import { jumpToSectionById } from '../../utils/destinationModel';
import { ASK_COMMENTS_LABEL, commentStarterOfRecord } from '../../utils/commentQuestions';
import { entitiesRouteHref } from '../../utils/entities/format';
import { isSourceSearch } from '../../utils/officialUrlComposer';
import { ActionDestination, SourceLink } from '../ActionDestination';
import { AskAiButton } from '../ai/AskAiButton';
import { Button } from '../ui/Button';
import { ControlRow } from '../ui/ControlRow';
import { ExternalLink } from '../ui/ExternalLink';
import { GlossaryText } from '../ui/TermDef';

interface DossierLeadProps {
  archetype: EntityArchetypeId;
  dossier: LiveArchetypeDossier;
  deferredSummaryText?: string | null;
  deferredSummaryLoading?: boolean;
  primaryJumpTargetId?: string | null;
  primaryJumpLabel?: string | null;
  onOpenConnections?: () => void;
}

/** What a record is, in words, then the few buttons that lead on from it. */
export function DossierLead({
  archetype,
  dossier,
  deferredSummaryText,
  deferredSummaryLoading,
  primaryJumpTargetId,
  primaryJumpLabel,
  onOpenConnections,
}: DossierLeadProps) {
  // Single filled primary button always acts inside the site (UX-28 / D3)
  const hasJumpPrimary = Boolean(primaryJumpTargetId && primaryJumpLabel);
  const hasGraphPrimary = !hasJumpPrimary && Boolean(dossier.inConnectionGraph);
  const spicyEntityId = [dossier.graphNodeId, dossier.key].find((id) => id !== undefined && ENTITY_ID_RE.test(id));

  const commentStarter = commentStarterOfRecord(dossier);

  return (
    <>
      <p
        data-lead-insight="true"
        className="text-sm sm:text-base leading-relaxed text-ink"
      >
        <GlossaryText text={buildProfileAtAGlance(dossier)} />
      </p>
      {deferredSummaryText && (
        <p className="text-sm leading-relaxed text-ink-secondary">
          <strong className="font-semibold text-ink">What it does, from Congress’s research service (CRS):</strong>{' '}
          <GlossaryText text={deferredSummaryText} />
        </p>
      )}
      {deferredSummaryLoading && !deferredSummaryText && (
        <p className="text-xs text-ink-muted">
          Loading full CRS bill summary…
        </p>
      )}
      {archetype === 'executive-order' &&
        dossier.documentContent &&
        dossier.plainSummary?.trim() && (
          <p className="text-sm leading-relaxed text-ink-secondary">
            <strong className="font-semibold text-ink">
              In the order’s own words:
            </strong>{' '}
            “<GlossaryText text={dossier.plainSummary} />”
          </p>
        )}
      <ControlRow className="min-w-0 max-w-full py-1 max-sm:*:grow max-sm:*:justify-center">
        {hasJumpPrimary && primaryJumpTargetId && primaryJumpLabel && (
          <Button
            variant="primary"
            data-primary-action="true"
            onClick={() => jumpToSectionById(primaryJumpTargetId)}
          >
            <ArrowDown className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>{primaryJumpLabel}</span>
          </Button>
        )}
        {dossier.inConnectionGraph && (
          <Button
            variant={hasGraphPrimary ? 'primary' : 'secondary'}
            data-primary-action={hasGraphPrimary ? 'true' : undefined}
            onClick={() => {
              if (onOpenConnections) {
                onOpenConnections();
              } else {
                jumpToSectionById('dossier-connection-tracer');
              }
            }}
          >
            <GitBranch className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>Check connections</span>
          </Button>
        )}
        {spicyEntityId && (
          <a
            href={entitiesRouteHref({ entityId: spicyEntityId })}
            className="inline-flex min-h-11 sm:min-h-0 sm:h-9 items-center justify-center gap-1.5 rounded-md border border-line-strong bg-card px-3.5 py-1.5 sm:py-0 font-sans text-sm font-semibold text-ink transition-colors hover:border-accent-line hover:bg-subtle hover:text-link sm:whitespace-nowrap"
          >
            <Network className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>Open in Entities</span>
          </a>
        )}
        {commentStarter && (
          <AskAiButton label={ASK_COMMENTS_LABEL} starter={commentStarter} />
        )}
        {dossier.externalLinks?.map((ext) =>
          isSourceSearch(ext.url) ? (
            <SourceLink
              key={ext.url}
              link={ext}
              text={ext.label}
              className="sm:min-h-0 sm:h-9 px-2"
            />
          ) : (
            <ExternalLink
              key={`${ext.label}-${ext.url}`}
              href={ext.url}
              variant="secondary"
              ariaLabel={`View ${ext.label}`}
            >
              {ext.label}
            </ExternalLink>
          )
        )}
      </ControlRow>
      {dossier.archetype === 'atlas-concept' && (
        <div className="pt-1">
          <ActionDestination
            text={dossier.title}
            destination={{
              kind: 'search',
              query: dossier.title,
              label: 'Search all records for “' + dossier.title + '”',
            }}
          />
        </div>
      )}
    </>
  );
}
