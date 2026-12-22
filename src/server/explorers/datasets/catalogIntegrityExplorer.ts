import { getMultiCatalogData } from '../../graph/graphStore.ts';
import type { ExplorerDataset } from '../explorerCore.ts';
import { buildLifecycleExplorerDataset, collectEntityChanges } from '../lifecycleExplorer.ts';

export async function loadCatalogIntegrityExplorer(): Promise<ExplorerDataset> {
  return buildLifecycleExplorerDataset(collectEntityChanges(await getMultiCatalogData()), 'entities');
}
