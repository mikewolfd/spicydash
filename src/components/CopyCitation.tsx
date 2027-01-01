import { useState } from 'react';
import { buildCitation, type CitationInput } from '../utils/citation';
import { trackAction } from '../utils/telemetry';
import { VerifyAndCiteDrawer } from './VerifyAndCiteDrawer';
import { CopyButton } from './ui/CopyButton';

/** Copies a ready-made citation of the page as it is shown. Shows the text when copying is blocked. */
export function CopyCitation({ source, coverage, title, recordId }: Pick<CitationInput, 'source' | 'coverage' | 'title'> & { recordId?: string }) {
  const [showText, setShowText] = useState(false);
  const text = () =>
    buildCitation({ source, coverage, title, url: window.location.href, viewedOn: new Date() });
  return (
    <>
      {recordId && <VerifyAndCiteDrawer recordId={recordId} />}
      <CopyButton
        text={text}
        label="Copy citation"
        copiedLabel="Citation copied"
        errorLabel="Couldn’t copy"
        onCopyResult={(ok) => {
          setShowText(!ok);
          trackAction({
            surface: 'citation',
            action_name: 'copy_citation',
            item_id: recordId ?? source?.title ?? title,
            status: ok ? 'ok' : 'error',
          });
        }}
      />
      {showText && (
        <p className="basis-full text-xs leading-relaxed text-ink-secondary break-words select-all">{text()}</p>
      )}
    </>
  );
}
