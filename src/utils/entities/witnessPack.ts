import { CONDUIT_HUB_CLASS_LABELS, FLAG_IS_CURRENT } from '../../data/spicyEntitiesMeta.ts';
import type { PathHop, PublicationV2Manifest, SixDegreesSearchResult } from '../../types/spicyEntities.ts';
import { countOf } from '../joinNames.ts';
import { loadFiledName } from './connectionFiles.ts';
import { AI_CONNECTION_URL } from '../../config/catalogUrls.ts';
import type { Provenance } from '../../types/recordEvidence.ts';
import { isSafeHttpsHref } from './format.ts';
import { postGraph, type GraphRequestOptions } from './graphRequest.ts';
import { containsLead, creditLine, creditsOf, provenanceOf, PROVENANCE_LABEL, safeRecordTree } from './publicRecords.ts';
import { HEX64_RE, isFailClosedClientError, isNonNegSafeInt, isPlainRecord, sha256Hex, SpicyEntitiesClientError } from './transport.ts';

function refuse(): never {
  throw new SpicyEntitiesClientError('The source packet could not be verified.', 'integrity');
}

function unpackToolResult(payload: unknown): unknown {
  if (!isPlainRecord(payload) || payload.error || !isPlainRecord(payload.result) ||
      payload.result.isError || !safeRecordTree(payload)) refuse();
  const { structuredContent, content } = payload.result;
  if (structuredContent) return structuredContent;
  if (!Array.isArray(content) || content.length !== 1 || typeof content[0]?.text !== 'string') refuse();
  return JSON.parse(content[0].text);
}

function pageLabel(item: Record<string, unknown>): string | undefined {
  const first = item.page_start;
  const last = item.page_end ?? first;
  if (first == null && last == null && item.page_anchor == null) return undefined;
  if (typeof item.page_anchor === 'string') {
    const parts = /^p\.([1-9]\d*)(?:-([1-9]\d*))?$/.exec(item.page_anchor);
    if (!parts || Number(parts[2] ?? parts[1]) < Number(parts[1])) refuse();
    return item.page_anchor;
  }
  if (!isNonNegSafeInt(first) || first === 0 || !isNonNegSafeInt(last) || last < first) refuse();
  return first === last ? 'p.' + first : 'p.' + first + '-' + last;
}

export function parseWitnessPack(raw: unknown, recordId: string, parentTier?: Provenance) {
  if (!isPlainRecord(raw) || raw.magic !== 'FSPG0001' || raw.hypothesis_bleed_count !== 0 ||
      !isNonNegSafeInt(raw.page_anchored_count) || !safeRecordTree(raw) ||
      (raw.record_id !== undefined && raw.record_id !== recordId) ||
      typeof raw.release_sha256 !== 'string' || !/^[a-f0-9]{64}$/i.test(raw.release_sha256) ||
      !Array.isArray(raw.items) || !raw.items.length) refuse();
  const items = raw.items.map((item: unknown) => {
    const tier = provenanceOf(item);
    if (!isPlainRecord(item) || !tier || typeof item.quote !== 'string' || !item.quote.trim() ||
        typeof item.source_url !== 'string' || !isSafeHttpsHref(item.source_url)) refuse();
    return { tier, quote: item.quote, url: item.source_url, pages: pageLabel(item) };
  });
  const anchored = items.filter((item) => item.pages).length;
  if (anchored !== raw.page_anchored_count) refuse();
  const credits = creditsOf(raw, raw.attr_groups);
  const lead = parentTier === 'HYPOTHESIS_SIGNAL' || containsLead(raw);
  const citation = lead || anchored !== items.length ? undefined : [
    recordId, ...items.map(({ tier, quote, pages, url }) => [PROVENANCE_LABEL[tier], '“' + quote + '”', pages, url].join(' · ')),
    'Release SHA-256 ' + raw.release_sha256, ...credits.map(creditLine),
  ].join('\n');
  return { items, anchored, sha256: raw.release_sha256, credits, citation, lead };
}

export async function loadWitnessPack(recordId: string, tier?: Provenance, options?: GraphRequestOptions) {
  const payload = await postGraph(AI_CONNECTION_URL, {
    jsonrpc: '2.0', id: 1, method: 'tools/call',
    params: { name: 'graph_witness_pack', arguments: { collection: 'spicyentities', record_id: recordId } },
  }, options);
  return parseWitnessPack(unpackToolResult(payload), recordId, tier);
}

export type WitnessPack = ReturnType<typeof parseWitnessPack>;

