/** These optional settings identify one release of the browser query encoder. */
export interface BrowserEncoderConfig {
  wasmUrl: string;
  modelUrl: string;
  modelSha256: string;
  vectorSpace: string;
}

function readBrowserEncoderConfig(): BrowserEncoderConfig | undefined {
  const wasmUrl = import.meta.env?.VITE_BROWSER_ENCODER_WASM_URL?.trim();
  const modelUrl = import.meta.env?.VITE_BROWSER_ENCODER_MODEL_URL?.trim();
  const modelSha256 = import.meta.env?.VITE_BROWSER_ENCODER_MODEL_SHA256?.trim();
  const vectorSpace = import.meta.env?.VITE_BROWSER_ENCODER_VECTOR_SPACE?.trim();
  return wasmUrl && modelUrl && modelSha256 && vectorSpace
    ? { wasmUrl, modelUrl, modelSha256, vectorSpace } : undefined;
}

export const browserEncoderConfig = readBrowserEncoderConfig();
