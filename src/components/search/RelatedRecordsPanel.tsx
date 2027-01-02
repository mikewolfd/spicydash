import { useEffect, useId, useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { DDK_GRAPH_API_URL } from '../../config/catalogUrls';
import { cfrCitationOf, cfrKeyOf } from '../../data/cfrCitations';
import { usCodeCitationOf, usCodeKeyOf } from '../../data/usCodeCitations';
import type { LiveSearchMatch } from '../../types/entities';
import { buildAppRouteHash, buildDestinationHref } from '../../utils/destinationModel';
import type { queryDdkGraphNeighbors, queryDdkGraphTwoHopRecords } from '../../utils/entities/ddkGraphClient';
import { containsLead, creditsOf } from '../../utils/entities/publicRecords';
import { findRecordPage, type RecordPage } from '../../utils/officialRecordLinks';
import { cleanRelatedRecordLabel, humanizeSourceSlug } from '../../utils/searchDisplayHygiene';
import { TtlCache } from '../../utils/ttlCache';
import { ProvenanceBadge, RecordCredits } from '../ui/RecordEvidence';

type Neighbors = Awaited<ReturnType<typeof queryDdkGraphNeighbors>>['neighbors'];
type TwoHopRecords = Awaited<ReturnType<typeof queryDdkGraphTwoHopRecords>>;
const neighborsCache = new TtlCache<Neighbors>({ ttlMs: 60_000, maxEntries: 64 });
const datasetLabels: Record<string, string> = {
  dockets: 'Docket',
  'agency-registry-organizations': 'Federal agency',
  'lobbying-filings': 'Lobbying filing',
  'lobbying-activities': 'Lobbying activity',
  'oira-reviews': 'OIRA Review',
  'unified-agenda': 'Unified Agenda',
  'federal-register': 'Federal Register',
  'federal-register-documents': 'Federal Register',
};

function graphRecordPage(dataset: string, key: string): RecordPage | undefined {
  if (dataset === 'agency-registry-organizations') return { kind: 'archetype', archetype: 'federal-agency', key };
  if ((dataset === 'federal-register' || dataset === 'federal-register-documents') &&
      /^(?:[a-z]\d-)?\d{4}-\d{1,5}$/i.test(key)) return { kind: 'archetype', archetype: 'federal-rule', key };
  return findRecordPage(key, dataset);
}

function recordLink({ target, edgeId }: Neighbors[number]) {
  const dataset = target.dataset.toLowerCase().replaceAll('_', '-').replace(/^[a-z0-9-]+:/, '');
  const [primary, ...secondary] = target.key.map((part) => String(part).trim());
  const label = target.label?.trim();
  // The first two columns identify a CFR part or a U.S. Code section. Later columns describe the edition.
  const part = dataset === 'cfr-parts' && secondary.length ? cfrKeyOf(`${primary} CFR Part ${secondary[0]}`) : undefined;
  const section = (dataset === 'usc-section-names' || dataset === 'usc-oracle-sections') && secondary.length
    ? usCodeKeyOf(`${primary} U.S.C. ${secondary[0]}`) : undefined;
  const cfr = dataset === 'cfr-parts' ? part ?? cfrKeyOf(primary) ?? cfrKeyOf(label ?? '') : undefined;
  const key = cfr ?? section ?? primary;
  const page = graphRecordPage(dataset, key);
  const href = (page && buildDestinationHref(page)) ?? buildAppRouteHash({ kind: 'results', query: key });
  const name = Object.hasOwn(datasetLabels, dataset) ? datasetLabels[dataset]
    : humanizeSourceSlug(dataset || edgeId.split(':').at(-1) || 'record');
  const rawDetail = secondary
    .slice(part || section ? 1 : 0)
    .filter((piece) => Boolean(piece) && !(dataset.includes('cfr-reference') && /^\d+$/.test(piece)) && piece !== '0')
    .join(' · ');
  const detail = cleanRelatedRecordLabel(rawDetail);
  const rawLabel = label ? cleanRelatedRecordLabel(label) : '';
  const finalLabel = rawLabel || (cfr ? cfrCitationOf(cfr) : section ? usCodeCitationOf(section) : cleanRelatedRecordLabel(`${name} · ${key}`));
  return {
    href,
    label: finalLabel || name,
    detail: detail && dataset === 'unified-agenda' ? `Edition ${detail}` : detail,
  };
}

function GraphRecordLink({ hop, path }: { hop: Neighbors[number]; path?: TwoHopRecords[number] }) {
  const { href, label, detail } = recordLink(hop);
  const relationship = hop.edgeId.split(':').at(-1)?.replace(/[-_]+/g, ' ');
  return (
    <li>
      <a
        className="inline-flex min-h-11 flex-col items-start justify-center rounded-lg border border-line bg-card px-3 py-1 font-semibold text-link hover:underline"
        href={href}
        title={relationship}
      >
        <span>{label}</span>
        {detail && <span className="rounded-md bg-subtle px-1 font-normal text-ink-secondary">{detail}</span>}
      </a>
      {path && <span className="block">Via {recordLink(path.via).label}</span>}
      {(path?.lead ?? containsLead(hop)) && <ProvenanceBadge tier="HYPOTHESIS_SIGNAL" />}
      <RecordCredits credits={path?.credits ?? creditsOf(hop)} />
    </li>
  );
}

function linkKey({ edgeId, direction, target }: Neighbors[number]) {
  return JSON.stringify([edgeId, direction, target.externalCatalog, target.dataset, target.key]);
}

function RelatedRecordLinks({ neighbors, catalog, dataset, graphKey }: {
  neighbors: Neighbors; catalog: string; dataset: string; graphKey: string;
}) {
  const [paths, setPaths] = useState<TwoHopRecords | 'loading' | 'unavailable'>();
  if (!neighbors.length) return <p role="status">No related records available.</p>;
  async function showTwoSteps() {
    setPaths('loading');
    try {
      const { queryDdkGraphTwoHopRecords } = await import('../../utils/entities/ddkGraphClient');
      setPaths(await queryDdkGraphTwoHopRecords(DDK_GRAPH_API_URL, { dataset, key: JSON.parse(graphKey) }, { catalogId: catalog }));
    } catch {
      // Expected: a catalog may support direct links without verified paths.
      setPaths('unavailable');
    }
  }
  return (
    <>
      <ul className="flex flex-wrap gap-2">
        {neighbors.map((hop) => <GraphRecordLink key={linkKey(hop)} hop={hop} />)}
      </ul>
      {!paths && (
        <button type="button" className="min-h-11 cursor-pointer font-semibold text-link hover:underline" onClick={showTwoSteps}>
          Show records two steps away
        </button>
      )}
      {paths === 'loading' && <p role="status">Loading connections…</p>}
      {paths === 'unavailable' && <p role="status">Couldn’t verify two-step connections.</p>}
      {Array.isArray(paths) && (paths.length ? (
        <ul aria-label="Records two steps away" className="mt-2 flex flex-wrap gap-2">
          {paths.map((path) => <GraphRecordLink key={linkKey(path.hop)} hop={path.hop} path={path} />)}
        </ul>
      ) : <p role="status">No records found two steps away.</p>)}
    </>
  );
}

export function RelatedRecordsPanel({ match, autoExpand }: { match: LiveSearchMatch; autoExpand: boolean }) {
  const [open, setOpen] = useState(autoExpand);
  const [neighbors, setNeighbors] = useState<Neighbors>();
  const region = useId();
  const { catalog, dataset } = match;
  const key = JSON.stringify(match.graphKey ?? match.key.split('::'));
  useEffect(() => {
    if (!open || !dataset) return;
    let current = true;
    const cacheKey = JSON.stringify([catalog, dataset, key]);
    // The cache coalesces repeated opens and React remounts. Its own request has a bounded deadline.
    neighborsCache.getOrLoad(cacheKey, async () => {
      const { queryDdkGraphNeighbors } = await import('../../utils/entities/ddkGraphClient');
      const result = await queryDdkGraphNeighbors(DDK_GRAPH_API_URL, { dataset, key: JSON.parse(key) }, {
        catalogId: catalog, maxPerEdgeType: 4, limit: 16, omitFsgxPolicy: true,
      });
      return result.neighbors;
    }).then((rows) => {
      if (current) setNeighbors(rows);
    }).catch(() => {
      // Expected: some sources publish searchable records without a graph index.
      if (current) setNeighbors([]);
    });
    return () => { current = false; };
  }, [catalog, dataset, key, open]);

  return (
    <div className="text-xs text-ink-secondary">
      <button
        type="button"
        aria-expanded={open}
        aria-controls={region}
        className="inline-flex min-h-11 cursor-pointer items-center gap-1 font-semibold text-link hover:underline"
        onClick={() => setOpen(!open)}
      >
        Related records
        <ChevronDown aria-hidden="true" className={`h-4 w-4 ${open ? 'rotate-180' : ''}`} />
      </button>
      <div id={region} hidden={!open} className="pb-2">
        {open && dataset && (neighbors
          ? <RelatedRecordLinks neighbors={neighbors} catalog={catalog} dataset={dataset} graphKey={key} />
          : <p role="status">Loading related records…</p>)}
      </div>
    </div>
  );
}
