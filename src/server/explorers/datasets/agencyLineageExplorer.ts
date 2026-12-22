import { queryLifecycleTimeline } from '../../graph/graphQueries.ts';
import {
  buildLifecycleExplorerDataset,
  type ExplorerDataset,
} from '../explorerCore.ts';

export async function loadAgencyLineageExplorer(): Promise<ExplorerDataset> {
  const res = await queryLifecycleTimeline('', Number.POSITIVE_INFINITY, 'agencies');
  return buildLifecycleExplorerDataset(res, 'agencies');
}
