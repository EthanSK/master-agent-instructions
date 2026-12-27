// Stands in for Git, so the installer can be tested without a network.
//
// sandbox.mjs puts a `git` command in front of this file. It answers the four
// calls that scripts/lib/download.mjs makes, using files the test published. Any
// other call fails, so a new or changed Git command can't slip into the
// installer without someone noticing. git-download.test.mjs checks the same four
// calls against real Git. — Claude Opus 5.6
import { createHash } from 'node:crypto'
import { appendFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const args = process.argv.slice(2)
appendFileSync(process.env.FAKE_GIT_LOG, `${JSON.stringify(args)}\n`)

const SAFETY = ['-c', 'gc.auto=0', '-c', 'maintenance.auto=false', '-c', 'core.hooksPath=/dev/null']
if (JSON.stringify(args.splice(0, SAFETY.length)) !== JSON.stringify(SAFETY)) stop('missing safety settings')

const folder = args[0] === '-C' ? args.splice(0, 2)[1] : null
const [command, ...rest] = args
const CALLS = {
  'init --quiet --bare --template=': createRepository,
  'fetch --quiet --depth=1 --no-tags --no-recurse-submodules': fetchCommit,
  'ls-tree -r -l -z --full-tree': listFiles,
  'cat-file --batch': readFiles
}
const flags = rest.filter(arg => arg.startsWith('-'))
const values = rest.filter(arg => !arg.startsWith('-'))
const call = CALLS[[command, ...flags].join(' ')]
if (!call) stop(`unexpected call: ${[command, ...rest].join(' ')}`)
call(...values)

function createRepository(path) {
  mkdirSync(path, { recursive: true })
}

function fetchCommit(repository, revision) {
  const published = JSON.parse(readFileSync(process.env.FAKE_GIT_PUBLISHED, 'utf8'))
  const files = published[`${repository} ${revision}`]
  if (!files) stop(`repository '${repository}' has no commit ${revision}`)
  writeFileSync(join(folder, 'commit.json'), JSON.stringify({ revision, files }))
}

/** Prints the same layout as Git: mode, type, object, padded size, tab, path, with a zero byte after each. — Claude Opus 5.6 */
function listFiles(tree) {
  const [revision, path = ''] = tree.split(':')
  const commit = readCommit()
  const prefix = path && `${path}/`
  const inside = Object.entries(commit.files).filter(([file]) => file.startsWith(prefix)).sort(([a], [b]) => (a < b ? -1 : 1))
  if (commit.revision !== revision || !inside.length) stop(`Not a valid object name ${tree}`)
  process.stdout.write(inside.map(([file, entry]) => {
    const size = entry.type === 'blob' ? Buffer.from(entry.data, 'base64').length : '-'
    return `${entry.mode} ${entry.type} ${identify(entry)} ${String(size).padStart(7)}\t${file.slice(prefix.length)}\0`
  }).join(''))
}

function readFiles() {
  const byObject = new Map(Object.values(readCommit().files).map(entry => [identify(entry), Buffer.from(entry.data, 'base64')]))
  const wanted = readFileSync(0, 'utf8').split('\n').filter(Boolean)
  process.stdout.write(Buffer.concat(wanted.flatMap(object => {
    const data = byObject.get(object)
    if (!data) return [Buffer.from(`${object} missing\n`)]
    return [Buffer.from(`${object} blob ${data.length}\n`), data, Buffer.from('\n')]
  })))
}

function readCommit() {
  return JSON.parse(readFileSync(join(folder, 'commit.json'), 'utf8'))
}

function identify(entry) {
  return createHash('sha1').update(entry.data).digest('hex')
}

function stop(reason) {
  process.stderr.write(`fatal: ${reason}\n`)
  process.exit(128)
}
