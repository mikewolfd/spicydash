import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import {defineConfig, type Plugin} from 'vite';

/** Names the build in the page, so that the page asks caches for its own data files (see src/utils/siteData.ts). */
const nameBuild = (): Plugin => ({
  name: 'name-build',
  apply: 'build',
  transformIndexHtml: () => [{ tag: 'meta', attrs: { name: 'site-build', content: Date.now().toString(36) }, injectTo: 'head' }],
});

/**
 * Formspec's tools for people who write forms are 3.8 MB. The report form never opens them, and the
 * site is close to the most its host allows, so the build leaves them out.
 */
const dropFormspecTools = (): Plugin => ({
  name: 'drop-formspec-tools',
  apply: 'build',
  generateBundle(_options, bundle) {
    for (const file of Object.keys(bundle)) if (/formspec_wasm_tools.*\.wasm$/.test(file)) delete bundle[file];
  },
});

export default defineConfig(() => {
  return {
    // Files are named from the page, so the site works in any folder of a host.
    base: './',
    plugins: [react(), tailwindcss(), nameBuild(), dropFormspecTools()],
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
