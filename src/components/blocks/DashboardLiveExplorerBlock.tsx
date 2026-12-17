import type { ExplorerRequest } from '../../utils/destinationModel';
import { ActionDestination } from '../ActionDestination';
import { useEffect, useState } from 'react';
import { ArrowRight, ExternalLink, Search } from 'lucide-react';
import type { EntityArchetypeId } from '../../types/civic';
import {
  formatLifecycleEventKind,
  formatRelationshipLabel,
  formatTopicRelationLabel,
} from '../../utils/formatters';
import {
  fetchAtlasBridge,
  fetchConflictTriangles,
  fetchLifecycleTimeline,
  fetchLivingLawLineage,
} from '../../utils/multiCatalogClient';
import { composeOfficialSourceLink } from '../../utils/officialUrlComposer';
import { CivicLink } from '../CivicLink';

interface DashboardLiveExplorerBlockProps {
  insightId: ExplorerId;
  submitted?: ExplorerRequest;
  onExplore: (request: ExplorerRequest) => void;
  onOpenArchetype: (archetype: EntityArchetypeId, key: string) => void;
}

const explorers = {
  'insight-popular-act-churn': {
    initial: 'Clean Water', limit: 25,
    load: ({ query }: ExplorerRequest, limit: number) => fetchLivingLawLineage(query, limit),
  },
  'insight-topic-atlas': {
    initial: 'Energy', limit: 12,
    load: ({ query, filter }: ExplorerRequest, limit: number) => fetchAtlasBridge(query, filter, limit),
  },
  'insight-pre-flagged-conflicts': {
    initial: '', limit: 20,
    load: ({ filter }: ExplorerRequest, limit: number) => fetchConflictTriangles(filter, limit),
  },
  'insight-agency-lineage': {
    initial: '', limit: 20,
    load: ({ query }: ExplorerRequest, limit: number) => fetchLifecycleTimeline(query, limit, 'agencies'),
  },
  'insight-catalog-integrity': {
    initial: '', limit: 20,
    load: ({ query }: ExplorerRequest, limit: number) => fetchLifecycleTimeline(query, limit, 'entities'),
  },
};

type ExplorerId = keyof typeof explorers;
type ExplorerResult = Awaited<ReturnType<typeof explorers[ExplorerId]['load']>>;

export function hasLiveExplorerForInsight(insightId: string): insightId is ExplorerId {
  return Object.hasOwn(explorers, insightId);
}

