#!/usr/bin/env node
// Writes `worker/files.json`, the `/files` browser's listing: every DVX-tracked file under `data/` and `www/public/`,
// as `{ path, md5, size }`, read from the git-tracked `.dvc` sidecars. The bytes are on R2, named by md5
// (`worker/files.ts`), so the bucket can't be listed by name itself.
//
// `-c`: also check that every md5 is on R2; exits nonzero naming the files that aren't.
import { execFileSync } from 'node:child_process'
import { readFileSync, writeFileSync, existsSync } from 'node:fs'
import { dirname, join } from 'node:path'

const WWW = new URL('..', import.meta.url).pathname
const REPO = execFileSync('git', ['rev-parse', '--show-toplevel'], { cwd: WWW, encoding: 'utf8' }).trim()
const DIRS = ['data', 'www/public']
const CACHE = 'https://data.pa.hccs.dev/.dvc/cache'
const OUT = join(WWW, 'worker/files.json')

/** A `.dvc`'s single output, or `null` for a stage with no outputs (e.g. `publish-static.dvc`). */
export function parseDvc(dvcPath, text) {
  const outs = /^outs:\n((?:[ -].*\n?)*)/m.exec(text)
  if (!outs) return null
  const items = outs[1].split(/^- /m).filter(Boolean)
  if (items.length !== 1) throw new Error(`${dvcPath}: ${items.length} outs, expected 1`)
  const field = k => {
    const m = new RegExp(`^\\s*${k}: (.+)$`, 'm').exec(items[0])
    if (!m) throw new Error(`${dvcPath}: no ${k}`)
    return m[1].trim()
  }
  const md5 = field('md5')
  if (!/^[0-9a-f]{32}$/.test(md5)) throw new Error(`${dvcPath}: md5 ${md5} (a directory?)`)
  const dir = dirname(dvcPath)
  return { path: dir === '.' ? field('path') : `${dir}/${field('path')}`, md5, size: Number(field('size')) }
}

export const cacheUrl = md5 => `${CACHE}/files/md5/${md5.slice(0, 2)}/${md5.slice(2)}`

async function missing(files) {
  const out = []
  const queue = [...files]
  await Promise.all(Array.from({ length: 8 }, async () => {
    for (let f; (f = queue.shift());) {
      const res = await fetch(cacheUrl(f.md5), { headers: { Range: 'bytes=0-0' } })
      await res.arrayBuffer()
      if (res.status === 404) out.push(f)
      else if (!res.ok) throw new Error(`${f.path} (${f.md5}): HTTP ${res.status}`)
    }
  }))
  return out.sort((a, b) => a.path.localeCompare(b.path))
}

async function main() {
  const dvcs = execFileSync('git', ['ls-files', ...DIRS.map(d => `${d}/*.dvc`)], { cwd: REPO, encoding: 'utf8' })
    .split('\n').filter(Boolean)
  const files = dvcs
    .map(p => parseDvc(p, readFileSync(join(REPO, p), 'utf8')))
    .filter(Boolean)
    .sort((a, b) => a.path.localeCompare(b.path))
  const json = JSON.stringify(files, null, 1) + '\n'
  // Unchanged → untouched, so `wrangler dev`'s watcher doesn't rebuild for nothing.
  if (!existsSync(OUT) || readFileSync(OUT, 'utf8') !== json) writeFileSync(OUT, json)
  console.error(`${OUT}: ${files.length} files`)

  if (process.argv.includes('-c')) {
    const gone = await missing(files)
    for (const f of gone) console.error(`not on R2: ${f.path} (${f.md5})`)
    if (gone.length) process.exit(1)
    console.error(`all ${files.length} on R2`)
  }
}

if (import.meta.url === `file://${process.argv[1]}`) await main()
