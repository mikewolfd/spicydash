import { useState } from 'react';
import { buildCitation, type CitationInput } from '../utils/citation';
import { CopyButton } from './ui/CopyButton';

/** Copies a ready-made citation of the page as it is shown. Shows the text when copying is blocked. */
export function CopyCitation({ source, coverage, title }: Pick<CitationInput, 'source' | 'coverage' | 'title'>) {
  const [showText, setShowText] = useState(false);
  const text = () =>
    buildCitation({ source, coverage, title, url: window.location.href, viewedOn: new Date() });
  return (
    <>
      <CopyButton
        text={text}
        label="Copy citation"
        copiedLabel="Citation copied"
        errorLabel="Couldn’t copy"
        onCopyResult={(ok) => setShowText(!ok)}
      />
      {showText && (
        <p className="basis-full text-xs leading-relaxed text-ink-secondary break-words select-all">{text()}</p>
      )}
    </>
  );
}
