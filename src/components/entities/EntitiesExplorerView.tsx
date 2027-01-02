import { ENTITIES_PAGE_NAME, SITE_NAME } from '../../data/siteName';
import { useCallback, useEffect, useState } from 'react';
import { FileSearch, GitCompareArrows, Network } from 'lucide-react';
import { SPICYENTITIES_PUBLICATION_URL } from '../../config/catalogUrls.ts';
import type {
  DirectoryEntityItem,
  EntitiesTab,
  PublicationV2Manifest,
} from '../../types/spicyEntities.ts';
import { aiIntroOfDashboard, aiQuestionsOfDashboard } from '../../utils/aiQuestions.ts';
import { loadExampleNames } from '../../utils/entities/connectionFiles.ts';
import {
  entitiesRouteHref,
  formatEntitiesErrorForReader,
  formatEntitiesReleaseCounts,
  formatReleaseName,
} from '../../utils/entities/format.ts';
import { fetchPublicationV2 } from '../../utils/entities/manifest.ts';
import { joinNames } from '../../utils/joinNames.ts';
import { withGeneralQuestions } from '../../utils/pageNextQuestions.ts';
import { formatRecordDate } from '../../utils/recordDates.ts';
import { CopyCitation } from '../CopyCitation.tsx';
import { PageToolbar, type PageSearchProps } from '../PageToolbar.tsx';
import { AsyncState } from '../ui/AsyncState.tsx';
import { Breadcrumb } from '../ui/Breadcrumb.tsx';
import { ControlRow } from '../ui/ControlRow.tsx';
import { NextQuestions } from '../ui/NextQuestions.tsx';
import { EntityDossierView } from './EntityDossierView.tsx';
import { PowerDiffView } from './PowerDiffView.tsx';
import { SixDegreesView } from './SixDegreesView.tsx';

export interface EntitiesExplorerViewProps extends PageSearchProps {
  tab: EntitiesTab;
  entityId?: string;
  initialQuery?: string;
  src?: string;
  dst?: string;
  onGoHome: () => void;
  onNavigateEntities: (
    next: { tab: EntitiesTab; entityId?: string; src?: string; dst?: string },
    replace?: boolean
  ) => void;
  /** Names the page in the browser tab, once it is known. */
  onTitleResolved?: (title: string) => void;
}

const PUBLICATION_URL =
  (import.meta.env?.VITE_SPICYENTITIES_PUBLICATION_URL as string | undefined) ||
  SPICYENTITIES_PUBLICATION_URL;

const REMOTE_WORKER_URL =
  (import.meta.env?.VITE_ENTITIES_GRAPH_WORKER_URL as string | undefined) || undefined;

const EXPLORER_TABS: ReadonlyArray<{
  id: EntitiesTab;
  label: string;
  Icon: typeof FileSearch;
}> = [
  { id: 'dossier', label: 'Look up a name', Icon: FileSearch },
  { id: 'six-degrees', label: 'Find a connection', Icon: Network },
  { id: 'power-diff', label: 'What changed', Icon: GitCompareArrows },
];

