import type { FederationGraphPayload, LiveDdkIndex } from '../types/catalog.ts';

export interface CatalogCountsInput {
  liveDdkIndex: LiveDdkIndex | null;
  federationGraph?: FederationGraphPayload | null;
}

/**
 * Reconciles single-catalog (core federal records) and connected-catalog
 * table counts in one consistent, plain-language summary.
 */
export function formatCatalogCounts({
  liveDdkIndex,
  federationGraph = null,
}: CatalogCountsInput): string {
  if (federationGraph && liveDdkIndex) {
    const core = liveDdkIndex.tableCount.toLocaleString('en-US');
    const total = federationGraph.nodeCount.toLocaleString('en-US');
    const catalogs = federationGraph.catalogs.length;
    const links = federationGraph.edgeCount.toLocaleString('en-US');
    if (federationGraph.nodeCount === liveDdkIndex.tableCount) {
      return `${total} tables across ${catalogs} connected catalogs · ${links} links between tables`;
    }
    return `${core} core federal-records tables · ${total} total across ${catalogs} connected catalogs · ${links} links between tables`;
  }
  if (federationGraph) {
    return `${federationGraph.catalogs.length} connected catalogs · ${federationGraph.nodeCount.toLocaleString('en-US')} tables · ${federationGraph.edgeCount.toLocaleString('en-US')} links between tables`;
  }
  if (liveDdkIndex) {
    return `${liveDdkIndex.tableCount.toLocaleString('en-US')} core federal-records tables`;
  }
  return 'Public data files behind this page';
}
