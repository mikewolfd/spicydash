import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { installTestDom, uninstallTestDom } from '../../test/domSetup';
import { BuildWithAiPromptControls } from './BuildWithAiPromptControls';

const noop = () => undefined;
const RELEASE_HASH = 'release-under-test';

describe('BuildWithAiPromptControls', () => {
  beforeEach(() => {
    installTestDom();
  });

  afterEach(async () => {
    const { cleanup } = await import('@testing-library/react');
    cleanup();
    uninstallTestDom();
  });

  it('links the data catalog without showing its release hash or internal names', async () => {
    const { render, screen } = await import('@testing-library/react');
    const catalogUrl = `https://data.spicygov.ai/releases/${RELEASE_HASH}/catalog.ddk.json`;
    const { container } = render(
      <BuildWithAiPromptControls
        questionId="question"
        question=""
        onChangeQuestion={noop}
        questionInputRef={{ current: null }}
        manualPromptRef={{ current: null }}
        catalogUrl={catalogUrl}
        hasResolvedCatalogJson
        promptText=""
        copiedPrompt={false}
        copiedCatalog={false}
        showManualCopy={false}
        statusMessage=""
        onCopyPrompt={noop}
        onCopyCatalogLink={noop}
        onToggleManualCopy={noop}
      />
    );
    const link = screen.getByRole('link', { name: /Open the catalog file/ });
    assert.equal(link.getAttribute('href'), catalogUrl);
    const text = container.textContent ?? '';
    assert.ok(!text.includes(RELEASE_HASH));
    assert.doesNotMatch(text, /OIRA|pointer|federation|SpicyGov/i);
  });
});
