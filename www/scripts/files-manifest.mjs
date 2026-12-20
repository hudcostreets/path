#!/usr/bin/env node
// Writes `worker/files.json`, the `/files` browser's manifest of every DVX-tracked file under `data/` and `www/public/`,
// read from the git-tracked `.dvc` sidecars (the bytes are in a DVX cache, named by md5, so it can't be listed by name):
//
// - `files`: each file's current `path`, `md5` and `size`, its `.dvc` text, and its `versions`, newest first: runs of
//   one md5 in the `.dvc`'s `git log`, each at the commit that introduced it. `git: true` marks an import committed to
//   git itself (`meta.git_tracked`); dvx keeps those out of the DVX cache, so their bytes are read from GitHub at a
//   commit.
// - `commits`: the commits versions point at (by index), newest first.
//
// History needs a full clone: a shallow one gives each file one version.
//
// Versions whose md5 isn't on R2 (a stage's output that was never pushed) get `missing: true`, which the `.dvc` page
// shows as unavailable; this checks every DVX-cache md5 (a few seconds), so the build needs the network.
//
// `-c`: also check that each file's current bytes are where the Worker will look (R2 by md5, or GitHub at a commit),
// at the size its `.dvc` says. `-a`: every version's. Exits nonzero naming the ones that aren't.
import { execFileSync } from 'node:child_process'
import { readFileSync, writeFileSync, existsSync } from 'node:fs'
import { dirname, join } from 'node:path'

const WWW = new URL('..', import.meta.url).pathname
const REPO = execFileSync('git', ['rev-parse', '--show-toplevel'], { cwd: WWW, encoding: 'utf8' }).trim()
const GITHUB = 'hudcostreets/path'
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
  const git = /^meta:\n(?:[ ].*\n)*?\s+git_tracked: true$/m.test(text)
  return {
    path: dir === '.' ? field('path') : `${dir}/${field('path')}`,
    md5,
    size: Number(field('size')),
    ...(git ? { git: true } : {}),
  }
}

/** One file's `.dvc` history (newest first, each `{ c, md5, size }` with `c` a commit index) as versions: runs of one
 *  md5, each at the run's oldest commit, which introduced those bytes. A → B → A is three versions. */
export function collapseVersions(history) {
  const out = []
  for (const { c, md5, size } of history) {
    const last = out.at(-1)
    if (last && last.md5 === md5) last.c = c
    else out.push({ c, md5, size })
  }
  return out
}

export const cacheUrl = md5 => `${CACHE}/files/md5/${md5.slice(0, 2)}/${md5.slice(2)}`
export const rawUrl = (sha, path) => `https://raw.githubusercontent.com/${GITHUB}/${sha}/${path}`

const git = (args, input) => execFileSync('git', args, { cwd: REPO, encoding: 'utf8', maxBuffer: 1 << 28, ...(input ? { input } : {}) })

/** `git log` of the `.dvc`s: `[{ sha, date, subject, paths }]`, newest first. */
function dvcLog() {
  return git(['log', '--format=%x00%H%x09%cI%x09%s', '--name-only', '--', ...DIRS.map(d => `${d}/*.dvc`)])
    .split('\0').filter(Boolean).map(chunk => {
      const [head, ...paths] = chunk.split('\n')
      const [sha, date, subject] = head.split('\t')
      return { sha, date, subject, paths: paths.filter(Boolean) }
    })
}

/** Each `<rev>:<path>`'s text, or `null` where it doesn't exist, via one `git cat-file --batch`. */
function catFiles(specs) {
  const buf = Buffer.from(execFileSync('git', ['cat-file', '--batch'], { cwd: REPO, input: specs.join('\n') + '\n', maxBuffer: 1 << 28 }))
  const out = []
  let i = 0
  for (const spec of specs) {
    const nl = buf.indexOf(10, i)
    const header = buf.toString('utf8', i, nl)
    i = nl + 1
    if (header.endsWith(' missing')) { out.push(null); continue }
    const size = Number(header.split(' ')[2])
    if (!Number.isFinite(size)) throw new Error(`git cat-file: ${spec}: ${header}`)
    out.push(buf.toString('utf8', i, i + size))
    i += size + 1
  }
  return out
}

export function buildManifest() {
  const dvcs = git(['ls-files', ...DIRS.map(d => `${d}/*.dvc`)]).split('\n').filter(Boolean)
  const current = dvcs
    .map(p => { const text = readFileSync(join(REPO, p), 'utf8'); const f = parseDvc(p, text); return f && { dvcPath: p, text, f } })
    .filter(Boolean)
  const tracked = new Set(current.map(x => x.dvcPath))

  const log = dvcLog()
  const specs = []
  const at = []  // [log index, dvc path], parallel to `specs`
  log.forEach(({ sha, paths }, li) => {
    for (const p of paths) if (tracked.has(p)) { specs.push(`${sha}:${p}`); at.push([li, p]) }
  })
  const texts = catFiles(specs)
  const history = new Map()  // dvc path → [{ c: log index, md5, size }], newest first
  texts.forEach((text, k) => {
    if (text === null) return  // deleted at that commit
    const [li, p] = at[k]
    let f
    try { f = parseDvc(p, text) } catch { return }  // an older layout of the file
    if (!f) return
    if (!history.has(p)) history.set(p, [])
    history.get(p).push({ c: li, md5: f.md5, size: f.size })
  })

  // Versions, with commits renumbered to the ones they use.
  const used = new Map()  // log index → commits index
  const files = current.map(({ dvcPath, text, f }) => {
    const versions = collapseVersions(history.get(dvcPath) ?? [])
    // An uncommitted change to the `.dvc` is a version with no commit.
    if (versions[0]?.md5 !== f.md5) versions.unshift({ md5: f.md5, size: f.size })
    return { ...f, dvc: text, versions }
  }).sort((a, b) => a.path.localeCompare(b.path))
  const indices = [...new Set(files.flatMap(f => f.versions.map(v => v.c)).filter(c => c !== undefined))].sort((a, b) => a - b)
  indices.forEach((li, ci) => used.set(li, ci))
  for (const f of files) for (const v of f.versions) if (v.c !== undefined) v.c = used.get(v.c)
  const commits = indices.map(li => ({ sha: log[li].sha, date: log[li].date, subject: log[li].subject }))
  return { repo: GITHUB, commits, files }
}

