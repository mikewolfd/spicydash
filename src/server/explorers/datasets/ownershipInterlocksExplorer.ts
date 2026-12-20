import { getMultiCatalogData } from '../../graph/graphStore.ts';
import {
  buildCorporateRelationshipExplorerDataset,
  type ExplorerDataset,
} from '../explorerCore.ts';

export async function loadOwnershipInterlocksExplorer(): Promise<ExplorerDataset> {
  const multi = await getMultiCatalogData();
  return buildCorporateRelationshipExplorerDataset(multi.edges, 'ownership-interlocks');
}
