import {
  ArrowDown,
  Building2,
  Database,
  GitBranch,
} from 'lucide-react';
import {
  ALL_ARCHETYPES,
  ENGINE_GROUP_META,
} from '../../data/archetypeRegistry';
import { getCapitalizedRecordTypeLabel } from '../../data/recordTypeLabels';
import type { EntityArchetypeId } from '../../types/navigation';
import type { LiveArchetypeDossier } from '../../types/entities';
import { buildProfileAtAGlance } from '../../utils/atAGlanceSummary';
import { citedSourceOfTable } from '../../utils/citation';
import { formatReadableDate } from '../../utils/homepageFormatting';
import { spellOutDates } from '../../utils/readerText';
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
import { CopyCitation } from '../CopyCitation';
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
  onOpenConnections?: () => void;
}

function renderDossierIdentifierRow(
  ident: LiveArchetypeDossier['identifiers'][number]
) {
  const official = ident.href
    ? {
        url: ident.href,
        sourceName: ident.label,
        label: `View ${ident.label}: ${ident.value}`,
      }
    : ident.system === 'plain'
      ? null
      : composeOfficialSourceLink(ident.value, ident.label);
  return (
    <div
      key={`${ident.label}-${ident.value}`}
      className="flex items-baseline justify-between gap-3 min-w-0"
    >
      <dt className="shrink-0 text-ink-secondary">{ident.label}</dt>
      <dd className="flex min-w-0 items-center justify-end gap-1.5 text-right font-mono text-ink">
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
  onOpenConnections,
}: DossierHeaderProps) {
  const spec = ALL_ARCHETYPES.find((a) => a.id === dossier.archetype);
  const engineMeta = spec ? ENGINE_GROUP_META[spec.engineGroup] : null;
  const typeVisual = getArchetypeVisual(dossier.archetype);
  const TypeIcon = typeVisual.Icon;
  const defaultTypeLabel = getCapitalizedRecordTypeLabel(archetype, 1);
  const specificLabel = dossier.archetypeLabel?.replace(/\s+profile$/i, '').trim();
  const useSpecificLabel =
    Boolean(specificLabel) &&
    (dossier.archetype === 'corporate-family' ||
      dossier.archetype === 'hospital-research' ||
      dossier.archetype === 'court' ||
      dossier.archetype === 'pac-committee' ||
      dossier.archetype === 'nonprofit-527') &&
    !/^(?:company|company and parent group|organization|hospital or research center|university,\s*hospital,?\s*or\s*research center|hospital\s*\/\s*research center)$/i.test(
      specificLabel ?? ''
    );
  const typeLabel = useSpecificLabel && specificLabel ? specificLabel : defaultTypeLabel;
  const mergedSummary = buildProfileAtAGlance(dossier);
  const rawSubtitle = spellOutDates((dossier.subtitle ?? '').trim());
  const isCompactMetaSubtitle =
    Boolean(rawSubtitle) &&
    rawSubtitle.length <= 96 &&
    !/[.!?]$/.test(rawSubtitle) &&
    rawSubtitle.toLowerCase() !== typeLabel.toLowerCase();

  // Single filled primary button always acts inside the site (UX-28 / D3)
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

      <div className="mt-3 max-w-4xl">
        {!omitHeading && (
          <h1 className="font-editorial font-normal text-2xl sm:text-3xl text-ink leading-tight">
            {formatDisplayRecordTitle(dossier.title)}
          </h1>
        )}
        {isCompactMetaSubtitle && (
          <p className={`${omitHeading ? '' : 'mt-1.5'} text-sm text-ink-secondary`}>
            <GlossaryText text={rawSubtitle} />
          </p>
        )}
      </div>

      {dossier.staleData?.stale && (
        <StaleDataBanner
          asOf={dossier.staleData.asOf}
          sources={dossier.staleData.sources}
          className="mt-4"
        />
      )}

      <div className="mt-5 grid grid-cols-1 lg:grid-cols-12 gap-6 border-t border-line-subtle pt-4">
        <div
          className={
            dossier.identifiers.length > 0 ? 'lg:col-span-8 space-y-2.5' : 'lg:col-span-12 space-y-2.5'
          }
        >
          <p
            data-lead-insight="true"
            className="text-sm sm:text-base leading-relaxed text-ink"
          >
            <GlossaryText text={mergedSummary} />
          </p>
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
            <CopyCitation
              source={citedSourceOfTable(dossier.servingTable) ?? citedSourceOfTable(dossier.ddkTables[0]?.tableName)}
              coverage={dossier.asOfDate ? `as of ${formatReadableDate(dossier.asOfDate)}` : undefined}
              title={formatDisplayRecordTitle(dossier.title)}
            />
          </ControlRow>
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
        </div>
        <DossierIdentifiersAside
          heading={dossier.identifiersHeading}
          identifiers={dossier.identifiers}
        />
      </div>

      {dossier.conflictCount > 0 && (
        <Notice tone="info" role="note" className="mt-4">
          <span className="font-semibold">
            Two sources disagree about {dossier.conflictCount}{' '}
            {dossier.conflictCount === 1 ? 'fact here' : 'facts here'}.
          </span>{' '}
          This notes a discrepancy between public source files (for example overlapping dates or mismatched names), not an accusation or finding of wrongdoing.
        </Notice>
      )}

      <DossierParentBanner dossier={dossier} />
    </Card>
  );
}

