import { GRAPH_EXPLORE_URL, GRAPH_MACRO_URL } from '../../config/catalogUrls.ts';
import type { Finding } from '../../types/recordEvidence.ts';
import { postGraph, type GraphRequestOptions } from './graphRequest.ts';
import { containsLead, creditsOf, provenanceOf, safeRecordTree } from './publicRecords.ts';
import { isPlainRecord, SpicyEntitiesClientError } from './transport.ts';

function invalid(): never {
  throw new SpicyEntitiesClientError('Could not verify this finding.', 'integrity');
}

export async function fetchMacro(options: GraphRequestOptions = {}): Promise<Finding[]> {
  const raw = await postGraph(GRAPH_MACRO_URL, {
    collection: 'spicyentities', top_k: 20, sort_by: 'surprise', include_global_pills: false, resolve_ids: true,
  }, options);
  if (!isPlainRecord(raw)) invalid();
  const { spikes, items, ...meta } = raw;
  const rows = spikes ?? items;
  if (!safeRecordTree(meta) || !Array.isArray(rows) || rows.length > 20 ||
      (meta.magic !== undefined && meta.magic !== 'FSMA0001' && meta.magic !== 'FSGA0001')) invalid();
  const findings: Finding[] = [];
  for (const row of rows) {
    if (!isPlainRecord(row) || !safeRecordTree(row)) continue;
    const provenance = containsLead(meta) || containsLead(row) ? 'HYPOTHESIS_SIGNAL' : provenanceOf(row);
    const id = row.record_id ?? row.id;
    const title = row.title ?? row.label;
    if (!provenance || typeof id !== 'string' || !id.trim() || typeof title !== 'string' || !title.trim()) continue;
    const cluster = row.cluster === 'cycle' || row.cluster === 'hub' ? row.cluster : undefined;
    findings.push({ id, title, provenance, cluster, credits: creditsOf([meta, row], raw.attr_groups),
      oneMode: row.projection === 'one_mode' && row.bipartite !== true });
  }
  return findings;
}

export const QUESTIONS = {
  pinpoint_knot_cut: 'Which filing breaks this loop?',
  what_if_remove: 'Does it survive removing one hub or source?',
  expand_bridge: 'True bridge or noisy hub?',
};

export type Check = keyof typeof QUESTIONS;

const VERDICTS = {
  resilient_core: ['Holds Up', 'Multi-Record Pattern'],
  relation_driven: ['Fragile — 1 Filing', 'Source-Field Quirk'],
  load_bearing_hub: ['Hub Illusion', 'Single-Hub Artifact'],
} as const;

function verdict(check: Check, result: Record<string, unknown>): readonly [string, string] {
  if (check === 'what_if_remove') {
    const key = result.verdict;
    if (typeof key !== 'string' || !Object.hasOwn(VERDICTS, key)) invalid();
    return VERDICTS[key as keyof typeof VERDICTS];
  }
  if (check === 'pinpoint_knot_cut') {
    const { cyclic_fraction: fraction, filing_id: filing } = result;
    if (typeof fraction !== 'number' || !Number.isFinite(fraction) || fraction < 0 || fraction > 1) invalid();
    if (fraction === 0) return ['No loop detected', 'No filing needs to be removed.'];
    if (typeof filing !== 'string' || !filing.trim()) invalid();
    return ['Filing to inspect', filing];
  }
  if (result.bipartite === true || (result.projection !== undefined && result.projection !== 'one_mode')) invalid();
  if (result.verdict === 'true_bridge') return ['True bridge', 'This connection joins otherwise separate groups.'];
  if (result.verdict === 'noisy_hub') return ['Noisy hub', 'Many links pass through the same name.'];
  return invalid();
}

export async function stressTest(id: string, check: Check, oneMode: boolean, options?: GraphRequestOptions) {
  if (check === 'expand_bridge' && oneMode !== true) throw new Error('A one-mode projection is required.');
  const raw = await postGraph(GRAPH_EXPLORE_URL, {
    collection: 'spicyentities', action: check, record_id: id,
    ...(check === 'pinpoint_knot_cut' && { flow_mode: 'f_conflict' }),
    ...(check === 'expand_bridge' && { projection: 'one_mode', include_semantic: false }),
  }, options);
  if (!isPlainRecord(raw) || !safeRecordTree(raw) || containsLead(raw) || raw.error ||
      (raw.record_id !== undefined && raw.record_id !== id)) invalid();
  if (check === 'expand_bridge' && (raw.bipartite === true || (raw.projection !== undefined && raw.projection !== 'one_mode'))) invalid();
  const result = isPlainRecord(raw.result) ? raw.result : raw;
  const [label, detail] = verdict(check, result);
  return { label, detail, credits: creditsOf(raw, raw.attr_groups) };
}
