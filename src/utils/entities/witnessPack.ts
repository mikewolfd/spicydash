import { AI_CONNECTION_URL } from '../../config/catalogUrls.ts';
import type { Provenance } from '../../types/recordEvidence.ts';
import { isSafeHttpsHref } from './format.ts';
import { postGraph, type GraphRequestOptions } from './graphRequest.ts';
import { containsLead, creditLine, creditsOf, provenanceOf, PROVENANCE_LABEL, safeRecordTree } from './publicRecords.ts';
import { isNonNegSafeInt, isPlainRecord, SpicyEntitiesClientError } from './transport.ts';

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
