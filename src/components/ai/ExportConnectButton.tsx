import { lazy, Suspense, useEffect, useState } from 'react';
import { Download } from 'lucide-react';
import type { AskAiStarter } from '../../types/askAi';
import type { VerifiedBriefInput } from '../../utils/briefMarkdown';

const ExportConnectDrawer = lazy(() =>
  import('./ExportConnectDrawer').then((module) => ({ default: module.ExportConnectDrawer }))
);

const DEFAULT_CLASS =
  'inline-flex min-h-11 sm:min-h-0 sm:h-9 items-center justify-center gap-1.5 rounded-md border border-line-strong bg-card px-3.5 text-sm font-semibold text-ink transition-colors hover:border-accent-line hover:bg-subtle whitespace-nowrap cursor-pointer';

export interface ExportConnectButtonProps {
  label?: string;
  className?: string;
  starter?: AskAiStarter;
  briefContext?: VerifiedBriefInput;
  onExportCsv?: () => void;
  initialTab?: 'brief' | 'sql' | 'agent';
  onOpen?: () => void;
}

export function ExportConnectButton({
  label = 'Export & Connect',
  className = DEFAULT_CLASS,
  starter,
  briefContext,
  onExportCsv,
  initialTab = 'brief',
  onOpen,
}: ExportConnectButtonProps) {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!open) return;
    const close = () => setOpen(false);
    window.addEventListener('hashchange', close);
    window.addEventListener('popstate', close);
    return () => {
      window.removeEventListener('hashchange', close);
      window.removeEventListener('popstate', close);
    };
  }, [open]);

  return (
    <>
      <button
        type="button"
        aria-haspopup="dialog"
        onClick={() => {
          onOpen?.();
          setOpen(true);
        }}
        className={className}
      >
        <Download className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        <span>{label}</span>
      </button>
      {open && (
        <Suspense fallback={null}>
          <ExportConnectDrawer
            starter={starter}
            briefContext={briefContext}
            onExportCsv={onExportCsv}
            initialTab={initialTab}
            onClose={() => setOpen(false)}
          />
        </Suspense>
      )}
    </>
  );
}