function DossierIdentifiersAside({
  heading,
  identifiers,
}: {
  heading?: string;
  identifiers: LiveArchetypeDossier['identifiers'];
}) {
  if (identifiers.length === 0) return null;
  return (
    <div className="lg:col-span-4 border-t lg:border-t-0 lg:border-l border-line-subtle pt-4 lg:pt-0 lg:pl-5">
      <div className="text-xs font-semibold text-ink-muted">
        {heading ?? 'Official IDs'}
      </div>
      <dl className="mt-2 space-y-1.5 text-xs">
        {identifiers.map(renderDossierIdentifierRow)}
      </dl>
    </div>
  );
}

function DossierParentBanner({ dossier }: { dossier: LiveArchetypeDossier }) {
  const parent = dossier.parentOrg;
  if (!parent || (parent.subsidiaryCount <= 0 && parent.name === dossier.title)) {
    return null;
  }
  const isSelfUltimateParent =
    Boolean(parent.isSelfParent) ||
    parent.id === dossier.graphNodeId ||
    parent.id === dossier.key;
  if (isSelfUltimateParent && parent.subsidiaryCount <= 0) return null;
  return (
    <div className="mt-4 flex flex-wrap items-center gap-2 rounded-md border border-line bg-subtle px-4 py-2.5 text-sm text-ink">
      <Building2 className="h-4 w-4 shrink-0 text-ink-secondary" aria-hidden="true" />
      {isSelfUltimateParent ? (
        <span>
          <strong>Parent and subsidiaries:</strong> Ultimate parent of{' '}
          <span className="font-mono font-semibold tabular-nums">{parent.subsidiaryCount}</span>{' '}
          linked {parent.subsidiaryCount === 1 ? 'subsidiary' : 'subsidiaries'}.
        </span>
      ) : (
        <span>
          <strong>Parent and subsidiaries:</strong> Linked to ultimate parent{' '}
          <CivicLink
            text={parent.name}
            explicitArchetype="corporate-family"
            explicitKey={parent.id}
            className="font-semibold"
          />
          {parent.subsidiaryCount > 0 ? (
            <>
              {' '}with{' '}
              <span className="font-mono font-semibold tabular-nums">{parent.subsidiaryCount}</span>{' '}
              linked {parent.subsidiaryCount === 1 ? 'subsidiary' : 'subsidiaries'}.
            </>
          ) : (
            '.'
          )}
        </span>
      )}
    </div>
  );
}
