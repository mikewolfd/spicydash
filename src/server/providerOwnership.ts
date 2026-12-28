import type { ProviderLink } from '../types/providerOwnership.ts';
import { asString } from '../utils/civicPrimitives.ts';
import { fetchPublicationV2 } from '../utils/entities/manifest.ts';
import { containsLead, creditLine, creditsOf, isPublicRecord, PROVENANCE_LABEL, safeRecordTree } from '../utils/entities/publicRecords.ts';
import { fetchStrictJson, isNonNegSafeInt, isPlainRecord, readVerifiedParquet } from '../utils/entities/transport.ts';
import { entitiesRouteHref } from '../utils/entities/format.ts';
import { isHeuristic, providerLane, providerLink, PROVIDER_ROLES } from '../utils/providerOwnership.ts';
import { TtlCache } from '../utils/ttlCache.ts';
import { measuredCounts } from './dashboardSources.ts';
import type { ExplorerDatasetLoader, ExplorerRow } from './explorers/explorerCore.ts';
import type { ExtendedInsightBuilder } from './insights/extended/extendedHelpers.ts';
import { readEntityBlocks } from './core/entityBlocks.ts';

const SOURCE = 'spicyentities.projected_relationships';
const lanes = [
  ['strict', 'Confirmed IDs only'], ['filings', 'Original CMS filings'],
  ['open', 'Confirmed IDs that may have ended'], ['leads', 'Show possible matches (E4–E5)'],
  ['leads-open', 'Possible matches that may have ended'], ['filings-open', 'Filings that may have ended'],
];

async function readProviderRelease() {
  const manifest = await fetchPublicationV2();
  const { coverageLedger, graphArtifacts, origin, tables, attrGroups } = manifest;
  if (!coverageLedger || !graphArtifacts || !tables.projected_relationships) throw new Error('Missing provider release files');
  const ledger = await fetchStrictJson(coverageLedger.url, {
    expectedOrigin: origin, expectedSha256: coverageLedger.sha256, maxBytes: 1024 * 1024, label: 'Coverage ledger',
  });
  if (!isPlainRecord(ledger) || ledger.releaseId !== manifest.releaseId || ledger.lockSha256 !== manifest.lockSha256 ||
      !isPlainRecord(ledger.pending_review_counts) || !isNonNegSafeInt(ledger.pending_review_counts.total)) {
    throw new Error('Missing or mismatched provider review counts');
  }
  const links: ProviderLink[] = [];
  const ids = new Set<string>();
  const excluded = new Set<string>();
  const counts = new Map<string, number>();
  for (const part of tables.projected_relationships.parts) {
    const type = part.partitionValues.relationship_type;
    if (!Object.hasOwn(PROVIDER_ROLES, type) && type !== 'excluded_by_agency') continue;
    if (type !== 'excluded_by_agency' && !counts.has(type)) counts.set(type, 0);
    if (part.rows > 250_000) throw new Error('Provider release exceeds the per-file row limit');
    const { rows } = await readVerifiedParquet(part, origin);
    for (const row of rows) {
      if (row.relationship_type !== type) throw new Error('Unexpected provider relationship');
      if (type === 'excluded_by_agency') {
        if (safeRecordTree(row) && !containsLead(row) && row.audience === 'publishable' && row.conflict === false && row.assumed_open === false &&
            row.is_current === true && ['E1', 'E2', 'E3'].includes(asString(row.evidence_grade))) {
          excluded.add(asString(row.subject_entity_id));
        }
        continue;
      }
      const link = providerLink(row, attrGroups);
      if (!link) continue;
      if (!link.assumedOpen && !isHeuristic(link)) counts.set(type, (counts.get(type) ?? 0) + 1);
      ids.add(link.from);
      ids.add(link.to);
      links.push(link);
    }
  }
  if (Object.keys(PROVIDER_ROLES).some((type) => !counts.has(type))) throw new Error('Incomplete provider partitions');
  const names = new Map<string, { label: string; credit: string }>();
  const columns = ['entity_id', 'canonical_name', 'status', 'withdrawn', 'visibility_rank', 'attr_group_id'];
  const pins = tables.entities?.parts ?? [graphArtifacts.nodes];
  for (const pin of pins) {
    for await (const rows of readEntityBlocks(pin, origin, columns, {})) {
      for (const row of rows) {
        const id = asString(row.entity_id);
        if (!ids.has(id) || !isPublicRecord(row) || !row.canonical_name) continue;
        names.set(id, { label: asString(row.canonical_name), credit: creditsOf(row, attrGroups).map(creditLine).join(' · ') });
      }
    }
  }
  const available = links.filter(({ from, to }) => names.has(from) && names.has(to));
  for (const link of available) {
    const ownership = link.role === PROVIDER_ROLES.cms_direct_owner_of || link.role === PROVIDER_ROLES.cms_indirect_owner_of;
    if (ownership && link.grade !== 'as-filed' && !isHeuristic(link) && excluded.has(link.to)) link.excluded = true;
  }
  return { links: available, names, counts, pending: ledger.pending_review_counts.total,
    published: manifest.publishedAt.slice(0, 10), release: manifest.releaseId };
}

