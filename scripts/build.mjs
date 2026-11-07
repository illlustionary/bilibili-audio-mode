import * as esbuild from 'esbuild'
import { readFileSync } from 'fs'
import { resolve, dirname } from 'path'
import { fileURLToPath } from 'url'

const __dirname = dirname(fileURLToPath(import.meta.url))
const root = resolve(__dirname, '..')
const watch = process.argv.includes('--watch')

const meta = readFileSync(resolve(root, 'src', 'usermeta.js'), 'utf-8')
  .replace(/^export default `([\s\S]*)`\s*$/, '$1')
  .trim()

const config = {
  entryPoints: [resolve(root, 'src', 'index.js')],
  bundle: true,
  format: 'iife',
  outfile: resolve(root, 'dist', 'script.user.js'),
  loader: { '.css': 'text' },
  banner: { js: meta + '\n' },
  minifySyntax: true,
}

if (watch) {
  const ctx = await esbuild.context(config)
  await ctx.watch()
  console.log('[dev] watching for changes...')
} else {
  await esbuild.build(config)
  console.log('[build] done -> dist/script.user.js')
}
