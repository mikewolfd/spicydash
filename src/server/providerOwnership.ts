import type { ProviderLink } from '../types/providerOwnership.ts';
import { asString, formatUtcShortDate } from '../utils/civicPrimitives.ts';
import { fetchPublicationV2 } from '../utils/entities/manifest.ts';
import { containsLead, creditLine, creditsOf, isPublicRecord, PROVENANCE_LABEL, safeRecordTree, VISIBILITY_COLUMNS } from '../utils/entities/publicRecords.ts';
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
  ['strict', 'Confirmed matches'], ['filings', 'As filed with Medicare'],
  ['open', 'Confirmed, may have ended'], ['leads', 'Possible matches'],
  ['leads-open', 'Possible, may have ended'], ['filings-open', 'As filed, may have ended'],
] as const;

/**
 * The lists that hold records, and the one to show. A release can lack a whole kind, so an empty
 * list is not offered. Only a reader's own choice opens possible matches or roles that may have ended.
 */
export function providerTabs(links: readonly ProviderLink[], requestedTab?: string) {
  const available = new Set(links.map(providerLane));
  const hasDefault = available.has('strict') || available.has('filings');
  const present = lanes.filter(([id]) => available.has(id));
  // Keep the empty default tab when only opt-in lanes exist so the tab bar stays visible
  // (`ExplorerFilterBar` requires > 1 tab) and `activeTab: 'strict'` matches a real tab.
  const visible = !hasDefault && present.length > 0 ? [lanes[0], ...present] : present;
  const tabs = visible.map(([id, label]) => ({ id, label, sourceTable: SOURCE }));
  const activeTab = tabs.find(({ id }) => id === requestedTab)?.id ??
    tabs.find(({ id }) => id === 'strict' || id === 'filings')?.id ?? 'strict';
  return { tabs, activeTab };
}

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
  const byType = new Map<string, ProviderLink[]>();
  const excluded = new Set<string>();
  for (const part of tables.projected_relationships.parts) {
    const type = part.partitionValues.relationship_type;
    if (!Object.hasOwn(PROVIDER_ROLES, type) && type !== 'excluded_by_agency') continue;
    if (type !== 'excluded_by_agency' && !byType.has(type)) byType.set(type, []);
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
      if (link) byType.get(type)!.push(link);
    }
  }
  if (Object.keys(PROVIDER_ROLES).some((type) => !byType.has(type))) throw new Error('Incomplete provider partitions');
  const pins = tables.entities?.parts ?? [graphArtifacts.nodes];
  async function* nameBlocks() {
    const columns = ['entity_id', 'canonical_name', ...VISIBILITY_COLUMNS];
    for (const pin of pins) yield* readEntityBlocks(pin, origin, columns, {});
  }
  const publishedLinks = await publicProviderLinks(byType, nameBlocks(), excluded, attrGroups);
  return { ...publishedLinks, pending: ledger.pending_review_counts.total,
    published: manifest.publishedAt.slice(0, 10), release: manifest.releaseId };
}

/** A withdrawal in any partition wins over every public copy of the same ID. */
export async function publicProviderLinks(
  byType: ReadonlyMap<string, ProviderLink[]>,
  blocks: AsyncIterable<Record<string, unknown>[]>,
  excluded: ReadonlySet<string>,
  attrGroups?: Record<string, string[]>
) {
  const ids = new Set<string>();
  for (const group of byType.values()) {
    for (const link of group) {
      ids.add(link.from);
      ids.add(link.to);
    }
  }
  const names = new Map<string, { label: string; credit: string }>();
  const withheld = new Set<string>();
  for await (const rows of blocks) {
    for (const row of rows) {
      const id = asString(row.entity_id);
      if (!ids.has(id) || withheld.has(id)) continue;
      if (!isPublicRecord(row)) {
        withheld.add(id);
        names.delete(id);
        continue;
      }
      if (row.canonical_name) {
        names.set(id, { label: asString(row.canonical_name), credit: creditsOf(row, attrGroups).map(creditLine).join(' · ') });
      }
    }
  }

  const counts = new Map<string, number>();
  const links: ProviderLink[] = [];
  for (const [type, group] of byType) {
    const ownership = type === 'cms_direct_owner_of' || type === 'cms_indirect_owner_of';
    let count = 0;
    for (const link of group) {
      if (!names.has(link.from) || !names.has(link.to)) continue;
      if (!link.assumedOpen && !isHeuristic(link)) count++;
      const flag = ownership && link.grade !== 'as-filed' && !isHeuristic(link) && excluded.has(link.to);
      links.push(flag ? { ...link, excluded: true } : link);
    }
    counts.set(type, count);
  }
  return { links, names, counts };
}

const releases = new TtlCache<Awaited<ReturnType<typeof readProviderRelease>>>({ ttlMs: 600_000, maxEntries: 1 });
const providers = () => releases.getOrLoad('provider-ownership', readProviderRelease);

export const buildProviderOwnership: ExtendedInsightBuilder = async ({ base, sources }) => {
  const { counts, pending, published, release } = await providers();
  const count = (type: string) => counts.get(type)!.toLocaleString('en-US');
  sources.add(SOURCE, 'Medicare and Medicaid enrollment, ownership, management and transfers');
  return {
    ...base, dataSource: 'live', releaseId: release, updatedDate: formatUtcShortDate(published),
    cardHeadline: `Medicare lists ${count('cms_indirect_owner_of')} indirect ownership records and ${count('cms_chow_successor_of')} transfers between providers`,
    reviewNote: `We leave out records that still need to be checked: ${pending.toLocaleString('en-US')} across all our sources, not only Medicare and Medicaid.`,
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
  const { tabs, activeTab } = providerTabs(links, requestedTab);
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
    subtitle: `From Medicare enrollment records, published ${formatUtcShortDate(published)}. Disputed links are left out.`,
    searchPlaceholder: 'Search an owner, buyer or facility…',
    filterLabel: 'Role', filterOptions: Object.values(PROVIDER_ROLES).map((value) => ({ value, label: value })),
    columns: [{ key: 'owner', label: 'Owner, manager or buyer' }, { key: 'role', label: 'Role' },
      { key: 'provider', label: 'Provider or seller' }, { key: 'date', label: 'Start date' }, { key: 'agency', label: 'Agency' }],
    scannedRows: rows.length, sourceTotalRows: rows.length,
  };
};
