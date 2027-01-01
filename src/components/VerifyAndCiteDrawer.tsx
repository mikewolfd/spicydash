import { useEffect, useState } from 'react';
import type { Provenance } from '../types/recordEvidence';
import { loadWitnessPack, type WitnessPack } from '../utils/entities/witnessPack';
import { trackAction } from '../utils/telemetry';
import { Button } from './ui/Button';
import { CopyButton } from './ui/CopyButton';
import { EvidenceDrawer } from './ui/EvidenceDrawer';
import { Notice } from './ui/Notice';
import { ProvenanceBadge, RecordCredits } from './ui/RecordEvidence';

interface Props { recordId: string; tier?: Provenance }

export function VerifyAndCiteDrawer({ recordId, tier }: Props) {
  if (!recordId.trim()) return null;
  return (
    <EvidenceDrawer
      title="Verify & Cite"
      label={tier === 'HYPOTHESIS_SIGNAL' ? 'Verify Primary Records' : undefined}
      onOpen={() => trackAction({ surface: 'proof', action_name: 'open_proof', item_id: recordId })}
    >
      <Witnesses key={JSON.stringify([recordId, tier])} recordId={recordId} tier={tier} />
    </EvidenceDrawer>
  );
}

function Witnesses({ recordId, tier }: Props) {
  const [pack, setPack] = useState<WitnessPack | null>();
  useEffect(() => {
    const controller = new AbortController();
    loadWitnessPack(recordId, tier, { signal: controller.signal }).then(
      (result) => { if (!controller.signal.aborted) setPack(result); },
      (error: unknown) => {
        if (controller.signal.aborted) return;
        console.warn('[graph] Could not verify records', { operation: 'VerifyAndCiteDrawer', errorClass: error instanceof Error ? error.name : 'unavailable' });
        setPack(null);
      }
    );
    return () => controller.abort();
  }, [recordId, tier]);
  if (pack === undefined) return <p role="status">Checking original filings…</p>;
  if (!pack) return <Notice tone="warn">We could not verify these filings. No verified citation is available.</Notice>;
  return <WitnessList pack={pack} recordId={recordId} />;
}

export function WitnessList({ pack, recordId }: { pack: WitnessPack; recordId?: string }) {
  const [copyFailed, setCopyFailed] = useState(false);
  const mixed = new Set(pack.items.map((item) => item.tier)).size > 1;
  return (
    <>
      <p>{pack.anchored} of {pack.items.length} excerpts include page numbers.</p>
      {pack.lead && <Notice tone="warn">This is an unverified lead. Check each primary record before citing it.</Notice>}
      <ol className="space-y-4">
        {pack.items.map(({ quote, pages, url, tier }, i) => (
          <li key={i} className="border-t border-line pt-3">
            {(mixed || tier === 'HYPOTHESIS_SIGNAL') && <ProvenanceBadge tier={tier} />}
            <blockquote className="mt-3 whitespace-pre-wrap font-editorial text-base">{quote}</blockquote>
            <a className="inline-flex min-h-11 items-center font-semibold text-link underline" href={url}>
              {pack.lead ? 'Verify Primary Records' : 'Open primary record'}{pages && ' · ' + pages}
            </a>
          </li>
        ))}
      </ol>
      <p className="text-xs text-ink-secondary">Release SHA-256 <code>{pack.sha256}</code></p>
      <RecordCredits credits={pack.credits} />
      {pack.citation ? (
        <CopyButton
          text={pack.citation}
          label="Copy Verified Citation"
          onCopyResult={(ok) => {
            setCopyFailed(!ok);
            trackAction({
              surface: 'proof',
              action_name: 'copy_citation',
              item_id: recordId,
              status: ok ? 'ok' : 'error',
            });
          }}
        />
      ) : (
        <Button disabled>Copy Verified Citation</Button>
      )}
      {copyFailed && <p className="whitespace-pre-wrap select-all">{pack.citation}</p>}
    </>
  );
}
