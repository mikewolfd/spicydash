import { useCallback, useEffect, useState } from 'react';
import { FileSearch, GitCompareArrows, Network } from 'lucide-react';
import { SPICYENTITIES_PUBLICATION_URL } from '../../config/catalogUrls.ts';
import type {
  DirectoryEntityItem,
  EntitiesTab,
  PublicationV2Manifest,
} from '../../types/spicyEntities.ts';
import { isPlainLeftClick } from '../../utils/destinationModel.ts';
import { loadEntityDirectory } from '../../utils/entities/dossier.ts';
import {
  entitiesRouteHref,
  formatEntitiesErrorForReader,
  formatEntitiesReleaseCounts,
} from '../../utils/entities/format.ts';
import { fetchPublicationV2 } from '../../utils/entities/manifest.ts';
import { withGeneralQuestions } from '../../utils/pageNextQuestions.ts';
import { PageToolbar, type PageSearchProps } from '../PageToolbar.tsx';
import { Breadcrumb } from '../ui/Breadcrumb.tsx';
import { NextQuestions } from '../ui/NextQuestions.tsx';
import { StatusBadge } from '../ui/StatusBadge.tsx';
import { EntityDossierView } from './EntityDossierView.tsx';
import { PowerDiffView } from './PowerDiffView.tsx';
import { SixDegreesView } from './SixDegreesView.tsx';

export interface EntitiesExplorerViewProps extends PageSearchProps {
  tab: EntitiesTab;
  entityId?: string;
  src?: string;
  dst?: string;
  onGoHome: () => void;
  onNavigateEntities: (
    next: { tab: EntitiesTab; entityId?: string; src?: string; dst?: string },
    replace?: boolean
  ) => void;
}

const PUBLICATION_URL =
  (import.meta.env?.VITE_SPICYENTITIES_PUBLICATION_URL as string | undefined) ||
  SPICYENTITIES_PUBLICATION_URL;

const REMOTE_WORKER_URL =
  (import.meta.env?.VITE_ENTITIES_GRAPH_WORKER_URL as string | undefined) || undefined;

const EXPLORER_TABS: ReadonlyArray<{
  id: EntitiesTab;
  label: string;
  href: string;
  Icon: typeof FileSearch;
}> = [
  { id: 'dossier', label: 'Entity Profile', href: '#/entities', Icon: FileSearch },
  { id: 'six-degrees', label: 'Six Degrees', href: '#/entities/six-degrees', Icon: Network },
  { id: 'power-diff', label: 'Weekly Power-Diff', href: '#/entities/power-diff', Icon: GitCompareArrows },
];