// Keep data in one Markdown code span and one spreadsheet cell. A field cannot
// start a formula, close the span with backticks, or insert a new line or tab.
function field(value: string): string {
  const text = value.replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]+/gu, ' ').trim().replace(/^[=+@-]/, "'$&");
  let width = 1;
  for (const [run] of text.matchAll(/`+/g)) width = Math.max(width, run.length + 1);
  const fence = '`'.repeat(width);
  return text.startsWith('`') || text.endsWith('`') ? `${fence} ${text} ${fence}` : fence + text + fence;
}

function describeHop(hop: PathHop, index: number, names: ReadonlyMap<string, string>): string {
  const entity = (name: string, id: string, hub: PathHop['toHubClass']) => {
    const label = names.get(id) ?? name;
    return (label === id ? field(id) : `${field(label)} (${field(id)})`) +
      (hub ? ` · ${CONDUIT_HUB_CLASS_LABELS[hub]}` : '');
  };
  const from = entity(hop.fromName, hop.fromEntityId, hop.fromHubClass);
  const to = entity(hop.toName, hop.toEntityId, hop.toHubClass);
  const arrow = hop.direction === 1 ? '→' : '←';
  const lines = [`${index + 1}. ${from} ${arrow} ${field(hop.relationshipType)} ${arrow} ${to}`];
  if (hop.assumedOpen) lines.push('**May have ended** (assumedOpen). The filing gives no end date.');
  else if (!(hop.flags & FLAG_IS_CURRENT)) lines.push('The record marks this as a past connection.');
  if (hop.provenance) lines.push(PROVENANCE_LABEL[hop.provenance]);
  if (hop.recordId) lines.push('Edge ID ' + field(hop.recordId));
  for (const credit of hop.credits ?? []) lines.push(field(creditLine(credit)));
  return lines.join('  \n   ');
}

/** NewsroomVerificationPacketV1. Hash the exact UTF-8 text before the footer, including its final newline. */
export async function verificationPacket(
  result: SixDegreesSearchResult,
  manifest: PublicationV2Manifest,
  asOfYear?: number,
  signal?: AbortSignal
): Promise<string | null> {
  if (!result.found || !result.paths.length || !safeRecordTree(result) ||
      !manifest.privacyAudit.passed || !manifest.releaseId || !HEX64_RE.test(manifest.lockSha256)) return null;

  // ReceiptChain checks disclosure before displaying an ID-only endpoint.
  // The export must wait for the same decision, even for intermediate names.
  const unresolved = new Set<string>();
  for (const { hopsDetail } of result.paths) {
    if (!hopsDetail.length) return null;
    for (const hop of hopsDetail) {
      if (hop.fromName === hop.fromEntityId) unresolved.add(hop.fromEntityId);
      if (hop.toName === hop.toEntityId) unresolved.add(hop.toEntityId);
    }
  }
  const names = new Map<string, string>();
  await Promise.all(Array.from(unresolved, async (id) => {
    const name = await loadFiledName(id, signal, { manifest }).catch((error: unknown) =>
      isFailClosedClientError(error, signal) ? undefined : id);
    if (name) names.set(id, name);
  }));
  if (names.size !== unresolved.size) return null;

  const live = result.liveGraph;
  const lines = [
    '# Verification packet',
    '',
    `${live ? 'Reference publication' : 'Publication'} ${field(manifest.releaseId)}  `,
    `Publication lock SHA-256 ${field(manifest.lockSha256)}  `,
  ];
  if (live) {
    if (live.releaseId) lines.push(`Live graph release ${field(live.releaseId)}  `);
    lines.push(live.releaseSha256
      ? `Live release SHA-256 ${field(live.releaseSha256)}  `
      : 'The live service did not supply a release digest. Its match to the publication is unverified.  ');
  }
  if (asOfYear !== undefined) lines.push(`As of ${asOfYear}  `);
  lines.push(
    'Conduit policy — block pass-through intermediaries, allow them as endpoints.' +
      (live && !live.policyEnforced ? ' The service did not confirm enforcement.' : ''),
    '',
    `Conduits skipped — ${result.conduitNodesSkipped ?? 'unreported'}. Hubs skipped — ${result.hubNodesSkipped ?? 'unreported'}.`,
  );
  if (result.truncated) lines.push('', '**Partial results.** The service stopped before checking every route.');
  result.paths.forEach(({ hopsDetail }, i) => {
    lines.push('', `## Route ${i + 1} · ${countOf(hopsDetail.length, 'hop')}`, '');
    hopsDetail.forEach((hop, index) => lines.push(describeHop(hop, index, names)));
  });
  const body = lines.join('\n') + '\n\n';
  const digest = await sha256Hex(new TextEncoder().encode(body));
  return body + `Snapshot SHA-256 ${field(digest)} (UTF-8 text above, including the blank line)\n`;
}
