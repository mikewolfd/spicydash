import {
  ArrowDown,
  Building2,
  Database,
  GitBranch,
} from 'lucide-react';
import { ALL_22_ARCHETYPES, ENGINE_GROUP_META } from '../../data/archetypeRegistry';
import { getCapitalizedRecordTypeLabel } from '../../data/recordTypeLabels';
import type { EntityArchetypeId } from '../../types/navigation';
import type { LiveArchetypeDossier } from '../../types/entities';
import { buildProfileAtAGlance } from '../../utils/atAGlanceSummary';
import {
  formatDisplayRecordTitle,
  getArchetypeVisual,
} from '../../utils/dataTypeVisuals';
import { jumpToSectionById } from '../../utils/destinationModel';
import {
  composeOfficialSourceLink,
  isSourceSearch,
} from '../../utils/officialUrlComposer';
import { ActionDestination, SourceLink } from '../ActionDestination';
import { CivicLink } from '../CivicLink';
import { Button } from '../ui/Button';
import { Card } from '../ui/Card';
import { ControlRow } from '../ui/ControlRow';
import { ExternalLink } from '../ui/ExternalLink';
import { Notice } from '../ui/Notice';
import { StaleDataBanner } from '../ui/StaleDataBanner';
import { GlossaryText } from '../ui/TermDef';

interface DossierHeaderProps {
  archetype: EntityArchetypeId;
  dossier: LiveArchetypeDossier;
  onOpenCatalogDrawer?: (record: LiveArchetypeDossier) => void;
  deferredSummaryText?: string | null;
  deferredSummaryLoading?: boolean;
  omitHeading?: boolean;
  primaryJumpTargetId?: string | null;
  primaryJumpLabel?: string | null;
}

function renderDossierIdentifierRow(
  ident: LiveArchetypeDossier['identifiers'][number]
) {
  const official = ident.href
    ? {
        url: ident.href,
        sourceName: ident.label,
        label: `View ${ident.label} (${ident.value})`,
      }
    : ident.system === 'plain'
      ? null
      : composeOfficialSourceLink(ident.value, ident.label);
  return (
    <div
      key={`${ident.label}-${ident.value}`}
      className="flex flex-col sm:flex-row sm:items-baseline justify-between gap-1 min-w-0"
    >
      <dt className="text-ink-secondary">{ident.label}</dt>
      <dd className="flex min-w-0 items-center sm:justify-end gap-1.5 font-mono text-ink sm:text-right">
        {official ? (
          <SourceLink link={official} text={ident.value} />
        ) : ident.system === 'plain' ? (
          <span className="min-w-0 civic-id-wrap">{ident.value}</span>
        ) : (
          <CivicLink text={ident.value} colKey="identifier" accent />
        )}
      </dd>
    </div>
  );
}

