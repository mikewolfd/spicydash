import { useEffect, useId, useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { DDK_GRAPH_API_URL } from '../../config/catalogUrls';
import type { LiveSearchMatch } from '../../types/entities';
import { buildAppRouteHash, buildDestinationHref } from '../../utils/destinationModel';
import type { queryDdkGraphNeighbors } from '../../utils/entities/ddkGraphClient';
import { containsLead, creditsOf } from '../../utils/entities/publicRecords';
import { findRecordPage } from '../../utils/officialRecordLinks';
import { TtlCache } from '../../utils/ttlCache';
import { ProvenanceBadge, RecordCredits } from '../ui/RecordEvidence';

type Neighbors = Awaited<ReturnType<typeof queryDdkGraphNeighbors>>['neighbors'];
const neighborsCache = new TtlCache<Neighbors>({ ttlMs: 60_000, maxEntries: 64 });
const datasetLabels: Record<string, string> = {
  dockets: 'Docket',
  'oira-reviews': 'OIRA Review',
  'unified-agenda': 'Unified Agenda',
  'federal-register': 'Federal Register',
  'federal-register-documents': 'Federal Register',
};

function neighborDescription({ target, edgeId }: Neighbors[number]): string {
  if (target.label?.trim()) return target.label.trim();
  const dataset = target.dataset.toLowerCase().replaceAll('_', '-');
  const name = Object.hasOwn(datasetLabels, dataset) ? datasetLabels[dataset]
    : (dataset || edgeId.split(':').at(-1) || 'record').replace(/[-_]+/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
  return `${name} · ${target.key.join(' · ')}`;
}

function RelatedRecordLinks({ neighbors }: { neighbors: Neighbors }) {
  if (!neighbors.length) return <p role="status">No related records available.</p>;
  return (
    <ul className="flex flex-wrap gap-2">
      {neighbors.map((hop) => {
        const { target, edgeId, direction } = hop;
        const key = target.key.join('::');
        const page = findRecordPage(key, target.dataset);
        const href = (page && buildDestinationHref(page)) ?? buildAppRouteHash({ kind: 'results', query: key });
        const relationship = edgeId.split(':').at(-1)?.replace(/[-_]+/g, ' ');
        return (
          <li key={JSON.stringify([edgeId, direction, target.dataset, target.key])}>
            <a
              className="inline-flex min-h-11 items-center rounded-lg border border-line bg-card px-3 py-1 font-semibold text-link hover:underline"
              href={href}
              title={relationship}
            >
              {neighborDescription(hop)}
            </a>
            {containsLead(hop) && <ProvenanceBadge tier="HYPOTHESIS_SIGNAL" />}
            <RecordCredits credits={creditsOf(hop)} />
          </li>
        );
      })}
    </ul>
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
        {open && (neighbors ? <RelatedRecordLinks neighbors={neighbors} /> : <p role="status">Loading related records…</p>)}
      </div>
    </div>
  );
}
