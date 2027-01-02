import type { AskAiStarter } from '../../types/askAi';
import { ExportConnectDrawer } from './ExportConnectDrawer';

/** Backwards-compatible wrapper defaulting to the firewall-safe Export & Connect drawer. */
export function AskAiDialog({ starter, onClose }: { starter?: AskAiStarter; onClose: () => void }) {
  return (
    <ExportConnectDrawer
      starter={starter}
      initialTab={starter ? 'agent' : 'brief'}
      onClose={onClose}
    />
  );
}