export function DossierHeader({
  archetype,
  dossier,
  onOpenCatalogDrawer,
  deferredSummaryText,
  deferredSummaryLoading,
  omitHeading = false,
  primaryJumpTargetId,
  primaryJumpLabel,
}: DossierHeaderProps) {
  const spec = ALL_22_ARCHETYPES.find((a) => a.id === dossier.archetype);
  const engineMeta = spec ? ENGINE_GROUP_META[spec.engineGroup] : null;
  const typeVisual = getArchetypeVisual(dossier.archetype);
  const TypeIcon = typeVisual.Icon;
  const typeLabel = getCapitalizedRecordTypeLabel(dossier.archetype, 1);
  const atAGlance = buildProfileAtAGlance(dossier);

  // Single filled primary button always acts inside CivicLedger (UX-28 / D3)
  const hasJumpPrimary = Boolean(primaryJumpTargetId && primaryJumpLabel);
  const hasGraphPrimary = !hasJumpPrimary && Boolean(dossier.inConnectionGraph);
  const hasDrawerPrimary =
    !hasJumpPrimary && !hasGraphPrimary && Boolean(onOpenCatalogDrawer && dossier.ddkTables.length > 0);

  return (
    <Card as="section">
      <div className="flex flex-wrap items-center gap-2 text-xs text-ink-muted">
        <TypeIcon className="h-4 w-4 shrink-0 text-ink-secondary" aria-hidden="true" />
        <span className="font-semibold text-ink-secondary">{typeLabel}</span>
        {engineMeta?.label &&
          engineMeta.label.toLowerCase() !== typeLabel.toLowerCase() && (
            <>
              <span aria-hidden="true">·</span>
              <span className="font-medium text-ink-muted">
                {engineMeta.label}
              </span>
            </>
          )}
      </div>

      <div
        className={`mt-3 ${
          dossier.externalLinks && dossier.externalLinks.length > 0
            ? 'space-y-4'
            : 'flex flex-col lg:flex-row lg:items-start justify-between gap-4'
        }`}
      >
        <div
          className={
            dossier.externalLinks && dossier.externalLinks.length > 0
              ? 'max-w-4xl'
              : 'max-w-3xl'
          }
        >
          {!omitHeading && (
            <h1 className="font-editorial font-normal text-2xl sm:text-3xl text-ink leading-tight">
              {formatDisplayRecordTitle(dossier.title)}
            </h1>
          )}
          <p className={`${omitHeading ? '' : 'mt-1.5'} text-sm sm:text-base text-ink-secondary`}>
            <GlossaryText text={dossier.subtitle} />
          </p>
        </div>

        <ControlRow className="min-w-0 max-w-full shrink-0">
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
                document
                  .getElementById('dossier-connection-tracer')
                  ?.scrollIntoView({ behavior: 'smooth', block: 'center' });
              }}
            >
              <GitBranch className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>Check connections</span>
            </Button>
          )}
          {onOpenCatalogDrawer && dossier.ddkTables.length > 0 && (
            <Button
              variant={hasDrawerPrimary ? 'primary' : 'secondary'}
              data-primary-action={hasDrawerPrimary ? 'true' : undefined}
              onClick={() => onOpenCatalogDrawer(dossier)}
            >
              <Database className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>View source tables</span>
            </Button>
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
      </div>

      {dossier.staleData?.stale && (
        <StaleDataBanner
          asOf={dossier.staleData.asOf}
          sources={dossier.staleData.sources}
          className="mt-4"
        />
      )}

      {dossier.conflictCount > 0 && (
        <Notice tone="info" role="note" className="mt-4">
          <span className="font-semibold">
            Two sources disagree about {dossier.conflictCount}{' '}
            {dossier.conflictCount === 1 ? 'linked record' : 'linked records'}.
          </span>{' '}
          This notes a discrepancy between public source files (for example overlapping dates or mismatched names), not an accusation or finding of wrongdoing.
        </Notice>
      )}

      {dossier.parentOrg &&
        (dossier.parentOrg.subsidiaryCount > 0 ||
          dossier.parentOrg.name !== dossier.title) && (
          <div className="mt-4 flex flex-wrap items-center gap-2 rounded-md border border-line bg-subtle px-4 py-2.5 text-sm text-ink">
            <Building2
              className="h-4 w-4 shrink-0 text-ink-secondary"
              aria-hidden="true"
            />
            <span>
              <strong>Parent and subsidiaries:</strong> Linked to ultimate parent{' '}
              <CivicLink
                text={dossier.parentOrg.name}
                explicitArchetype="corporate-family"
                explicitKey={dossier.parentOrg.id}
                className="font-semibold"
              />
              {dossier.parentOrg.subsidiaryCount > 0 ? (
                <>
                  {' '}
                  with{' '}
                  <span className="font-mono font-semibold tabular-nums">
                    {dossier.parentOrg.subsidiaryCount}
                  </span>{' '}
                  linked{' '}
                  {dossier.parentOrg.subsidiaryCount === 1
                    ? 'subsidiary'
                    : 'subsidiaries'}
                  .
                </>
              ) : (
                '.'
              )}
            </span>
          </div>
        )}

      <div className="mt-4 rounded-md border border-line-subtle bg-subtle px-4 py-3 text-sm leading-relaxed text-ink">
        <strong className="font-semibold text-ink">At a glance:</strong>{' '}
        <GlossaryText text={atAGlance} />
      </div>

      {dossier.archetype === 'atlas-concept' ? (
        <div className="mt-4">
          <ActionDestination
            text={dossier.title}
            destination={{
              kind: 'search',
              query: dossier.title,
              label: 'Search all records for “' + dossier.title + '”',
            }}
          />
        </div>
      ) : (
        <div className="mt-5 grid grid-cols-1 lg:grid-cols-12 gap-6 border-t border-line-subtle pt-5">
          <div className="lg:col-span-8 space-y-2">
            {archetype === 'executive-order' && dossier.documentContent && (
              <div className="text-xs font-semibold text-ink-muted">
                Source excerpt (Federal Register)
              </div>
            )}
            <p className="text-sm sm:text-base leading-relaxed text-ink">
              <GlossaryText text={deferredSummaryText || dossier.plainSummary} />
            </p>
            {deferredSummaryLoading && !deferredSummaryText && (
              <p className="text-xs text-ink-muted">
                Loading full CRS bill summary…
              </p>
            )}
            {dossier.whyItMatters?.trim() && (
              <p className="text-sm leading-relaxed text-ink-secondary">
                <strong className="font-semibold text-ink">Context:</strong>{' '}
                <GlossaryText text={dossier.whyItMatters} />
              </p>
            )}
          </div>
          <div className="lg:col-span-4 border-t lg:border-t-0 lg:border-l border-line-subtle pt-4 lg:pt-0 lg:pl-5">
            <div className="text-xs font-semibold text-ink-muted">
              {dossier.identifiersHeading ?? 'Official IDs'}
            </div>
            <dl className="mt-2 space-y-1.5 text-xs">
              {dossier.identifiers.map(renderDossierIdentifierRow)}
            </dl>
          </div>
        </div>
      )}
    </Card>
  );
}
