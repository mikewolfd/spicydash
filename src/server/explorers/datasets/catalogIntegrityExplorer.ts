import { queryLifecycleTimeline } from '../../graph/graphQueries.ts';
import {
  buildLifecycleExplorerDataset,
  type ExplorerDataset,
} from '../explorerCore.ts';

export async function loadCatalogIntegrityExplorer(): Promise<ExplorerDataset> {
  const res = await queryLifecycleTimeline('', 250, 'entities');
  return buildLifecycleExplorerDataset(res, 'entities');
}
