// Bundles the entry and everything it imports into one ESM file Vercel runs as is.
import { build } from 'esbuild'
await build({ entryPoints: ['src/entry.ts'], outfile: 'api/index.mjs', bundle: true, platform: 'node', format: 'esm', target: 'node22', legalComments: 'none',
  banner: { js: "import { createRequire as __cr } from 'node:module'; const require = __cr(import.meta.url);" } })
console.log('bundled api/index.mjs')
