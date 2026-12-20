import {
  AlertTriangle,
  Building2,
  Database,
  ExternalLink,
  GitBranch,
} from 'lucide-react';
import { ALL_22_ARCHETYPES, ENGINE_GROUP_META } from '../../data/archetypeRegistry';
import type { EntityArchetypeId } from '../../types/navigation';
import type { LiveArchetypeDossier } from '../../types/entities';
import {
  formatDisplayRecordTitle,
  getArchetypeVisual,
} from '../../utils/dataTypeVisuals';
import {
  composeOfficialSourceLink,
  isSourceSearch,
} from '../../utils/officialUrlComposer';
import { ActionDestination, SourceLink } from '../ActionDestination';
import { CivicLink } from '../CivicLink';
import { StaleDataBanner } from '../ui/StaleDataBanner';

interface DossierHeaderProps {
  archetype: EntityArchetypeId;
  dossier: LiveArchetypeDossier;
  onOpenCatalogDrawer?: (record: LiveArchetypeDossier) => void;
}

function renderDossierIdentifierRow(
  ident: LiveArchetypeDossier['identifiers'][number]
) {
  const official = ident.href
    ? {
        url: ident.href,
        sourceName: ident.label,
        label: `Open ${ident.label} (${ident.value})`,
      }
    : ident.system === 'plain'
      ? null
      : composeOfficialSourceLink(ident.value, ident.label);
  return (
    <div
      key={`${ident.label}-${ident.value}`}
      className="flex flex-col min-[460px]:flex-row min-[460px]:items-baseline justify-between gap-1 min-w-0"
    >
      <dt className="text-[#4f6055]">{ident.label}</dt>
      <dd className="flex min-w-0 items-center min-[460px]:justify-end gap-1.5 font-mono text-ink min-[460px]:text-right">
        {official ? (
          <SourceLink link={official} text={ident.value} />
        ) : ident.system === 'plain' ? (
          <span className="min-w-0 [overflow-wrap:anywhere]">{ident.value}</span>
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
}: DossierHeaderProps) {
  const spec = ALL_22_ARCHETYPES.find((a) => a.id === dossier.archetype);
  const engineMeta = spec ? ENGINE_GROUP_META[spec.engineGroup] : null;
  const typeVisual = getArchetypeVisual(dossier.archetype);
  const TypeIcon = typeVisual.Icon;

  return (
    <section
      style={{ borderTopColor: typeVisual.accentHex }}
      className="rounded-xl border border-[#dfe5dc] border-t-[3px] bg-white p-6 sm:p-7"
    >
      <div className="flex flex-wrap items-center gap-2 text-xs text-muted">
        <span
          style={{
            backgroundColor: typeVisual.bgHex,
            color: typeVisual.textHex,
            borderColor: typeVisual.borderHex,
          }}
          className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md border"
          aria-hidden="true"
        >
          <TypeIcon className="h-3.5 w-3.5" />
        </span>
        <span style={{ color: typeVisual.textHex }} className="font-semibold">
          {dossier.archetypeLabel}
        </span>
        {engineMeta?.label &&
          engineMeta.label.toLowerCase() !==
            dossier.archetypeLabel.toLowerCase() && (
            <>
              <span aria-hidden="true">·</span>
              <span className="font-medium text-[#4f6055]">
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
          <h1 className="font-editorial font-normal text-3xl sm:text-4xl text-[#1a211d] leading-tight">
            {formatDisplayRecordTitle(dossier.title)}
          </h1>
          <p className="mt-1.5 text-sm text-[#4f6055]">{dossier.subtitle}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {dossier.externalLinks?.map((ext, idx) =>
            isSourceSearch(ext.url) ? (
              <SourceLink key={ext.url} link={ext} text={ext.label} />
            ) : (
              <a
                key={`${ext.label}-${ext.url}`}
                href={ext.url}
                target="_blank"
                rel="noopener noreferrer"
                className={`inline-flex items-center gap-1.5 rounded-md px-3.5 py-2 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#245c3a] focus-visible:ring-offset-1 ${
                  idx === 0
                    ? 'bg-[#245c3a] text-white hover:bg-[#1b472c]'
                    : 'border border-input-border bg-[#fcfcf7] text-[#1a211d] hover:border-[#245c3a] hover:text-[#245c3a]'
                }`}
              >
                <span>{ext.label}</span>
                <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
              </a>
            )
          )}
          {dossier.inConnectionGraph && (
            <button
              type="button"
              onClick={() => {
                document
                  .getElementById('dossier-connection-tracer')
                  ?.scrollIntoView({ behavior: 'smooth', block: 'center' });
              }}
              className="inline-flex items-center gap-1.5 rounded-md border border-input-border bg-[#fcfcf7] px-3.5 py-2 text-xs font-semibold text-[#1a211d] hover:border-[#245c3a] hover:text-[#245c3a] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#245c3a] cursor-pointer"
            >
              <GitBranch className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Check a connection</span>
            </button>
          )}
          {onOpenCatalogDrawer && dossier.ddkTables.length > 0 && (
            <button
              type="button"
              onClick={() => onOpenCatalogDrawer(dossier)}
              className="inline-flex items-center gap-1.5 rounded-md border border-[#dfe5dc] bg-white px-3 py-2 text-xs font-semibold text-[#4f6055] hover:border-[#245c3a] hover:text-[#245c3a] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#245c3a] cursor-pointer"
            >
              <Database className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Source tables</span>
            </button>
          )}
        </div>
      </div>

      {dossier.staleData?.stale && (
        <StaleDataBanner
          asOf={dossier.staleData.asOf}
          sources={dossier.staleData.sources}
          className="mt-4"
        />
      )}

      {dossier.conflictCount > 0 && (
        <div className="mt-5 flex flex-wrap items-center gap-3 rounded-lg border border-[#8c3b23]/30 bg-[#fdf5f3] px-4 py-3 text-xs text-[#6e2c18]">
          <AlertTriangle
            className="h-4 w-4 shrink-0 text-[#8c3b23]"
            aria-hidden="true"
          />
          <span className="font-semibold">
            {dossier.conflictCount} relationship{' '}
            {dossier.conflictCount === 1 ? 'record carries' : 'records carry'} a
            source data conflict flag in the entity graph (not a finding of
            misconduct).
          </span>
          <span className="text-[#6e2c18]/85">
            Review the flagged rows below to inspect overlapping dates or source
            record discrepancies.
          </span>
        </div>
      )}

      {dossier.parentOrg &&
        (dossier.parentOrg.subsidiaryCount > 0 ||
          dossier.parentOrg.name !== dossier.title) && (
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[#e7c8b7] bg-[#fbf0ea] px-4 py-2.5 text-xs">
            <div className="flex items-center gap-2 text-[#1a211d]">
              <Building2
                className="h-4 w-4 shrink-0 text-[#964724]"
                aria-hidden="true"
              />
              <span>
                <strong>Parent &amp; Subsidiaries:</strong> Linked to ultimate
                parent{' '}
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
          </div>
        )}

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
        <div className="mt-5 grid grid-cols-1 lg:grid-cols-12 gap-6 border-t border-[#edf1eb] pt-5">
          <div className="lg:col-span-8 space-y-2">
            {archetype === 'executive-order' && dossier.documentContent && (
              <div className="text-xs font-semibold uppercase tracking-wide text-muted">
                Source excerpt (Federal Register)
              </div>
            )}
            <p className="text-sm sm:text-[15px] leading-relaxed text-[#1a211d]">
              {dossier.plainSummary}
            </p>
            {dossier.whyItMatters?.trim() && (
              <p className="text-xs sm:text-sm leading-relaxed text-[#4f6055]">
                <strong className="font-semibold text-[#1a211d]">
                  Context:
                </strong>{' '}
                {dossier.whyItMatters}
              </p>
            )}
          </div>
          <div className="lg:col-span-4 border-t lg:border-t-0 lg:border-l border-[#edf1eb] pt-4 lg:pt-0 lg:pl-5">
            <div className="text-xs font-semibold uppercase tracking-wide text-muted">
              {dossier.identifiersHeading ?? 'Official IDs'}
            </div>
            <dl className="mt-2 space-y-1.5 text-xs">
              {dossier.identifiers.map(renderDossierIdentifierRow)}
            </dl>
          </div>
        </div>
      )}
    </section>
  );
}
