import { getMultiCatalogData } from '../../graph/graphStore.ts';
import {
  buildCorporateRelationshipExplorerDataset,
  type ExplorerDataset,
} from '../explorerCore.ts';

export async function loadCorporateShadowExplorer(): Promise<ExplorerDataset> {
  const multi = await getMultiCatalogData();
  return buildCorporateRelationshipExplorerDataset(multi.edges, 'shadow-footprint');
}