export function DashboardLiveExplorerBlock({
  insightId,
  submitted,
  onExplore,
  onOpenArchetype,
}: DashboardLiveExplorerBlockProps) {
  const explorer = explorers[insightId];
  const agencyHistory = insightId === 'insight-agency-lineage';
  const [initial] = useState({ query: explorer.initial, filter: 'all' });
  const request = submitted ?? initial;
  const [query, setQuery] = useState(request.query);
  useEffect(() => setQuery(request.query), [request]);
  const [response, setResponse] = useState<{ request: ExplorerRequest; data?: ExplorerResult }>();
  const loading = response?.request !== request;
  const data = loading ? undefined : response.data;

  useEffect(() => {
    let active = true;
    explorer.load(request, explorer.limit).then(
      data => { if (active) setResponse({ request, data }); },
      () => { if (active) setResponse({ request }); }
    );
    return () => { active = false; };
  }, [explorer, request]);

  function search(nextQuery = query, filter = request.filter) {
    onExplore({ query: nextQuery.trim().slice(0, 100), filter });
  }

  if (!loading && !data) {
    return (
      <section role="alert" className="rounded-xl border border-[#dfe5dc] bg-white p-5">
        <p>We couldn’t load results{request.query ? ` for “${request.query}”` : ''}. Your search is saved here.</p>
        <button type="button" onClick={() => onExplore({ ...request })}
          className="mt-2 rounded-md bg-[#245c3a] px-4 py-2 text-sm font-semibold text-white">Retry search</button>
      </section>
    );
  }

  const lawItems = data && 'totalPopularActs' in data ? data.items : [];
  const atlasHits = data && 'hits' in data ? data.hits : [];
  const atlasSchemes = response?.data && 'schemes' in response.data ? response.data.schemes : [];
  const conflictItems = data && 'totalConflicts' in data ? data.items : [];
  const lifecycleItems = data && 'totalLifecycleEvents' in data ? data.items : [];
  const count = data && ('hits' in data ? data.hits.length : data.items.length);
  const resultCount = (
    <span role="status" className="text-xs text-muted tabular-nums">
      {count == null ? 'Searching…' : `${count} shown · up to ${explorer.limit} results${request.query ? ` for “${request.query}”` : ''}`}
    </span>
  );

  return (
    <section className="rounded-xl border border-[#dfe5dc] bg-white p-5 sm:p-6">
      {/* 1. LIVE LANDMARK FEDERAL ACTS SEARCH */}
      {insightId === 'insight-popular-act-churn' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-baseline justify-between gap-2 pb-3 border-b border-[#edf1eb]">
            <div>
              <h2 className="font-editorial font-normal text-2xl text-[#1a211d]">
                Look up laws by popular name
              </h2>
              <p className="mt-0.5 text-xs sm:text-sm text-[#4f6055]">
                Search by act name or U.S. Code title number. Table III keys identify entries in the U.S. Code classification tables.
              </p>
            </div>
            {resultCount}
          </div>

          <form
            onSubmit={e => { e.preventDefault(); search(); }}
            className="flex flex-wrap items-center gap-2.5"
          >
            <div className="relative flex-1 min-w-[220px]">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted"
                aria-hidden="true"
              />
              <input
                type="text"
                maxLength={100}
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                aria-label="Search landmark federal laws"
                placeholder="Search any act (e.g. Clean Water Act, Social Security, Title 42)..."
                className="w-full rounded-md border border-input-border bg-[#fcfcf7] pl-9 pr-3 py-2 text-sm text-[#1a211d] focus:border-[#245c3a] focus:outline-none"
              />
            </div>
            <button
              type="submit"
              disabled={loading}
              className="rounded-md bg-[#245c3a] px-4 py-2 text-sm font-semibold text-white whitespace-nowrap hover:bg-[#1b472c] cursor-pointer"
            >
              {loading ? 'Searching...' : 'Search Laws'}
            </button>
          </form>

          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted">
            <span>Quick examples:</span>
            {[
              'Clean Air Act',
              'Social Security Act',
              'Inflation Reduction',
              'Federal Power Act',
            ].map((sample) => (
              <button
                key={sample}
                type="button"
                onClick={() => {
                  setQuery(sample);
                  search(sample);
                }}
                className="font-semibold text-[#245c3a] hover:underline cursor-pointer"
              >
                {sample}
              </button>
            ))}
          </div>

          <div className="overflow-x-auto border-t border-[#edf1eb]">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-[#dfe5dc] bg-[#f3f6f1] text-xs font-semibold uppercase tracking-wide text-[#4f6055]">
                  <th className="px-3.5 py-2.5">Popular Act Name</th>
                  <th className="px-3.5 py-2.5">U.S. Code Section</th>
                  <th className="px-3.5 py-2.5">Statutes at Large</th>
                  <th className="px-3.5 py-2.5">Table III key</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#edf1eb]">
                {lawItems.length === 0 ? (
                  <tr>
                    <td
                      colSpan={4}
                      className="px-3.5 py-6 text-center text-muted"
                    >
                      {loading
                        ? 'Searching federal laws...'
                        : 'No laws matched that search term. Try a broader act name or U.S. Code title.'}
                    </td>
                  </tr>
                ) : (
                  lawItems.map((item, idx) => {
                    const hasUsc = Boolean(item.uscTitle && item.uscSection);
                    const uscText = hasUsc
                      ? `${item.uscTitle} U.S.C. § ${item.uscSection}`
                      : item.uscTitle
                        ? `Title ${item.uscTitle} U.S.C.`
                        : '';
                    const uscOfficial = uscText
                      ? composeOfficialSourceLink(uscText, 'usc')
                      : null;
                    const statText = item.statutesAtLarge?.trim() || '';
                    const statOfficial = statText
                      ? composeOfficialSourceLink(statText, 'stat')
                      : null;
                    const plawText = item.table3Key?.trim() || '';
                    const plawOfficial = plawText
                      ? composeOfficialSourceLink(plawText, 'Public Law Key')
                      : null;
                    const seeAlsoTarget = item.seeAlso?.trim() || '';
                    return (
                    <tr
                      key={`${item.name}-${idx}`}
                      className="hover:bg-[#fcfcf7]"
                    >
                      <td className="px-3.5 py-2.5 font-medium text-[#1a211d]">
                        <CivicLink
                          text={item.name}
                          explicitArchetype="popular-act"
                          explicitKey={item.name}
                          className="font-medium"
                        />
                      </td>
                      <td className="px-3.5 py-2.5 font-mono text-[#245c3a] tabular-nums">
                        {uscText && uscOfficial ? (
                          <a
                            href={uscOfficial.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            aria-label={uscOfficial.label}
                            title={uscOfficial.label}
                            className="inline-flex items-center gap-1 text-[#245c3a] hover:underline"
                          >
                            <span>{uscText}</span>
                            <ExternalLink className="h-3 w-3 shrink-0 opacity-75" aria-hidden="true" />
                          </a>
                        ) : uscText ? (
                          <span>{uscText}</span>
                        ) : seeAlsoTarget ? (
                          <span className="font-sans text-xs text-[#4f6055]">
                            See:{' '}
                            <CivicLink
                              text={seeAlsoTarget}
                              explicitArchetype="popular-act"
                              explicitKey={seeAlsoTarget}
                              className="font-medium text-[#245c3a]"
                            />
                          </span>
                        ) : (
                          <span className="text-[#8a9a90]" aria-label="Not listed">
                            —
                          </span>
                        )}
                      </td>
                      <td className="px-3.5 py-2.5 font-mono text-[#4f6055] tabular-nums">
                        {statText && statOfficial ? (
                          <a
                            href={statOfficial.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            aria-label={statOfficial.label}
                            title={statOfficial.label}
                            className="inline-flex items-center gap-1 text-[#245c3a] hover:underline"
                          >
                            <span>{statText}</span>
                            <ExternalLink className="h-3 w-3 shrink-0 opacity-75" aria-hidden="true" />
                          </a>
                        ) : statText ? (
                          <span>{statText}</span>
                        ) : (
                          <span className="text-[#8a9a90]" aria-label="Not listed">
                            —
                          </span>
                        )}
                      </td>
                      <td className="px-3.5 py-2.5 font-mono text-[#4f6055] tabular-nums">
                        {plawText && plawOfficial ? (
                          <a
                            href={plawOfficial.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            aria-label={plawOfficial.label}
                            title={plawOfficial.label}
                            className="inline-flex items-center gap-1 text-[#245c3a] hover:underline"
                          >
                            <span>{plawText}</span>
                            <ExternalLink className="h-3 w-3 shrink-0 opacity-75" aria-hidden="true" />
                          </a>
                        ) : plawText ? (
                          <span>{plawText}</span>
                        ) : (
                          <span className="text-[#8a9a90]" aria-label="Not listed">
                            —
                          </span>
                        )}
                      </td>
                      <td className="px-3.5 py-2.5 text-right">
                        <button
                          type="button"
                          onClick={() =>
                            onOpenArchetype('popular-act', item.name)
                          }
                          className="inline-flex items-center gap-1 font-semibold text-[#245c3a] hover:underline whitespace-nowrap cursor-pointer"
                        >
                          <span>Open</span>
                          <ArrowRight className="h-3 w-3" aria-hidden="true" />
                        </button>
                      </td>
                    </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* 2. LIVE CROSS-BRANCH POLICY TOPIC SEARCH */}
      {insightId === 'insight-topic-atlas' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-baseline justify-between gap-2 pb-3 border-b border-[#edf1eb]">
            <div>
              <h2 className="font-editorial font-normal text-2xl text-[#1a211d]">
                Compare policy terms across topic lists
              </h2>
              <p className="mt-0.5 text-xs sm:text-sm text-[#4f6055]">
                Choose a list or search across all lists. Terms with the same name open together so you can compare how each source classifies them.
              </p>
            </div>
            {resultCount}
          </div>

          <form
            onSubmit={e => { e.preventDefault(); search(); }}
            className="flex flex-wrap items-center gap-2.5"
          >
            <div className="relative flex-1 min-w-[220px]">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted"
                aria-hidden="true"
              />
              <input
                type="text"
                maxLength={100}
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                aria-label="Search policy topics across government"
                placeholder="Search any policy subject (e.g. Energy, Healthcare, Antitrust, Water)..."
                className="w-full rounded-md border border-input-border bg-[#fcfcf7] pl-9 pr-3 py-2 text-sm text-[#1a211d] focus:border-[#245c3a] focus:outline-none"
              />
            </div>
            <select
              aria-label="Filter by government topic list"
              value={request.filter}
              onChange={e => search(query, e.target.value)}
              className="rounded-md border border-input-border bg-[#fcfcf7] px-3 py-2 text-xs font-medium text-[#1a211d] max-w-[260px]"
            >
              <option value="all">All topic lists</option>
              {atlasSchemes.map((s) => (
                <option key={s.scheme} value={s.scheme}>
                  {s.name || s.scheme}
                </option>
              ))}
            </select>
            <button
              type="submit"
              disabled={loading}
              className="rounded-md bg-[#245c3a] px-4 py-2 text-sm font-semibold text-white whitespace-nowrap hover:bg-[#1b472c] cursor-pointer"
            >
              {loading ? 'Searching...' : 'Find Matches'}
            </button>
          </form>

          {!loading && atlasHits.length === 0 && (
            <p className="text-sm text-muted">No terms match. Try fewer words or select all topic lists.</p>
          )}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
            {atlasHits.map((hit, idx) => (
              <div
                key={`${hit.resource}-${idx}`}
                className="rounded-lg border border-[#dfe5dc] bg-[#fcfcf7] p-4"
              >
                <div className="flex items-center justify-between gap-2 text-xs text-muted">
                  <span className="font-semibold text-[#245c3a] [overflow-wrap:anywhere]">
                    <CivicLink
                      text={hit.schemeShortName}
                      colKey="scheme"
                      accent
                      className="font-semibold"
                    />
                  </span>
                </div>
                <div className="mt-1 font-editorial text-lg text-[#1a211d]">
                  <CivicLink
                    text={hit.label}
                    explicitArchetype="atlas-concept"
                    explicitKey={hit.resource}
                  />
                </div>
                {hit.related.length > 0 && (
                  <div className="mt-2 space-y-1 border-t border-[#edf1eb] pt-2 text-xs text-[#4f6055]">
                    {hit.related.slice(0, 3).map((rel, rIdx) => (
                      <div key={rIdx} className="[overflow-wrap:anywhere]">
                        <span className="font-medium text-muted">
                          {formatTopicRelationLabel(rel.predicate)}:
                        </span>{' '}
                        <CivicLink
                          text={rel.targetLabel}
                          explicitArchetype="atlas-concept"
                          explicitKey={rel.targetResource}
                          className="font-medium"
                        />{' '}
                        <span className="text-muted">
                          ({rel.targetScheme})
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 3. LIVE FLAGGED CONFLICTS FILTER */}
      {insightId === 'insight-pre-flagged-conflicts' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-[#edf1eb]">
            <div>
              <h2 className="font-editorial font-normal text-2xl text-[#1a211d]">
                Review flags and former officials
              </h2>
              <p className="mt-0.5 text-xs sm:text-sm text-[#4f6055]">
                A flag identifies a disagreement in the source data. A former role describes a relationship. Neither establishes misconduct.
              </p>
            </div>
            {resultCount}
          </div>

          <div
            role="group"
            aria-label="Filter conflict type"
            className="inline-flex flex-wrap items-center gap-1.5"
          >
            {(
              [
                ['all', 'Both categories'],
                ['relationship-conflict', 'Data conflicts'],
                ['revolving-door', 'Former Officials'],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                aria-pressed={request.filter === key}
                onClick={() => search('', key)}
                className={`rounded-md border px-3 py-1.5 text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                  request.filter === key
                    ? 'border-[#245c3a] bg-[#245c3a] text-white'
                    : 'border-[#dfe5dc] bg-[#fcfcf7] text-[#3a4a40] hover:border-[#245c3a]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="overflow-x-auto border-t border-[#edf1eb]">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-[#dfe5dc] bg-[#f3f6f1] text-xs font-semibold uppercase tracking-wide text-[#4f6055]">
                  <th className="px-3.5 py-2.5">Person or organization</th>
                  <th className="px-3.5 py-2.5">Role / Connection</th>
                  <th className="px-3.5 py-2.5">Related record</th>
                  <th className="px-3.5 py-2.5">Category</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#edf1eb]">
                {loading || !conflictItems.length ? (
                  <tr>
                    <td
                      colSpan={4}
                      className="px-3.5 py-6 text-center text-muted"
                    >
                      {loading ? 'Loading records…' : 'No records match this category.'}
                    </td>
                  </tr>
                ) : (
                  conflictItems.map((item, idx) => (
                    <tr
                      key={`${item.id}-${idx}`}
                      className="hover:bg-[#fcfcf7]"
                    >
                      <td className="px-3.5 py-2.5 font-medium text-[#1a211d]">
                        <ActionDestination text={item.officialName} destination={item.subjectDestination ?? { kind: 'none' }} />
                      </td>
                      <td className="px-3.5 py-2.5 text-[#4f6055]">
                        {formatRelationshipLabel(item.relationshipType)}
                      </td>
                      <td className="px-3.5 py-2.5 font-medium text-[#1a211d]">
                        <ActionDestination text={item.organizationName} destination={item.objectDestination ?? { kind: 'none' }} />
                      </td>
                      <td className="px-3.5 py-2.5 font-semibold text-[#8c3b23]">
                        {item.conflictKind === 'relationship-conflict'
                          ? 'Data conflict flag'
                          : 'Former Official'}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* 4. LIVE AGENCY REORGANIZATIONS & LIFECYCLE HISTORY FILTER */}
      {(insightId === 'insight-agency-lineage' ||
        insightId === 'insight-catalog-integrity') && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-baseline justify-between gap-2 pb-3 border-b border-[#edf1eb]">
            <div>
              <h2 className="font-editorial font-normal text-2xl text-[#1a211d]">
                {agencyHistory ? 'Agency reorganizations' : 'Organization name and status changes'}
              </h2>
              <p className="mt-0.5 text-xs sm:text-sm text-[#4f6055]">
                {agencyHistory ? 'Find an agency by its current or previous name.' :
                  'Filter mergers, splits and name changes by organization, event type or identifier. Inactive records retain their historical names.'}
              </p>
            </div>
            {resultCount}
          </div>

          <form
            onSubmit={e => { e.preventDefault(); search(); }}
            className="flex flex-wrap items-center gap-2.5"
          >
            <div className="relative flex-1 min-w-[220px]">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted"
                aria-hidden="true"
              />
              <input
                type="text"
                maxLength={100}
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                aria-label="Filter reorganizations and status changes"
                placeholder={agencyHistory ? 'Agency or predecessor name' : 'Organization, change or ID'}
                className="w-full rounded-md border border-input-border bg-[#fcfcf7] pl-9 pr-3 py-2 text-sm text-[#1a211d] focus:border-[#245c3a] focus:outline-none"
              />
            </div>
            <button
              type="submit"
              disabled={loading}
              className="rounded-md bg-[#245c3a] px-4 py-2 text-sm font-semibold text-white whitespace-nowrap hover:bg-[#1b472c] cursor-pointer"
            >
              {loading ? 'Filtering...' : 'Filter History'}
            </button>
          </form>

          <div className="overflow-x-auto border-t border-[#edf1eb]">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-[#dfe5dc] bg-[#f3f6f1] text-xs font-semibold uppercase tracking-wide text-[#4f6055]">
                  <th className="px-3.5 py-2.5">Effective Date</th>
                  <th className="px-3.5 py-2.5">{agencyHistory ? 'Successor' : 'Organization'}</th>
                  <th className="px-3.5 py-2.5">Change Type</th>
                  <th className="px-3.5 py-2.5">Source</th>
                  <th className="px-3.5 py-2.5">{agencyHistory ? 'Predecessor and evidence' : 'Related record and evidence'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#edf1eb]">
                {lifecycleItems.length === 0 ? (
                  <tr>
                    <td
                      colSpan={5}
                      className="px-3.5 py-6 text-center text-muted"
                    >
                      {loading
                        ? 'Loading history...'
                        : 'No recorded transitions matched that filter.'}
                    </td>
                  </tr>
                ) : (
                  lifecycleItems.map((ev, idx) => (
                    <tr
                      key={`${ev.id}-${idx}`}
                      className="hover:bg-[#fcfcf7]"
                    >
                      <td className="px-3.5 py-2.5 font-mono text-[#1a211d] tabular-nums whitespace-nowrap">
                        {ev.date || 'Unknown'}
                      </td>
                      <td className="px-3.5 py-2.5 font-medium text-[#1a211d]">
                        <ActionDestination text={ev.entityName} destination={ev.entityDestination ?? { kind: 'none' }} />
                      </td>
                      <td className="px-3.5 py-2.5 font-medium text-[#245c3a]">
                        {formatLifecycleEventKind(ev.eventKind)}
                      </td>
                      <td className="px-3.5 py-2.5 text-muted">
                        {ev.sourceCatalog === 'refspec'
                          ? 'RefSpec'
                          : 'SpicyEntities'}
                      </td>
                      <td className="px-3.5 py-2.5 text-[#4f6055]">
                        {ev.relatedName ? (
                          <>
                            <ActionDestination text={ev.relatedName} destination={ev.relatedDestination ?? { kind: 'none' }} />
                            {' · '}
                            <details className="mt-1"><summary className="cursor-pointer font-medium text-forest">Source notes</summary>{ev.evidence}</details>
                          </>
                        ) : (
                          ev.evidence
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </section>
  );
}
