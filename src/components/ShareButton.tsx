import { useState } from 'react';
import { Share2 } from 'lucide-react';
import { shareAddressOf, type SharedPage } from '../utils/sharePages';
import { Button } from './ui/Button';
import { CopyButton } from './ui/CopyButton';

/** Phones have a share menu that lists the reader's own apps. Elsewhere a copied link is quicker. */
function hasShareMenu(): boolean {
  return typeof navigator.share === 'function' && window.matchMedia?.('(pointer: coarse)').matches === true;
}

/** Shares an address whose preview names this page. The one in the address bar previews as the home page. */
export function ShareButton({
  page,
  title,
  compactIcon = false,
}: {
  page: SharedPage;
  title: string;
  /** Compact 1-tap icon button for mobile entity/rule dossier headers. */
  compactIcon?: boolean;
}) {
  const [useCopy, setUseCopy] = useState(() => !hasShareMenu());
  const [showAddress, setShowAddress] = useState(false);
  const address = () => shareAddressOf(page, window.location.href);

  async function openShareMenu() {
    try {
      await navigator.share({ title, url: address() });
    } catch (err) {
      // Expected: the reader closed the menu. Any other failure leaves the copy button.
      if (!(err instanceof Error && err.name === 'AbortError')) setUseCopy(true);
    }
  }

  if (!useCopy) {
    return (
      <Button variant="secondary" onClick={openShareMenu} aria-label={compactIcon ? 'Share' : undefined}>
        <Share2 className="h-4 w-4 shrink-0" aria-hidden="true" />
        {!compactIcon && <span>Share</span>}
      </Button>
    );
  }
  return (
    <>
      <CopyButton
        text={address}
        label={compactIcon ? 'Copy link' : 'Copy link to share'}
        copiedLabel="Link copied"
        errorLabel="Couldn’t copy"
        size={compactIcon ? 'compact' : 'default'}
        onCopyResult={(ok) => setShowAddress(!ok)}
      />
      {showAddress && (
        <p className="basis-full text-xs leading-relaxed text-ink-secondary break-words select-all">{address()}</p>
      )}
    </>
  );
}
