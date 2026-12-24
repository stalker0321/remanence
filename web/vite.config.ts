import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'
import { staticShell } from './tools/static-shell.mjs'
import { ortWasm } from './tools/ort-wasm.mjs'

const staticBase =
  (globalThis as { process?: { env?: Record<string, string | undefined> } }).process?.env?.REMANENCE_STATIC_BASE ?? '/'
let resolvedStaticBase = staticBase

export default defineConfig({
  base: staticBase,
  plugins: [react(), {
    name: 'remanence-static-base',
    configResolved(config) { resolvedStaticBase = config.base },
  }, staticShell(), ortWasm(), {
    name: 'default-deployment-config',
    generateBundle() {
      this.emitFile({ type: 'asset', fileName: 'app-config.json', source: '{"version":1,"atomicRegistration":false}\n' })
    },
  }],
  // Public assets (fonts/boot/etc.) are referenced with root-absolute URLs.
  // Prefix them with the selected static base at build time; hashed assets and
  // import.meta.env.BASE_URL keep their normal Vite behavior.
  experimental: {
    renderBuiltUrl(filename: string, { type }: { type: string }) {
      if (type === 'public') return `${resolvedStaticBase}${filename.replace(/^\/+/, '')}`
      return undefined
    },
  },
  server: {
    host: '127.0.0.1',
    strictPort: true,
    fs: { allow: ['..'] },
  },
  preview: {
    host: '127.0.0.1',
    strictPort: true,
  },
  build: {
    sourcemap: false,
    // Landing art stays a real same-origin file (CSP img-src 'self', no data: URIs).
    assetsInlineLimit: (file: string) => /[\\/]src[\\/]landing[\\/]media[\\/]/.test(file) ? false : undefined,
    rolldownOptions: {
      output: {
        // Locale files are all called `<code>.json`: say whose they are. `landing-*` also keeps the
        // landing's languages out of the worker's precache (isLandingOutput in tools/static-shell.mjs).
        chunkFileNames: (chunk: { facadeModuleId: string | null }) => {
          const locale = /[\\/]src[\\/](landing|i18n)[\\/]locales[\\/]([a-z]+)\.json/.exec(chunk.facadeModuleId ?? '')
          return locale ? `assets/${locale[1] === 'landing' ? 'landing-' : ''}locale-${locale[2]}-[hash].js` : 'assets/[name]-[hash].js'
        },
        // React + ReactDOM change far less often than app code: a stable, separately
        // cached chunk. The static shell precaches every emitted chunk, so offline is unaffected.
        codeSplitting: {
          groups: [{ name: 'react-vendor', test: /node_modules[\\/](?:react|react-dom|scheduler)[\\/]/ }],
        },
      },
    },
  },
  test: {
    environment: 'node',
    setupFiles: ['test/setup.ts'],
    include: ['test/**/*.test.ts', 'test/**/*.test.mjs'],
  },
})
