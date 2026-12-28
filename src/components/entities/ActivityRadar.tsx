import { lazy, Suspense, useEffect, useState } from 'react';
import type { LiveActivityFeedPayload } from '../../types/entities';
import type { Finding } from '../../types/recordEvidence';
import type { PublicationV2Manifest } from '../../types/spicyEntities';
import { fetchMacro } from '../../utils/entities/graphFindings';
import { containsLead, safeRecordTree } from '../../utils/entities/publicRecords';
import { serviceUnavailable } from '../../utils/entities/graphRequest';
import { fetchPublicationV2 } from '../../utils/entities/manifest';
import { VerifyAndCiteDrawer } from '../VerifyAndCiteDrawer';
import { Button } from '../ui/Button';
import { ProvenanceBadge, RecordCredits } from '../ui/RecordEvidence';
import { StressTestDrawer } from './StressTestDrawer';

const PowerDiffView = lazy(() => import('./PowerDiffView').then((module) => ({ default: module.PowerDiffView })));

async function readActivity(signal: AbortSignal, snapshot: LiveActivityFeedPayload['spikes']) {
  if (Array.isArray(snapshot)) return snapshot;
  if (snapshot === 'refused') return null;
  try {
    if (snapshot === undefined) return await fetchMacro({ signal });
  } catch (err) {
    if (signal.aborted || !serviceUnavailable(err)) throw err;
  }
  const manifest = await fetchPublicationV2(undefined, { signal });
  return manifest.powerDiff?.latestUrl && manifest.powerDiff.latestSha256 ? manifest : null;
}

export function ActivityRadar({ snapshot }: { snapshot?: LiveActivityFeedPayload['spikes'] }) {
  const [retry, setRetry] = useState(0);
  const [expanded, setExpanded] = useState(false);
  const [data, setData] = useState<Finding[] | PublicationV2Manifest | null>();
  useEffect(() => {
    const controller = new AbortController();
    readActivity(controller.signal, retry ? undefined : snapshot).then(
      (result) => { if (!controller.signal.aborted) setData(result); },
      (error: unknown) => {
        if (controller.signal.aborted) return;
        console.warn('[graph] Could not verify records', { operation: 'ActivityRadar', errorClass: error instanceof Error ? error.name : 'unavailable' });
        setData(null);
      }
    );
    return () => controller.abort();
  }, [retry, snapshot]);
  return (
    <section aria-label="What Just Spiked" className="space-y-3">
      <h2 className="font-editorial text-xl text-ink">What Just Spiked</h2>
      {data === undefined ? <p role="status">Checking for changes…</p> : !data ? (
        <p role="status">We could not verify changes between releases.</p>
      ) : Array.isArray(data) ? <Spikes findings={data} /> : (
        <details onToggle={(event) => setExpanded(event.currentTarget.open)}>
          <summary className="min-h-11 cursor-pointer text-link">Live spikes unavailable. Compare the latest releases</summary>
          {expanded && <Suspense fallback={<p>Loading changes…</p>}><PowerDiffView manifest={data} latestOnly /></Suspense>}
        </details>
      )}
      {data !== undefined && !Array.isArray(data) && snapshot !== 'refused' && (
        <Button onClick={() => { setData(undefined); setExpanded(false); setRetry((n) => n + 1); }}>Check for live spikes</Button>
      )}
    </section>
  );
}

export function Spikes({ findings }: { findings: Finding[] }) {
  const [showLeads, setShowLeads] = useState(false);
  const visible = findings.filter(safeRecordTree);
  const records = visible.filter((row) => !containsLead(row) && (row.provenance === 'ASSERTED' || row.provenance === 'DERIVED'));
  const leads = visible.filter(({ provenance }) => provenance === 'HYPOTHESIS_SIGNAL');
  const mixed = new Set(records.map((r) => r.provenance)).size > 1 || showLeads;
  return (
    <>
      {records.length ? <Findings rows={records} mixed={mixed} /> : <p>No spikes in confirmed records.</p>}
      {leads.length > 0 && (
        <label className="flex min-h-11 items-center gap-2 text-sm">
          <input type="checkbox" checked={showLeads} onChange={(event) => setShowLeads(event.target.checked)} />
          Show unverified leads for research
        </label>
      )}
      {showLeads && <Findings rows={leads} mixed />}
    </>
  );
}

function Findings({ rows, mixed }: { rows: Finding[]; mixed: boolean }) {
  return (
    <ul className="divide-y divide-line rounded-lg border border-line bg-card">
      {rows.map(({ id, title, provenance, credits, cluster, oneMode }) => (
        <li key={id} className="space-y-2 p-4 wrap-anywhere">
          {mixed && <ProvenanceBadge tier={provenance} />}
          <h3 className="font-semibold text-ink">{title}</h3>
          <RecordCredits credits={credits} />
          <div className="flex flex-wrap gap-2">
            <VerifyAndCiteDrawer recordId={id} tier={provenance} />
            {cluster && <StressTestDrawer recordId={id} oneMode={oneMode} />}
          </div>
        </li>
      ))}
    </ul>
  );
}