export function EntitiesExplorerView({
  tab,
  entityId = '',
  src = '',
  dst = '',
  onGoHome,
  onNavigateEntities,
  ...search
}: EntitiesExplorerViewProps) {
  const [manifest, setManifest] = useState<PublicationV2Manifest | null>(null);
  const [manifestError, setManifestError] = useState<string | null>(null);
  const [directory, setDirectory] = useState<DirectoryEntityItem[]>([]);

  useEffect(() => {
    const controller = new AbortController();
    fetchPublicationV2(PUBLICATION_URL, { signal: controller.signal })
      .then((pub) => {
        if (controller.signal.aborted) return;
        setManifest(pub);
        setManifestError(null);
        return loadEntityDirectory(pub, { signal: controller.signal })
          .then((items) => {
            if (!controller.signal.aborted) setDirectory(items);
          })
          .catch(() => {
            // Expected: autocomplete directory is optional; direct entity ID lookups remain available.
          });
      })
      .catch((err) => {
        if (!controller.signal.aborted) {
          setManifestError(formatEntitiesErrorForReader(err, 'the public entity release'));
        }
      });
    return () => controller.abort();
  }, []);

  const navigateEntity = useCallback(
    (id: string) => onNavigateEntities({ tab: 'dossier', entityId: id }),
    [onNavigateEntities]
  );

  const openSixDegreesFrom = useCallback(
    (srcId: string) => onNavigateEntities({ tab: 'six-degrees', src: srcId }),
    [onNavigateEntities]
  );

  const openSixDegreesPair = useCallback(
    (srcId: string, dstId: string) =>
      onNavigateEntities({ tab: 'six-degrees', src: srcId, dst: dstId }),
    [onNavigateEntities]
  );

  const updateSixDegreesQuery = useCallback(
    (nextSrc: string, nextDst: string) =>
      onNavigateEntities({ tab: 'six-degrees', src: nextSrc, dst: nextDst }, true),
    [onNavigateEntities]
  );

  return (
    <div className="pb-16">
      <PageToolbar search={search} relatedLink={{ label: 'All dashboards', href: '#/dashboards' }} />

      <main className="mx-auto max-w-6xl px-4 sm:px-6 pt-7 space-y-6">
        <div className="space-y-4">
          <Breadcrumb
            items={[
              { label: 'Home', href: '#/', onClick: onGoHome },
              { label: 'Entities' },
            ]}
          />

          <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
            <div className="space-y-1">
              <p className="text-xs font-semibold text-ink-muted">
                SpicyEntities · Publishable Public Records
              </p>
              <h1 className="font-editorial font-normal text-2xl sm:text-3xl text-ink">
                Entities
              </h1>
            </div>

            <nav aria-label="Entities explorer views" className="flex flex-wrap gap-2">
              {EXPLORER_TABS.map(({ id, label, href, Icon }) => {
                const isCurrent = tab === id;
                const resolvedHref =
                  id === 'dossier' && entityId
                    ? entitiesRouteHref({ tab: 'dossier', entityId })
                    : id === 'six-degrees' && (src || dst)
                      ? entitiesRouteHref({ tab: 'six-degrees', src, dst })
                      : href;
                return (
                  <a
                    key={id}
                    href={resolvedHref}
                    aria-current={isCurrent ? 'page' : undefined}
                    onClick={(e) => {
                      if (!isPlainLeftClick(e)) return;
                      e.preventDefault();
                      onNavigateEntities({
                        tab: id,
                        entityId: id === 'dossier' ? entityId || undefined : undefined,
                        src: id === 'six-degrees' ? src || undefined : undefined,
                        dst: id === 'six-degrees' ? dst || undefined : undefined,
                      });
                    }}
                    className={`inline-flex min-h-11 sm:min-h-0 sm:h-9 items-center gap-1.5 rounded-md border px-3 text-sm transition-colors ${
                      isCurrent
                        ? 'border-accent-line bg-tint font-semibold text-link'
                        : 'border-line-strong bg-card font-medium text-ink hover:border-accent-line hover:bg-subtle'
                    }`}
                  >
                    <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>{label}</span>
                  </a>
                );
              })}
            </nav>
          </div>

          {manifest && (
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1.5 border-y border-line-subtle py-2.5 text-xs text-ink-secondary">
              <span>
                Release <code className="font-mono text-ink civic-id-wrap">{manifest.releaseId}</code>
              </span>
              <span aria-hidden="true">·</span>
              <span>Published {manifest.publishedAt.slice(0, 10)}</span>
              {formatEntitiesReleaseCounts(manifest).map((metric) => (
                <span key={metric} className="inline-flex items-center gap-2.5 tabular-nums">
                  <span aria-hidden="true">·</span>
                  <span>{metric}</span>
                </span>
              ))}
              <span aria-hidden="true">·</span>
              <StatusBadge tone="ok">Privacy audit passed · publishable only</StatusBadge>
            </div>
          )}
        </div>

        {tab === 'dossier' && (
          <EntityDossierView
            manifest={manifest}
            manifestError={manifestError}
            entityId={entityId}
            directory={directory}
            onNavigateEntity={navigateEntity}
            onOpenSixDegrees={openSixDegreesFrom}
            onOpenSixDegreesPair={openSixDegreesPair}
          />
        )}

        {tab === 'six-degrees' && (
          <SixDegreesView
            manifest={manifest}
            manifestError={manifestError}
            srcEntityId={src}
            dstEntityId={dst}
            directory={directory}
            remoteWorkerUrl={REMOTE_WORKER_URL}
            onUpdateQuery={updateSixDegreesQuery}
            onNavigateEntity={navigateEntity}
          />
        )}

        {tab === 'power-diff' && (
          <PowerDiffView manifest={manifest} onNavigateEntity={navigateEntity} />
        )}

        <NextQuestions questions={withGeneralQuestions([], '#/entities')} className="pt-4" />
      </main>
    </div>
  );
}
