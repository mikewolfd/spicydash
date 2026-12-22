import { queryLifecycleTimeline } from '../../graph/graphQueries.ts';
import {
  buildLifecycleExplorerDataset,
  type ExplorerDataset,
} from '../explorerCore.ts';

export async function loadCatalogIntegrityExplorer(): Promise<ExplorerDataset> {
  const res = await queryLifecycleTimeline('', Number.POSITIVE_INFINITY, 'entities');
  return buildLifecycleExplorerDataset(res, 'entities');
}
