import mdx from '@mdx-js/rollup'
import react from '@vitejs/plugin-react'
import { createRequire } from 'module'
import { pdsPlugin } from 'pnpm-dep-source/vite'
import { defineConfig } from 'vite'
import dvc from 'vite-plugin-dvc'
import { routeMetaPlugin } from './vite-route-meta'

const require = createRequire(import.meta.url)

// Resolve plotly.js/basic to its actual file path so Vite can prebundle it
// (symlinked workspace packages aren't followed by Vite's optimizer)
const plotlyBasicPath = require.resolve('plotly.js/basic')

// https://vitejs.dev/config/
export default defineConfig({
  server: {
    port: 8858,
    host: true,
    allowedHosts: true,  // trusted-tailnet dev server, reached by bare MagicDNS name (e.g. `m3`)
  },
  plugins: [
    react(),
    mdx({
      providerImportSource: "@mdx-js/react",
    }),
    // Prod blob reads come from R2 (bucket `path`, custom domain data.pa.hccs.dev). `baseUrl`
    // overrides the default S3-URL derivation from `.dvc/config` (whose remote
    // url `s3://path/.dvc/cache` would otherwise resolve to an AWS host). Cache
    // blobs live at `<base>/.dvc/cache/files/md5/...`.
    dvc({ root: 'public', baseUrl: 'https://data.pa.hccs.dev/.dvc/cache' }),
    pdsPlugin(),
    routeMetaPlugin(),
  ],
  resolve: {
    alias: {
      'plotly.js/basic': plotlyBasicPath,
    },
  },
  optimizeDeps: {
    include: ['plotly.js/basic'],
    // `/files`' PDF viewer imports it when the first PDF opens; prebundling would discover it then, and reload the page.
    exclude: ['pdfjs-dist'],
  },
  build: {
    commonjsOptions: {
      include: [/plotly\.js/, /node_modules/],
    },
    rollupOptions: {
      external: ['plotly.js-dist-min'],
    },
  },
  esbuild: {
    logOverride: { 'this-is-undefined-in-esm': 'silent' }
  }
})
