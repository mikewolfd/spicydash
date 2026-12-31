import { createHash } from 'node:crypto';
import type { BrowserEncoderOptions } from '../utils/browserQueryEncoder.ts';

const modelBytes = 'verified model';

export const encoderConfig = {
  wasmUrl: 'https://data.spicygov.ai/vpack_enc_bg.wasm',
  modelUrl: 'https://data.spicygov.ai/encoder.fsq1',
  modelSha256: createHash('sha256').update(modelBytes).digest('hex'),
  vectorSpace: 'test-space',
};

/** A persistent file and the wasm-bindgen API, including the caller-allocated output buffer. */
export function encoderFixture(values = [3, 4]) {
  let stored = new Blob();
  const events: string[] = [];
  const options: BrowserEncoderOptions = {
    config: encoderConfig,
    opfsRoot: {
      async getFileHandle(name) {
        events.push(name);
        return {
          getFile: async () => stored,
          createWritable: async () => ({
            async write(data) { stored = data; },
            async close() { events.push('closed'); },
          }),
        };
      },
      async removeEntry() { stored = new Blob(); },
    },
    fetchImpl: async (url, init) => {
      events.push(`${init?.redirect} ${url}`);
      return new Response(modelBytes);
    },
    wasmLoader: async () => ({
      Tier1EncoderHandle: {
        fromFsq1Bytes(model) {
          events.push(`opened ${new TextDecoder().decode(model)}`);
          return {
            metaJson: () => JSON.stringify({ outputDim: values.length }),
            encodeText(query, output) {
              events.push(`encoded ${query}`);
              output.set(values);
              return output.length;
            },
          };
        },
      },
    }),
  };
  return { options, events, corruptFile: () => { stored = new Blob(['wrong bytes']); } };
}
