import type { BrowserEncoderConfig } from '../config/search.ts';
import { fetchStrictBytes, isPlainRecord, isPosSafeInt, sha256Hex } from './entities/transport.ts';

// Match the Tier 1 browser loader's limits. The model must include its tokenizer.
const MAX_FSQ1_BYTES = 32 * 1024 * 1024;
const MAX_WASM_BYTES = 4 * 1024 * 1024;

interface EncoderHandle {
  metaJson(): string;
  encodeText(query: string, output: Float32Array): number;
  free?(): void;
}

interface EncoderModule {
  Tier1EncoderHandle: { fromFsq1Bytes(model: Uint8Array): EncoderHandle };
}

interface ModelDirectory {
  getFileHandle(name: string, options: { create: true }): Promise<{
    getFile(): Promise<Blob>;
    createWritable(): Promise<{ write(data: Blob): Promise<void>; close(): Promise<void> }>;
  }>;
  removeEntry(name: string): Promise<void>;
}

export interface EncoderDependencies {
  fetchImpl?: typeof fetch;
  opfsRoot?: ModelDirectory | null;
  wasmLoader?: (url: string, signal: AbortSignal) => Promise<EncoderModule>;
  allowLocalHttp?: boolean;
}

export interface EncoderSession {
  encode(query: string, signal: AbortSignal): Promise<Float32Array | null>;
  dispose(): void;
}

async function verifiedModel(config: BrowserEncoderConfig, deps: EncoderDependencies, signal: AbortSignal) {
  const root = deps.opfsRoot === undefined ? await globalThis.navigator?.storage?.getDirectory?.() : deps.opfsRoot;
  if (!root) throw new Error('Private file storage unavailable');
  const name = `spicygov-${config.modelSha256}.fsq1`;
  const file = await root.getFileHandle(name, { create: true });
  const cached = await file.getFile();
  signal.throwIfAborted();
  if (cached.size) {
    if (cached.size <= MAX_FSQ1_BYTES) {
      const bytes = new Uint8Array(await cached.arrayBuffer());
      if (await sha256Hex(bytes) === config.modelSha256) return bytes;
    }
    await root.removeEntry(name);
    throw new Error('Invalid cached model');
  }

  const bytes = await fetchStrictBytes(config.modelUrl, {
    expectedOrigin: new URL(config.modelUrl).origin,
    expectedSha256: config.modelSha256,
    maxBytes: MAX_FSQ1_BYTES,
    allowLocalHttp: deps.allowLocalHttp,
    fetchImpl: deps.fetchImpl,
    signal,
  });
  signal.throwIfAborted();
  if (!bytes.length) throw new Error('Empty model');
  const writable = await file.createWritable();
  try {
    await writable.write(new Blob([bytes as Uint8Array<ArrayBuffer>]));
  } finally {
    await writable.close();
  }
  return bytes;
}

/** Load the matching wasm-bindgen web module without letting it fetch an unchecked URL. */
async function loadEncoderWasm(wasmUrl: string, deps: EncoderDependencies, signal: AbortSignal) {
  const glue = new URL(wasmUrl);
  if (!glue.pathname.endsWith('.wasm')) throw new Error('Missing WebAssembly asset');
  glue.pathname = glue.pathname.replace(/(?:_bg)?\.wasm$/, '.js');
  const options = {
    expectedOrigin: glue.origin, allowLocalHttp: deps.allowLocalHttp, signal,
    maxBytes: MAX_WASM_BYTES, fetchImpl: deps.fetchImpl,
  };
  const [wasmBytes, js] = await Promise.all([
    fetchStrictBytes(wasmUrl, options), fetchStrictBytes(glue.href, options),
  ]);
  const url = URL.createObjectURL(new Blob([js as Uint8Array<ArrayBuffer>], { type: 'text/javascript' }));
  try {
    const mod = await import(/* @vite-ignore */ url);
    await mod.default({ module_or_path: wasmBytes });
    return mod as EncoderModule;
  } finally {
    URL.revokeObjectURL(url);
  }
}

export function createTier1Session(config: BrowserEncoderConfig, deps: EncoderDependencies): EncoderSession {
  let handle: EncoderHandle | undefined;
  let dimension = 0;
  return {
    async encode(query, signal) {
      if (!handle) {
        const model = await verifiedModel(config, deps, signal);
        signal.throwIfAborted();
        const mod = await (deps.wasmLoader?.(config.wasmUrl, signal) ?? loadEncoderWasm(config.wasmUrl, deps, signal));
        signal.throwIfAborted();
        handle = mod.Tier1EncoderHandle.fromFsq1Bytes(model);
        const meta: unknown = JSON.parse(handle.metaJson());
        if (!isPlainRecord(meta) || !isPosSafeInt(meta.outputDim) || meta.outputDim > 4096) return null;
        dimension = meta.outputDim;
      }
      const output = new Float32Array(dimension);
      return handle.encodeText(query, output) === dimension ? output : null;
    },
    dispose() {
      handle?.free?.();
      handle = undefined;
    },
  };
}

export interface EncoderRequest {
  config: BrowserEncoderConfig;
  query: string;
  allowLocalHttp?: boolean;
}

// WebAssembly calls are synchronous. The page can terminate this worker even during encodeText.
if (typeof self !== 'undefined' && typeof window === 'undefined') {
  let session: EncoderSession | undefined;
  self.onmessage = async ({ data }: MessageEvent<EncoderRequest>) => {
    try {
      session ??= createTier1Session(data.config, { allowLocalHttp: data.allowLocalHttp });
      self.postMessage(await session.encode(data.query, new AbortController().signal));
    } catch {
      // Expected: unsupported storage, rejected assets or a failed encoder use server-side encoding.
      self.postMessage(null);
    }
  };
}
