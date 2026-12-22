import { getMultiCatalogData } from '../../graph/graphStore.ts';
import type { ExplorerDataset } from '../explorerCore.ts';
import { buildLifecycleExplorerDataset, collectAgencyChanges } from '../lifecycleExplorer.ts';

export async function loadAgencyLineageExplorer(): Promise<ExplorerDataset> {
  return buildLifecycleExplorerDataset(collectAgencyChanges(await getMultiCatalogData()), 'agencies');
}
