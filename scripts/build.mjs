import * as esbuild from 'esbuild'
import { readFileSync } from 'fs'
import { resolve, dirname } from 'path'
import { fileURLToPath } from 'url'

const __dirname = dirname(fileURLToPath(import.meta.url))
const root = resolve(__dirname, '..')
const watch = process.argv.includes('--watch')

// 直接截取模板字符串内容，避免用户脚本元数据里出现反引号或 ${ 时被正则截断
const metaSource = readFileSync(resolve(root, 'src', 'usermeta.js'), 'utf-8')
const firstTick = metaSource.indexOf('`')
const lastTick = metaSource.lastIndexOf('`')
const meta =
  firstTick === -1 || lastTick <= firstTick
    ? ''
    : metaSource.slice(firstTick + 1, lastTick).trim()

const config = {
  entryPoints: [resolve(root, 'src', 'index.js')],
  bundle: true,
  format: 'iife',
  target: ['chrome100', 'firefox100', 'safari15'],
  outfile: resolve(root, 'dist', 'script.user.js'),
  loader: { '.css': 'text' },
  banner: { js: meta + '\n' },
  minifySyntax: true,
  legalComments: 'inline',
}

if (watch) {
  const ctx = await esbuild.context(config)
  await ctx.watch()
  console.log('[dev] watching for changes...')
} else {
  await esbuild.build(config)
  console.log('[build] done -> dist/script.user.js')
}
