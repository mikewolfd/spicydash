import { useState } from 'react';
import type { LiveActivityFeedPayload } from '../../types/entities';
import type { Finding } from '../../types/recordEvidence';
import { entitiesRouteHref } from '../../utils/entities/format';
import { containsLead, safeRecordTree } from '../../utils/entities/publicRecords';
import { VerifyAndCiteDrawer } from '../VerifyAndCiteDrawer';
import { ProvenanceBadge, RecordCredits } from '../ui/RecordEvidence';
import { StressTestDrawer } from './StressTestDrawer';

/**
 * Unusual connections that the build found. The service that finds them is not always there, so without
 * its answer the page points to the full list of changes and does not report the outage to the reader.
 */
export function ActivityRadar({ snapshot }: { snapshot?: LiveActivityFeedPayload['spikes'] }) {
  if (!Array.isArray(snapshot) || !snapshot.some(safeRecordTree)) {
    return (
      <p className="text-sm text-ink-secondary">
        Looking for new owners, board members or lobbyists?{' '}
        <a href={entitiesRouteHref({ tab: 'power-diff' })} className="inline-flex min-h-11 items-center font-semibold text-link underline underline-offset-2 sm:min-h-6">
          See what changed in the connections
        </a>
      </p>
    );
  }
  return (
    <section aria-labelledby="unusual-connections" className="space-y-3">
      <h2 id="unusual-connections" className="font-editorial text-xl text-ink">Unusual new connections</h2>
      <Spikes findings={snapshot} />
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
      {records.length ? <Findings rows={records} mixed={mixed} /> : <p>None found in confirmed records.</p>}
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