const releases = new TtlCache<Awaited<ReturnType<typeof readProviderRelease>>>({ ttlMs: 600_000, maxEntries: 1 });
const providers = () => releases.getOrLoad('provider-ownership', readProviderRelease);

export const buildProviderOwnership: ExtendedInsightBuilder = async ({ base, sources }) => {
  const { counts, pending, published, release } = await providers();
  const count = (type: string) => counts.get(type)!.toLocaleString('en-US');
  sources.add(SOURCE, 'Medicare and Medicaid enrollment, ownership, management and transfers');
  return {
    ...base, dataSource: 'live', releaseId: release, updatedDate: published,
    cardHeadline: `Medicare lists ${count('cms_indirect_owner_of')} indirect ownership records and ${count('cms_chow_successor_of')} transfers between providers.`,
    reviewNote: `Across all sources, ${pending.toLocaleString('en-US')} records are held for review.`,
    ...measuredCounts('What facilities reported', 'A facility can report several owners or managers. Counts cover filings before identity matching.', SOURCE, [
      ['Indirect ownership', counts.get('cms_indirect_owner_of')!, 'An owner holds a stake through another organization.'],
      ['Direct ownership', counts.get('cms_direct_owner_of')!, 'An owner holds a stake directly.'],
      ['Management', counts.get('cms_managing_control_of')!, 'A manager can control operations without owning the facility.'],
      ['Transfers', counts.get('cms_chow_successor_of')!, 'One provider took over from another.'],
    ]),
  };
};

export const loadProviderOwnership: ExplorerDatasetLoader = async ({ requestedTab }) => {
  const { links, names, published } = await providers();
  const available = new Set(links.map(providerLane));
  // Raw agency filings have no cross-source grade. Do not promote them or default to an uncertain link.
  const tabs = lanes.filter(([id]) => available.has(id) || ['strict', 'leads', 'open'].includes(id))
    .map(([id, label]) => ({ id, label, sourceTable: SOURCE }));
  const activeTab = tabs.find(({ id }) => id === requestedTab)?.id ?? 'strict';
  const rows = links.filter((link) => providerLane(link) === activeTab)
    .sort((a, b) => a.from.localeCompare(b.from) || b.date.localeCompare(a.date))
    .map((link, i): ExplorerRow => {
      const from = names.get(link.from)!;
      const to = names.get(link.to)!;
      const credit = [...new Set([from.credit, to.credit, ...(link.credits ?? []).map(creditLine)].filter(Boolean))].join(' · ');
      const note = [isHeuristic(link) && PROVENANCE_LABEL.HYPOTHESIS_SIGNAL, link.assumedOpen && 'May have ended',
        link.excluded && 'Listed as excluded by an agency'].filter(Boolean).join(' · ');
      return {
        id: String(i), providerLink: link,
        cells: { owner: from.label, role: link.role, provider: to.label, date: link.date, agency: 'CMS' },
        cellSubtext: { ...(note && { role: note }), ...(credit && { owner: credit }) },
        cellHrefs: {
          owner: { url: entitiesRouteHref({ entityId: link.from }), label: from.label, isAction: true },
          provider: { url: entitiesRouteHref({ entityId: link.to }), label: to.label, isAction: true },
        },
        cellDestinations: { agency: { kind: 'archetype', archetype: 'federal-agency', key: 'urn:ref:federal-register-agency:45' } },
        _filterVal: link.role,
      };
    });
  return {
    title: 'Healthcare facility sales and ownership changes', sourceTable: SOURCE, tabs, activeTab, rows,
    subtitle: `CMS enrollment records · ${published}. Disputed links are omitted.`,
    searchPlaceholder: 'Search an owner, buyer or facility…',
    filterLabel: 'Role', filterOptions: Object.values(PROVIDER_ROLES).map((value) => ({ value, label: value })),
    columns: [{ key: 'owner', label: 'Owner, manager or buyer' }, { key: 'role', label: 'Role' },
      { key: 'provider', label: 'Provider or seller' }, { key: 'date', label: 'Start date' }, { key: 'agency', label: 'Agency' }],
    scannedRows: rows.length, sourceTotalRows: rows.length,
  };
};
