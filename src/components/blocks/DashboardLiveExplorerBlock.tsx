import { FormEvent, useEffect, useState } from 'react';
import { ArrowRight, ExternalLink, Search } from 'lucide-react';
import {
  AtlasConceptHit,
  ConflictTriangleItem,
  EntityArchetypeId,
  LifecycleTimelineItem,
  PopularActLineageItem,
} from '../../types/civic';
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
  insightId: string;
  onOpenArchetype: (archetype: EntityArchetypeId, key: string) => void;
}

const SUPPORTED_INSIGHT_IDS = new Set([
  'insight-popular-act-churn',
  'insight-topic-atlas',
  'insight-pre-flagged-conflicts',
  'insight-agency-lineage',
  'insight-catalog-integrity',
]);

export function hasLiveExplorerForInsight(insightId: string): boolean {
  return SUPPORTED_INSIGHT_IDS.has(insightId);
}

export function DashboardLiveExplorerBlock({
  insightId,
  onOpenArchetype,
}: DashboardLiveExplorerBlockProps) {
  // 1. Landmark Federal Acts search
  const [lawQuery, setLawQuery] = useState('Clean Water');
  const [lawTotal, setLawTotal] = useState<number | null>(null);
  const [lawItems, setLawItems] = useState<PopularActLineageItem[]>([]);
  const [lawLoading, setLawLoading] = useState(false);

  // 2. Policy Topics search
  const [atlasQuery, setAtlasQuery] = useState('Energy');
  const [atlasScheme, setAtlasScheme] = useState('all');
  const [atlasSchemes, setAtlasSchemes] = useState<
    { scheme: string; name: string }[]
  >([]);
  const [atlasHits, setAtlasHits] = useState<AtlasConceptHit[]>([]);
  const [atlasTotal, setAtlasTotal] = useState<number | null>(null);
  const [atlasLoading, setAtlasLoading] = useState(false);

  // 3. Flagged relationship records filter
  const [conflictFilter, setConflictFilter] = useState<
    'all' | 'relationship-conflict' | 'revolving-door'
  >('all');
  const [conflictItems, setConflictItems] = useState<ConflictTriangleItem[]>(
    []
  );
  const [conflictTotal, setConflictTotal] = useState<number | null>(null);
  const [conflictLoading, setConflictLoading] = useState(false);

  // 4. Lifecycle / Agency history search
  const [lifecycleQuery, setLifecycleQuery] = useState('');
  const [lifecycleItems, setLifecycleItems] = useState<LifecycleTimelineItem[]>(
    []
  );
  const [lifecycleCounts, setLifecycleCounts] = useState<{
    agencies: number;
    events: number;
    redirects: number;
  } | null>(null);
  const [lifecycleLoading, setLifecycleLoading] = useState(false);

  useEffect(() => {
    let active = true;

    if (insightId === 'insight-popular-act-churn') {
      setLawLoading(true);
      fetchLivingLawLineage(lawQuery, 25)
        .then((res) => {
          if (!active) return;
          setLawTotal(res.totalPopularActs);
          setLawItems(res.items);
        })
        .catch(() => {})
        .finally(() => {
          if (active) setLawLoading(false);
        });
    } else if (insightId === 'insight-topic-atlas') {
      setAtlasLoading(true);
      fetchAtlasBridge(atlasQuery, atlasScheme, 18)
        .then((res) => {
          if (!active) return;
          setAtlasSchemes(res.schemes);
          setAtlasTotal(res.totalConcepts);
          setAtlasHits(res.hits);
        })
        .catch(() => {})
        .finally(() => {
          if (active) setAtlasLoading(false);
        });
    } else if (insightId === 'insight-pre-flagged-conflicts') {
      setConflictLoading(true);
      fetchConflictTriangles(conflictFilter, 30)
        .then((res) => {
          if (!active) return;
          setConflictTotal(res.totalConflicts);
          setConflictItems(res.items);
        })
        .catch(() => {})
        .finally(() => {
          if (active) setConflictLoading(false);
        });
    } else if (
      insightId === 'insight-agency-lineage' ||
      insightId === 'insight-catalog-integrity'
    ) {
      setLifecycleLoading(true);
      fetchLifecycleTimeline(lifecycleQuery, 25)
        .then((res) => {
          if (!active) return;
          setLifecycleItems(res.items);
          setLifecycleCounts({
            agencies: res.totalAgencyEvents,
            events: res.totalLifecycleEvents,
            redirects: res.totalRedirects,
          });
        })
        .catch(() => {})
        .finally(() => {
          if (active) setLifecycleLoading(false);
        });
    }

    return () => {
      active = false;
    };
  }, [insightId]);

  if (!SUPPORTED_INSIGHT_IDS.has(insightId)) {
    return null;
  }

  async function handleLawSearch(e?: FormEvent, nextQuery?: string) {
    if (e) e.preventDefault();
    const q = nextQuery ?? lawQuery;
    setLawLoading(true);
    try {
      const res = await fetchLivingLawLineage(q, 25);
      setLawTotal(res.totalPopularActs);
      setLawItems(res.items);
    } finally {
      setLawLoading(false);
    }
  }

  async function handleAtlasSearch(e?: FormEvent, nextScheme?: string) {
    if (e) e.preventDefault();
    const s = nextScheme ?? atlasScheme;
    setAtlasLoading(true);
    try {
      const res = await fetchAtlasBridge(atlasQuery, s, 18);
      setAtlasSchemes(res.schemes);
      setAtlasTotal(res.totalConcepts);
      setAtlasHits(res.hits);
    } finally {
      setAtlasLoading(false);
    }
  }

  async function handleConflictFilter(
    nextFilter: 'all' | 'relationship-conflict' | 'revolving-door'
  ) {
    setConflictFilter(nextFilter);
    setConflictLoading(true);
    try {
      const res = await fetchConflictTriangles(nextFilter, 30);
      setConflictTotal(res.totalConflicts);
      setConflictItems(res.items);
    } finally {
      setConflictLoading(false);
    }
  }

  async function handleLifecycleSearch(e?: FormEvent) {
    if (e) e.preventDefault();
    setLifecycleLoading(true);
    try {
      const res = await fetchLifecycleTimeline(lifecycleQuery, 25);
      setLifecycleItems(res.items);
      setLifecycleCounts({
        agencies: res.totalAgencyEvents,
        events: res.totalLifecycleEvents,
        redirects: res.totalRedirects,
      });
    } finally {
      setLifecycleLoading(false);
    }
  }

  return (
    <section className="rounded-xl border border-[#dfe5dc] bg-white p-5 sm:p-6">
      {/* 1. LIVE LANDMARK FEDERAL ACTS SEARCH */}
      {insightId === 'insight-popular-act-churn' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-baseline justify-between gap-2 pb-3 border-b border-[#edf1eb]">
            <div>
              <h2 className="font-editorial font-normal text-2xl text-[#1a211d]">
                Search All Landmark Federal Laws
              </h2>
              <p className="mt-0.5 text-xs sm:text-sm text-[#4f6055]">
                Look up any famous act by popular name or U.S. Code title to
                see the U.S. Code sections and public profile behind it.
              </p>
            </div>
            <span className="font-mono text-xs text-[#6c7d72] tabular-nums">
              {lawTotal != null
                ? `${lawTotal.toLocaleString('en-US')} laws indexed`
                : 'Loading index...'}
            </span>
          </div>

          <form
            onSubmit={(e) => handleLawSearch(e)}
            className="flex flex-wrap items-center gap-2.5"
          >
            <div className="relative flex-1 min-w-[220px]">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#6c7d72]"
                aria-hidden="true"
              />
              <input
                type="text"
                value={lawQuery}
                onChange={(e) => setLawQuery(e.target.value)}
                aria-label="Search landmark federal laws"
                placeholder="Search any act (e.g. Clean Water Act, Social Security, Title 42)..."
                className="w-full rounded-md border border-[#bbcaba] bg-[#fcfcf7] pl-9 pr-3 py-2 text-sm text-[#1a211d] focus:border-[#245c3a] focus:outline-none"
              />
            </div>
            <button
              type="submit"
              disabled={lawLoading}
              className="rounded-md bg-[#245c3a] px-4 py-2 text-sm font-semibold text-white whitespace-nowrap hover:bg-[#1b472c] cursor-pointer"
            >
              {lawLoading ? 'Searching...' : 'Search Laws'}
            </button>
          </form>

          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#6c7d72]">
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
                  setLawQuery(sample);
                  handleLawSearch(undefined, sample);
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
                <tr className="border-b border-[#dfe5dc] bg-[#f3f6f1] text-[11px] font-semibold uppercase tracking-wide text-[#4f6055]">
                  <th className="px-3.5 py-2.5">Popular Act Name</th>
                  <th className="px-3.5 py-2.5">U.S. Code Section</th>
                  <th className="px-3.5 py-2.5">Statutes at Large</th>
                  <th className="px-3.5 py-2.5">Public Law</th>
                  <th className="px-3.5 py-2.5 text-right">Profile</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#edf1eb]">
                {lawItems.length === 0 ? (
                  <tr>
                    <td
                      colSpan={5}
                      className="px-3.5 py-6 text-center text-[#6c7d72]"
                    >
                      {lawLoading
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
                          <span className="font-sans text-[12px] text-[#4f6055]">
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
                Translate Policy Topics Across Branches
              </h2>
              <p className="mt-0.5 text-xs sm:text-sm text-[#4f6055]">
                Search official terms across Congress, federal courts, lobbying
                filings, and executive agencies to find matching equivalents.
              </p>
            </div>
            <span className="font-mono text-xs text-[#6c7d72] tabular-nums">
              {atlasTotal != null
                ? `${atlasTotal.toLocaleString('en-US')} policy topics`
                : 'Loading topics...'}
            </span>
          </div>

          <form
            onSubmit={(e) => handleAtlasSearch(e)}
            className="flex flex-wrap items-center gap-2.5"
          >
            <div className="relative flex-1 min-w-[220px]">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#6c7d72]"
                aria-hidden="true"
              />
              <input
                type="text"
                value={atlasQuery}
                onChange={(e) => setAtlasQuery(e.target.value)}
                aria-label="Search policy topics across government"
                placeholder="Search any policy subject (e.g. Energy, Healthcare, Antitrust, Water)..."
                className="w-full rounded-md border border-[#bbcaba] bg-[#fcfcf7] pl-9 pr-3 py-2 text-sm text-[#1a211d] focus:border-[#245c3a] focus:outline-none"
              />
            </div>
            <select
              aria-label="Filter by government topic list"
              value={atlasScheme}
              onChange={(e) => {
                setAtlasScheme(e.target.value);
                handleAtlasSearch(undefined, e.target.value);
              }}
              className="rounded-md border border-[#bbcaba] bg-[#fcfcf7] px-3 py-2 text-xs font-medium text-[#1a211d] max-w-[260px]"
            >
              <option value="all">All 30 Official Topic Lists</option>
              {atlasSchemes.map((s) => (
                <option key={s.scheme} value={s.scheme}>
                  {s.name || s.scheme}
                </option>
              ))}
            </select>
            <button
              type="submit"
              disabled={atlasLoading}
              className="rounded-md bg-[#245c3a] px-4 py-2 text-sm font-semibold text-white whitespace-nowrap hover:bg-[#1b472c] cursor-pointer"
            >
              {atlasLoading ? 'Searching...' : 'Find Matches'}
            </button>
          </form>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
            {atlasHits.slice(0, 12).map((hit, idx) => (
              <div
                key={`${hit.resource}-${idx}`}
                className="rounded-lg border border-[#dfe5dc] bg-[#fcfcf7] p-4"
              >
                <div className="flex items-center justify-between gap-2 text-[11px] text-[#6c7d72]">
                  <span className="font-semibold text-[#245c3a] truncate">
                    <CivicLink
                      text={hit.schemeShortName}
                      colKey="scheme"
                      accent
                      className="font-semibold"
                    />
                  </span>
                  <button
                    type="button"
                    onClick={() => onOpenArchetype('atlas-concept', hit.label)}
                    className="inline-flex items-center gap-1 font-semibold text-[#245c3a] hover:underline whitespace-nowrap cursor-pointer"
                  >
                    <span>Open profile</span>
                    <ArrowRight className="h-3 w-3" aria-hidden="true" />
                  </button>
                </div>
                <div className="mt-1 font-editorial text-lg text-[#1a211d]">
                  <CivicLink
                    text={hit.label}
                    explicitArchetype="atlas-concept"
                    explicitKey={hit.label}
                  />
                </div>
                {hit.related.length > 0 && (
                  <div className="mt-2 space-y-1 border-t border-[#edf1eb] pt-2 text-xs text-[#4f6055]">
                    {hit.related.slice(0, 3).map((rel, rIdx) => (
                      <div key={rIdx} className="truncate">
                        <span className="font-medium text-[#6c7d72]">
                          {formatTopicRelationLabel(rel.predicate)}:
                        </span>{' '}
                        <CivicLink
                          text={rel.targetLabel}
                          explicitArchetype="atlas-concept"
                          explicitKey={rel.targetLabel}
                          className="font-medium"
                        />{' '}
                        <span className="text-[#6c7d72]">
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
                Filter Flagged Relationship Records
              </h2>
              <p className="mt-0.5 text-xs sm:text-sm text-[#4f6055]">
                Switch between source data conflict flags (not a finding of
                misconduct) and former-official transitions, then open any
                record profile.
              </p>
            </div>
            <span className="font-mono text-xs font-semibold text-[#8c3b23] tabular-nums">
              {conflictTotal != null
                ? `${conflictTotal.toLocaleString('en-US')} flagged records`
                : 'Loading records...'}
            </span>
          </div>

          <div
            role="group"
            aria-label="Filter conflict type"
            className="inline-flex flex-wrap items-center gap-1.5"
          >
            {(
              [
                ['all', 'All Flagged'],
                ['relationship-conflict', 'Overlapping Roles'],
                ['revolving-door', 'Former Officials'],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => handleConflictFilter(key)}
                className={`rounded-md border px-3 py-1.5 text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                  conflictFilter === key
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
                <tr className="border-b border-[#dfe5dc] bg-[#f3f6f1] text-[11px] font-semibold uppercase tracking-wide text-[#4f6055]">
                  <th className="px-3.5 py-2.5">Person</th>
                  <th className="px-3.5 py-2.5">Role / Connection</th>
                  <th className="px-3.5 py-2.5">Organization</th>
                  <th className="px-3.5 py-2.5">Flag Type</th>
                  <th className="px-3.5 py-2.5 text-right">Profile</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#edf1eb]">
                {conflictLoading ? (
                  <tr>
                    <td
                      colSpan={5}
                      className="px-3.5 py-6 text-center text-[#6c7d72]"
                    >
                      Loading flagged records...
                    </td>
                  </tr>
                ) : (
                  conflictItems.slice(0, 20).map((item, idx) => (
                    <tr
                      key={`${item.id}-${idx}`}
                      className="hover:bg-[#fcfcf7]"
                    >
                      <td className="px-3.5 py-2.5 font-medium text-[#1a211d]">
                        <CivicLink
                          text={item.officialName}
                          explicitArchetype="executive-official"
                          explicitKey={item.officialId}
                          className="font-medium"
                        />
                      </td>
                      <td className="px-3.5 py-2.5 text-[#4f6055]">
                        {formatRelationshipLabel(item.relationshipType)}
                      </td>
                      <td className="px-3.5 py-2.5 font-medium text-[#1a211d]">
                        <CivicLink
                          text={item.organizationName}
                          explicitArchetype="corporate-family"
                          explicitKey={item.organizationId}
                          className="font-medium"
                        />
                      </td>
                      <td className="px-3.5 py-2.5 font-semibold text-[#8c3b23]">
                        {item.conflictKind === 'relationship-conflict'
                          ? 'Data conflict flag'
                          : 'Former Official'}
                      </td>
                      <td className="px-3.5 py-2.5 text-right">
                        <button
                          type="button"
                          onClick={() =>
                            onOpenArchetype(
                              'executive-official',
                              item.officialId
                            )
                          }
                          className="inline-flex items-center gap-1 font-semibold text-[#245c3a] hover:underline whitespace-nowrap cursor-pointer"
                        >
                          <span>Profile</span>
                          <ArrowRight className="h-3 w-3" aria-hidden="true" />
                        </button>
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
                Search Recorded Reorganizations & Status Changes
              </h2>
              <p className="mt-0.5 text-xs sm:text-sm text-[#4f6055]">
                Filter agency mergers, name changes, and dated public filing
                updates by agency name or event type.
              </p>
            </div>
            <span className="font-mono text-xs text-[#6c7d72] tabular-nums">
              {lifecycleCounts
                ? `${lifecycleCounts.agencies} agency changes · ${lifecycleCounts.events.toLocaleString('en-US')} recorded updates · ${lifecycleCounts.redirects} merged IDs`
                : 'Loading counts...'}
            </span>
          </div>

          <form
            onSubmit={handleLifecycleSearch}
            className="flex flex-wrap items-center gap-2.5"
          >
            <div className="relative flex-1 min-w-[220px]">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#6c7d72]"
                aria-hidden="true"
              />
              <input
                type="text"
                value={lifecycleQuery}
                onChange={(e) => setLifecycleQuery(e.target.value)}
                aria-label="Filter reorganizations and status changes"
                placeholder="Filter by agency name, change type, or ID..."
                className="w-full rounded-md border border-[#bbcaba] bg-[#fcfcf7] pl-9 pr-3 py-2 text-sm text-[#1a211d] focus:border-[#245c3a] focus:outline-none"
              />
            </div>
            <button
              type="submit"
              disabled={lifecycleLoading}
              className="rounded-md bg-[#245c3a] px-4 py-2 text-sm font-semibold text-white whitespace-nowrap hover:bg-[#1b472c] cursor-pointer"
            >
              {lifecycleLoading ? 'Filtering...' : 'Filter History'}
            </button>
          </form>

          <div className="overflow-x-auto border-t border-[#edf1eb]">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-[#dfe5dc] bg-[#f3f6f1] text-[11px] font-semibold uppercase tracking-wide text-[#4f6055]">
                  <th className="px-3.5 py-2.5">Effective Date</th>
                  <th className="px-3.5 py-2.5">Agency / Organization</th>
                  <th className="px-3.5 py-2.5">Change Type</th>
                  <th className="px-3.5 py-2.5">Record Type</th>
                  <th className="px-3.5 py-2.5">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#edf1eb]">
                {lifecycleItems.length === 0 ? (
                  <tr>
                    <td
                      colSpan={5}
                      className="px-3.5 py-6 text-center text-[#6c7d72]"
                    >
                      {lifecycleLoading
                        ? 'Loading history...'
                        : 'No recorded transitions matched that filter.'}
                    </td>
                  </tr>
                ) : (
                  lifecycleItems.slice(0, 20).map((ev, idx) => (
                    <tr
                      key={`${ev.id}-${idx}`}
                      className="hover:bg-[#fcfcf7]"
                    >
                      <td className="px-3.5 py-2.5 font-mono text-[#1a211d] tabular-nums whitespace-nowrap">
                        {ev.date}
                      </td>
                      <td className="px-3.5 py-2.5 font-medium text-[#1a211d]">
                        <CivicLink
                          text={ev.entityName}
                          explicitArchetype={
                            ev.sourceCatalog === 'refspec'
                              ? 'federal-agency'
                              : 'corporate-family'
                          }
                          explicitKey={ev.entityId || ev.entityName}
                          className="font-medium"
                        />
                      </td>
                      <td className="px-3.5 py-2.5 font-medium text-[#245c3a]">
                        {formatLifecycleEventKind(ev.eventKind)}
                      </td>
                      <td className="px-3.5 py-2.5 text-[#6c7d72]">
                        {ev.sourceCatalog === 'refspec'
                          ? 'Federal Agencies'
                          : 'Public Filings'}
                      </td>
                      <td className="px-3.5 py-2.5 text-[#4f6055]">
                        {ev.relatedName ? (
                          <>
                            <CivicLink
                              text={ev.relatedName}
                              explicitArchetype={
                                ev.sourceCatalog === 'refspec'
                                  ? 'federal-agency'
                                  : 'corporate-family'
                              }
                              explicitKey={ev.relatedId || ev.relatedName}
                              className="font-medium"
                            />
                            {' → '}
                            {ev.evidence}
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
