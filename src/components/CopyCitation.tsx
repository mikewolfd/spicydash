import { useId, useState } from 'react';
import {
  buildCitationFormats,
  type CitationFormatId,
  type CitationInput,
} from '../utils/citation';
import { trackAction } from '../utils/telemetry';
import { VerifyAndCiteDrawer } from './VerifyAndCiteDrawer';
import { CopyButton } from './ui/CopyButton';
import { FilterChip } from './ui/FilterChip';

const FORMAT_LABELS: { id: CitationFormatId; label: string }[] = [
  { id: 'apa', label: 'APA' },
  { id: 'chicago', label: 'Chicago' },
  { id: 'bibtex', label: 'BibTeX' },
];

type CopyCitationProps = Pick<CitationInput, 'source' | 'coverage' | 'title' | 'sha256'> & {
  recordId?: string;
};

/**
 * Copies a ready-made citation and opens an inline preview with APA, Chicago,
 * and BibTeX formats (plus SHA-256 when provided).
 */
export function CopyCitation({ source, coverage, title, sha256, recordId }: CopyCitationProps) {
  const [open, setOpen] = useState(false);
  const [format, setFormat] = useState<CitationFormatId>('apa');
  const [copyFailed, setCopyFailed] = useState(false);
  const panelId = useId();

  const url = typeof window !== 'undefined' ? window.location.href : '';
  const formats = () =>
    buildCitationFormats({ source, coverage, title, url, viewedOn: new Date(), sha256 });
  const preview = open ? formats() : null;
  const activeLabel = FORMAT_LABELS.find((item) => item.id === format)?.label ?? 'APA';

  return (
    <>
      {recordId && (
        <VerifyAndCiteDrawer
          recordId={recordId}
          staticCitation={{ source, coverage, title, sha256 }}
        />
      )}
      <CopyButton
        text={() => formats()[format]}
        label="Copy citation"
        copiedLabel="Citation copied"
        errorLabel="Couldn’t copy"
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        onCopyResult={(ok) => {
          setOpen(true);
          setCopyFailed(!ok);
          trackAction({
            surface: 'citation',
            action_name: 'copy_citation',
            item_id: recordId ?? source?.title ?? title,
            status: ok ? 'ok' : 'error',
          });
        }}
      />
      {open && preview && (
        <div
          id={panelId}
          role="region"
          aria-label="Citation preview"
          className="basis-full mt-2 rounded-lg border border-line bg-card p-3 space-y-2.5 text-xs"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div role="group" aria-label="Citation format" className="flex flex-wrap gap-1.5">
              {FORMAT_LABELS.map((item) => (
                <FilterChip
                  key={item.id}
                  label={item.label}
                  selected={format === item.id}
                  onClick={() => {
                    setFormat(item.id);
                    setCopyFailed(false);
                  }}
                />
              ))}
            </div>
            <div className="flex items-center gap-2">
              <CopyButton
                text={() => formats()[format]}
                label={`Copy ${activeLabel}`}
                copiedLabel="Copied"
                errorLabel="Couldn’t copy"
                size="compact"
                onCopyResult={(ok) => setCopyFailed(!ok)}
              />
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="min-h-8 px-2 text-xs font-semibold text-ink-secondary hover:text-ink cursor-pointer"
              >
                Hide
              </button>
            </div>
          </div>
          {copyFailed && (
            <p role="alert" className="text-err-ink">
              Clipboard access is blocked. Select the citation below to copy it manually.
            </p>
          )}
          <pre className="whitespace-pre-wrap break-words rounded-md bg-subtle p-2.5 font-mono text-xs leading-relaxed text-ink select-all">
            {preview[format]}
          </pre>
          {sha256 && (
            <p className="text-xs text-ink-secondary break-all">
              SHA-256: <code className="font-mono text-ink">{sha256}</code>
            </p>
          )}
        </div>
      )}
    </>
  );
}