export function EntitiesExplorerView({
  tab,
  entityId = '',
  initialQuery = '',
  src = '',
  dst = '',
  onGoHome,
  onNavigateEntities,
  onTitleResolved,
  ...search
}: EntitiesExplorerViewProps) {
  const [manifest, setManifest] = useState<PublicationV2Manifest | null>(null);
  const [manifestError, setManifestError] = useState<string | null>(null);
  const [profileTitle, setProfileTitle] = useState<{ entityId: string; title: string } | null>(null);
  const [examples, setExamples] = useState<DirectoryEntityItem[]>([]);

  useEffect(() => {
    const controller = new AbortController();
    fetchPublicationV2(PUBLICATION_URL, { signal: controller.signal })
      .then((pub) => {
        if (controller.signal.aborted) return;
        setManifest(pub);
        setManifestError(null);
      })
      .catch((err) => {
        if (!controller.signal.aborted) {
          setManifestError(formatEntitiesErrorForReader(err, 'the public records'));
        }
      });
    loadExampleNames(controller.signal).then(
      (items) => {
        if (!controller.signal.aborted) setExamples(items);
      },
      () => {
        // Expected: the page works without examples.
      }
    );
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

  const isProfile = tab === 'dossier' && Boolean(entityId);
  // Kept with its ID, so the next page never shows the last one's name.
  const pageTitle = isProfile && profileTitle?.entityId === entityId ? profileTitle.title : null;
  const reportTitle = useCallback(
    (title: string) => {
      setProfileTitle({ entityId, title });
      onTitleResolved?.(title);
    },
    [entityId, onTitleResolved]
  );
  const tabLabel = EXPLORER_TABS.find(({ id }) => id === tab)?.label ?? ENTITIES_PAGE_NAME;
  const counts = manifest ? formatEntitiesReleaseCounts(manifest) : [];

  return (
    <div className="pb-16">
      <PageToolbar
        search={search}
        relatedLink={
          isProfile
            ? { label: 'Look up another name', href: '#/entities' }
            : { label: 'All dashboards', href: '#/dashboards' }
        }
      />

      <main className="mx-auto max-w-6xl px-4 sm:px-6 pt-7 space-y-6">
        <div>
          <Breadcrumb
            items={[
              { label: 'Home', href: '#/', onClick: onGoHome },
              ...(isProfile
                ? [{ label: ENTITIES_PAGE_NAME, href: '#/entities' }, { label: pageTitle ?? 'Entity' }]
                : [{ label: ENTITIES_PAGE_NAME }]),
            ]}
            className={isProfile ? '' : 'mb-3'}
          />
          {!isProfile && (
            <>
              <h1 className="font-editorial font-normal text-2xl sm:text-3xl text-ink">
                Connections: companies, officials, and lobbying
              </h1>
              <p className="mt-2 max-w-3xl text-sm sm:text-base text-ink-secondary leading-relaxed">
                See the owners, leaders and lobbyists behind a company, and what connects it to
                government. The same lookup works for agencies, nonprofits, lawmakers and judges. We call
                each organization or person an entity
                {counts.length > 0 ? `. The public records here cover ${joinNames(counts)}` : ''}.
              </p>
              <p className="mt-2 max-w-3xl text-sm text-ink-secondary leading-relaxed">
                People are here because public records name them in a public or business role, such as
                running a company or testifying to Congress. Private individuals are left out.
              </p>
              <ExplorerTabs current={tab} />
            </>
          )}
        </div>

        {manifestError && !isProfile && (
          <AsyncState
            kind="failed"
            subject="the public records"
            title="The data did not load"
            detail={manifestError}
            retryable={false}
          />
        )}

        {tab === 'dossier' && (
          <EntityDossierView
            manifest={manifest}
            manifestError={manifestError}
            entityId={entityId}
            initialQuery={initialQuery}
            examples={examples}
            onNavigateEntity={navigateEntity}
            onOpenSixDegrees={openSixDegreesFrom}
            onOpenSixDegreesPair={openSixDegreesPair}
            onTitleResolved={reportTitle}
          />
        )}

        {tab === 'six-degrees' && (
          <SixDegreesView
            manifest={manifest}
            srcEntityId={src}
            dstEntityId={dst}
            examples={examples}
            remoteWorkerUrl={REMOTE_WORKER_URL}
            onUpdateQuery={updateSixDegreesQuery}
          />
        )}

        {tab === 'power-diff' && <PowerDiffView manifest={manifest} />}

        {manifest && (
          <EntitiesSources
            manifest={manifest}
            title={isProfile ? (pageTitle ?? 'Entity') : `${ENTITIES_PAGE_NAME}: ${tabLabel}`}
            entityId={pageTitle ? entityId : undefined}
          />
        )}

        <NextQuestions askAi={aiQuestionsOfDashboard('company-ownership-and-boards')} askAiIntro={aiIntroOfDashboard('company-ownership-and-boards')} questions={withGeneralQuestions([], '#/entities')} className="pt-4" />
      </main>
    </div>
  );
}

function ExplorerTabs({ current }: { current: EntitiesTab }) {
  return (
    <nav aria-label={`${ENTITIES_PAGE_NAME} views`} className="mt-5 grid grid-cols-3 gap-2 sm:flex">
      {EXPLORER_TABS.map(({ id, label, Icon }) => (
        <a
          key={id}
          href={entitiesRouteHref({ tab: id })}
          aria-current={current === id ? 'page' : undefined}
          className={`inline-flex min-h-11 items-center justify-center gap-1.5 rounded-md border px-1 text-center text-xs transition-colors sm:min-h-9 sm:px-3 sm:text-sm ${
            current === id
              ? 'border-accent-line bg-tint font-semibold text-link'
              : 'border-line-strong bg-card font-medium text-ink hover:border-accent-line hover:bg-subtle'
          }`}
        >
          <Icon className="h-4 w-4 shrink-0 max-sm:hidden" aria-hidden="true" />
          <span>{label}</span>
        </a>
      ))}
    </nav>
  );
}

/** The end of every entities page: what the data is, what it leaves out and how to cite it. */
function EntitiesSources({
  manifest,
  title,
  entityId,
}: {
  manifest: PublicationV2Manifest;
  title: string;
  entityId?: string;
}) {
  const version = formatReleaseName(manifest.releaseId);
  const published = formatRecordDate(manifest.publishedAt.slice(0, 10), 'exact_day');
  return (
    <section aria-labelledby="entities-sources-heading" className="border-t border-line pt-5">
      <h2 id="entities-sources-heading" className="text-sm font-semibold text-ink">
        Check or cite this page
      </h2>
      <p className="mt-1 max-w-prose text-xs leading-relaxed text-ink-muted">
        {version} of the data, published {published}. Private individuals and records still being verified are not
        included. Neither are campaign contributions and officials’ financial disclosures, because federal law limits how
        those can be used.
      </p>
      {entityId && (
        <p className="mt-1 text-xs text-ink-muted">
          {SITE_NAME} ID: <span className="font-mono civic-id-wrap">{entityId}</span>
        </p>
      )}
      <ControlRow className="mt-3">
        <CopyCitation
          source={{ publisher: SITE_NAME, title: `${ENTITIES_PAGE_NAME}, from public filings` }}
          coverage={`${version.toLowerCase()}, published ${published}`}
          title={title}
        />
      </ControlRow>
    </section>
  );
}
