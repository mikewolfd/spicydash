import { useEffect, useState } from 'react';
import type { Provenance } from '../types/recordEvidence';
import { buildCitation, type CitationInput } from '../utils/citation';
import { loadWitnessPack, type WitnessPack } from '../utils/entities/witnessPack';
import { trackAction } from '../utils/telemetry';
import { Button } from './ui/Button';
import { CopyButton } from './ui/CopyButton';
import { EvidenceDrawer } from './ui/EvidenceDrawer';
import { Notice } from './ui/Notice';
import { ProvenanceBadge, RecordCredits } from './ui/RecordEvidence';

export type StaticCitationMeta = Partial<
  Pick<CitationInput, 'source' | 'coverage' | 'title' | 'sha256'>
>;

interface Props {
  recordId: string;
  tier?: Provenance;
  staticCitation?: StaticCitationMeta;
}

function buildFallbackCitation(recordId: string, meta?: StaticCitationMeta): string {
  const url = typeof window !== 'undefined' ? window.location.href : '';
  const title =
    meta?.title?.trim() ||
    (typeof document !== 'undefined' && document.title.trim()) ||
    recordId;
  return buildCitation({
    source: meta?.source ?? null,
    coverage: meta?.coverage,
    title,
    url,
    viewedOn: new Date(),
    sha256: meta?.sha256,
  });
}

export function VerifyAndCiteDrawer({ recordId, tier, staticCitation }: Props) {
  if (!recordId.trim()) return null;
  return (
    <EvidenceDrawer
      title="Verify & Cite"
      label={tier === 'HYPOTHESIS_SIGNAL' ? 'Verify Primary Records' : undefined}
      onOpen={() => trackAction({ surface: 'proof', action_name: 'open_proof', item_id: recordId })}
    >
      <Witnesses
        key={JSON.stringify([recordId, tier])}
        recordId={recordId}
        tier={tier}
        staticCitation={staticCitation}
      />
    </EvidenceDrawer>
  );
}

function Witnesses({ recordId, tier, staticCitation }: Props) {
  const [pack, setPack] = useState<WitnessPack | null>();
  const [copyFailed, setCopyFailed] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    loadWitnessPack(recordId, tier, { signal: controller.signal }).then(
      (result) => {
        if (!controller.signal.aborted) setPack(result);
      },
      (error: unknown) => {
        if (controller.signal.aborted) return;
        console.warn('[graph] Could not reach live verification service', {
          operation: 'VerifyAndCiteDrawer',
          errorClass: error instanceof Error ? error.name : 'unavailable',
        });
        setPack(null);
      }
    );
    return () => controller.abort();
  }, [recordId, tier]);

  if (pack === undefined) return <p role="status">Checking original filings…</p>;
  if (!pack) {
    const citationText = buildFallbackCitation(recordId, staticCitation);
    const metaRows: Array<{ label: string; value: string; mono?: boolean }> = [
      ...(staticCitation?.title ? [{ label: 'Record', value: staticCitation.title }] : []),
      { label: 'Record ID', value: recordId, mono: true },
      ...(staticCitation?.source
        ? [{ label: 'Sources', value: staticCitation.source.publisher }]
        : []),
      ...(staticCitation?.coverage ? [{ label: 'Coverage', value: staticCitation.coverage }] : []),
      ...(staticCitation?.sha256
        ? [{ label: 'Release SHA-256', value: staticCitation.sha256, mono: true }]
        : []),
    ];
    return (
      <div className="space-y-4">
        <Notice tone="warn" title="Live verification service temporarily unreachable.">
          Primary filings are still linked on this page; copy a static citation below while the
          verification server recovers.
        </Notice>
        <dl className="space-y-1.5 rounded-md border border-line bg-card px-3 py-2.5 text-xs">
          {metaRows.map((row) => (
            <div key={row.label} className="flex flex-wrap items-baseline justify-between gap-2">
              <dt className="font-semibold text-ink-secondary">{row.label}</dt>
              <dd className={`text-ink break-all ${row.mono ? 'font-mono' : ''}`}>{row.value}</dd>
            </div>
          ))}
        </dl>
        <div className="space-y-2">
          <div className="text-xs font-semibold text-ink-secondary">Static citation preview</div>
          <pre
            data-testid="static-citation-preview"
            className="whitespace-pre-wrap break-words rounded-md border border-line bg-subtle p-3 font-mono text-xs leading-relaxed text-ink select-all"
          >
            {citationText}
          </pre>
          <CopyButton
            text={() => buildFallbackCitation(recordId, staticCitation)}
            label="Copy static citation"
            copiedLabel="Static citation copied"
            errorLabel="Couldn’t copy"
            onCopyResult={(ok) => {
              setCopyFailed(!ok);
              trackAction({
                surface: 'proof',
                action_name: 'copy_static_citation',
                item_id: recordId,
                status: ok ? 'ok' : 'error',
              });
            }}
          />
          {copyFailed && (
            <p role="alert" className="text-xs text-err-ink">
              Clipboard access is blocked. Select the citation preview above to copy it manually.
            </p>
          )}
        </div>
      </div>
    );
  }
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
