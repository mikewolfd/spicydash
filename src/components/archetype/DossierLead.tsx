import { useState } from 'react';
import { ENTITIES_PAGE_NAME } from '../../data/siteName';
import { ArrowDown, GitBranch, Network } from 'lucide-react';
import type { LiveArchetypeDossier } from '../../types/entities';
import type { EntityArchetypeId } from '../../types/navigation';
import { buildProfileAtAGlance } from '../../utils/atAGlanceSummary';
import { jumpToSectionById } from '../../utils/destinationModel';
import { ASK_COMMENTS_LABEL, commentStarterOfRecord } from '../../utils/commentQuestions';
import { entitiesRouteHref, entityIdOf } from '../../utils/entities/format';
import { isSourceSearch } from '../../utils/officialUrlComposer';
import { ActionDestination, SourceLink } from '../ActionDestination';
import { AskAiButton } from '../ai/AskAiButton';
import { Button } from '../ui/Button';
import { ControlRow } from '../ui/ControlRow';
import { ExternalLink } from '../ui/ExternalLink';
import { GlossaryText } from '../ui/TermDef';

const CRS_SUMMARY_CLAMP_CHARS = 560;

interface DossierLeadProps {
  archetype: EntityArchetypeId;
  dossier: LiveArchetypeDossier;
  deferredSummaryText?: string | null;
  deferredSummaryLoading?: boolean;
  primaryJumpTargetId?: string | null;
  primaryJumpLabel?: string | null;
  onOpenConnections?: () => void;
}

function CrsReportSummary({ text }: { text: string }) {
  const [expanded, setExpanded] = useState(false);
  const paragraphs = text
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter(Boolean);
  const isLong = text.length > CRS_SUMMARY_CLAMP_CHARS || paragraphs.length > 2;
  const visibleParagraphs =
    !isLong || expanded
      ? paragraphs
      : paragraphs.length > 1
        ? paragraphs.slice(0, 2)
        : [`${paragraphs[0].slice(0, CRS_SUMMARY_CLAMP_CHARS).trimEnd()}…`];

  return (
    <div data-lead-insight="true" className="space-y-2.5 text-sm sm:text-base leading-relaxed text-ink">
      {visibleParagraphs.map((para, idx) => (
        <p key={idx}>
          <GlossaryText text={para} />
        </p>
      ))}
      {isLong && (
        <button
          type="button"
          aria-expanded={expanded}
          onClick={() => setExpanded((open) => !open)}
          className="inline-flex min-h-9 items-center text-sm font-semibold text-link underline-offset-2 hover:underline cursor-pointer"
        >
          {expanded ? 'Show less' : 'Read full summary'}
        </button>
      )}
    </div>
  );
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
  // Single filled primary button: open comment period on Regulations.gov or CRS PDF wins; else inside-site jump.
  const hasPrimaryExternal = Boolean(dossier.externalLinks?.some((ext) => ext.primary));
  const hasJumpPrimary = !hasPrimaryExternal && Boolean(primaryJumpTargetId && primaryJumpLabel);
  const hasGraphPrimary = !hasPrimaryExternal && !hasJumpPrimary && Boolean(dossier.inConnectionGraph);
  const spicyEntityId = entityIdOf(dossier);
  const hasInlineComments = dossier.tables.some((t) => t.id === 'rule-commenters');

  const commentStarter = hasInlineComments ? undefined : commentStarterOfRecord(dossier);
  const isCrsReport = archetype === 'crs-report';
  const summaryText = buildProfileAtAGlance(dossier);

  const actionRow = (
    <ControlRow className="min-w-0 max-w-full py-1 max-sm:*:grow max-sm:*:justify-center">
      {hasJumpPrimary && primaryJumpTargetId && primaryJumpLabel ? (
        <Button
          variant="primary"
          data-primary-action="true"
          onClick={() => jumpToSectionById(primaryJumpTargetId)}
        >
          <ArrowDown className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>{primaryJumpLabel}</span>
        </Button>
      ) : primaryJumpTargetId && primaryJumpLabel ? (
        <Button
          variant="secondary"
          onClick={() => jumpToSectionById(primaryJumpTargetId)}
        >
          <ArrowDown className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>{primaryJumpLabel}</span>
        </Button>
      ) : null}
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
          <span>Trace a connection</span>
        </Button>
      )}
      {spicyEntityId && (
        <a
          href={entitiesRouteHref({ entityId: spicyEntityId })}
          className="inline-flex min-h-11 sm:min-h-0 sm:h-9 items-center justify-center gap-1.5 rounded-md border border-line-strong bg-card px-3.5 py-1.5 sm:py-0 font-sans text-sm font-semibold text-ink transition-colors hover:border-accent-line hover:bg-subtle hover:text-link sm:whitespace-nowrap"
        >
          <Network className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>Open in {ENTITIES_PAGE_NAME}</span>
        </a>
      )}
      {commentStarter && (
        <AskAiButton label={ASK_COMMENTS_LABEL} starter={commentStarter} />
      )}
      {dossier.externalLinks?.map((ext) =>
        ext.primary ? (
          <ExternalLink
            key={`${ext.label}-${ext.url}`}
            href={ext.url}
            variant="plain"
            ariaLabel={`View ${ext.label}`}
            className="inline-flex min-h-11 sm:min-h-0 sm:h-9 max-w-full items-center justify-center gap-1.5 rounded-md border border-accent-line bg-accent px-3.5 py-2 sm:py-0 font-sans text-sm font-semibold text-inverse hover:bg-accent-hover transition-colors sm:whitespace-nowrap"
          >
            {ext.label}
          </ExternalLink>
        ) : isSourceSearch(ext.url) ? (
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
  );

  return (
    <>
      {isCrsReport && actionRow}
      {isCrsReport ? (
        <CrsReportSummary key={dossier.key} text={summaryText} />
      ) : (
        <p
          data-lead-insight="true"
          className="text-sm sm:text-base leading-relaxed text-ink"
        >
          <GlossaryText text={summaryText} />
        </p>
      )}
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
      {!isCrsReport && actionRow}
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