/** Where the Worker reads a version's bytes, or `null` for an uncommitted git-tracked one (it has no URL yet). */
function objectUrl(manifest, f, v) {
  if (!f.git) return cacheUrl(v.md5)
  return v.c === undefined ? null : rawUrl(manifest.commits[v.c].sha, f.path)
}

/** Runs `fn` on each of `items`, `n` at a time. */
async function pool(items, n, fn) {
  const queue = [...items]
  await Promise.all(Array.from({ length: n }, async () => {
    for (let x; (x = queue.shift());) await fn(x)
  }))
}

/** A 1-byte `GET` of `url`: its status, and the object's total size if it's there. */
async function probe(url, fetchFn) {
  const res = await fetchFn(url, { headers: { Range: 'bytes=0-0' } })
  await res.arrayBuffer()
  const total = res.status === 206 ? Number(/\/(\d+)$/.exec(res.headers.get('content-range') ?? '')?.[1]) : Number(res.headers.get('content-length'))
  return { status: res.status, ok: res.ok, total }
}

/** Sets `missing: true` on each DVX-cache version whose md5 isn't on R2. Git-tracked imports are read from GitHub, so
 *  aren't checked. Throws on any other answer: an error status, or an object of another size than its `.dvc` says. */
export async function markMissing(manifest, fetchFn = fetch) {
  const versions = manifest.files.filter(f => !f.git).flatMap(f => f.versions)
  const sizes = new Map(versions.map(v => [v.md5, v.size]))
  const missing = new Set()
  const errors = []
  await pool([...sizes.keys()], 8, async md5 => {
    const url = cacheUrl(md5)
    const { status, ok, total } = await probe(url, fetchFn)
    if (status === 404) missing.add(md5)
    else if (!ok) errors.push(`HTTP ${status}: ${url}`)
    else if (total !== sizes.get(md5)) errors.push(`${total} bytes, .dvc says ${sizes.get(md5)}: ${url}`)
  })
  if (errors.length) throw new Error(errors.sort().join('\n'))
  for (const v of versions) if (missing.has(v.md5)) v.missing = true
}

/** `[{ path, md5, url, problem }]` for each checked version that isn't at its URL at its `.dvc`'s size. */
async function check(manifest, all) {
  const targets = manifest.files.flatMap(f => (all ? f.versions : f.versions.slice(0, 1)).map(v => ({ f, v })))
  const out = []
  await pool(targets, 8, async ({ f, v }) => {
    const url = objectUrl(manifest, f, v)
    const at = v.c === undefined ? 'uncommitted' : manifest.commits[v.c].sha.slice(0, 7)
    const bad = problem => out.push({ path: f.path, at, md5: v.md5, problem })
    if (!url) return bad('git-tracked and uncommitted')
    const { status, ok, total } = await probe(url, fetch)
    if (status === 404) return bad(`missing: ${url}`)
    if (!ok) return bad(`HTTP ${status}: ${url}`)
    if (total !== v.size) bad(`${total} bytes, .dvc says ${v.size}: ${url}`)
  })
  return out.sort((a, b) => a.path.localeCompare(b.path) || a.at.localeCompare(b.at))
}

async function main() {
  const manifest = buildManifest()
  await markMissing(manifest)
  const json = JSON.stringify(manifest) + '\n'
  // Unchanged → untouched, so `wrangler dev`'s watcher doesn't rebuild for nothing.
  if (!existsSync(OUT) || readFileSync(OUT, 'utf8') !== json) writeFileSync(OUT, json)
  const versions = manifest.files.flatMap(f => f.versions)
  const nv = versions.length
  const nm = versions.filter(v => v.missing).length
  console.error(`${OUT}: ${manifest.files.length} files, ${nv} versions (${nm} not in the DVX cache), ${manifest.commits.length} commits, ${(json.length / 1024).toFixed(0)} KB`)

  const all = process.argv.includes('-a')
  if (all || process.argv.includes('-c')) {
    const bad = await check(manifest, all)
    for (const b of bad) console.error(`${b.path} @ ${b.at} (${b.md5}): ${b.problem}`)
    if (bad.length) process.exit(1)
    console.error(`all ${all ? nv : manifest.files.length} ${all ? 'versions' : 'files'} present`)
  }
}

if (import.meta.url === `file://${process.argv[1]}`) await main()
