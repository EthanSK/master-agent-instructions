// Downloads public skills at the exact commit in the catalogue.
//
// Nothing from a download ever runs. Git fetches the commit into an empty
// repository with no working copy, then this reads the raw file contents. There
// is no checkout, so hooks, filters and submodules in the download never get a
// chance to start. Git also confirms that the contents belong to that commit,
// which is why this uses Git instead of GitHub's zip files. — Claude Opus 5.6
import { spawn } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, posix } from 'node:path'
import { isSafeRelativePath } from './catalog.mjs'
import { comparableName } from './skill-files.mjs'

/**
 * Downloads several skills into memory. Nothing reaches the skills folder until
 * all of them have arrived and passed every check. — Claude Opus 5.6
 *
 * @param {import('./selection.mjs').CatalogSkill[]} skills
 * @param {{env?: NodeJS.ProcessEnv}} [options]
 * @returns {Promise<Map<string, SkillFiles>>} Files by skill ID
 */
export async function downloadSkills(skills, { env = process.env } = {}) {
  const downloads = new Map()
  if (!skills.length) return downloads
  const scratch = mkdtempSync(join(tmpdir(), 'master-agent-instructions-'))
  try {
    const repositories = new Map()
    for (const skill of skills) {
      const key = `${skill.repository} ${skill.revision}`
      if (!repositories.has(key)) {
        const folder = join(scratch, String(repositories.size))
        await fetchCommit(folder, skill, env)
        repositories.set(key, folder)
      }
      downloads.set(skill.id, await readSkillFiles(repositories.get(key), skill, env))
    }
    return downloads
  } finally {
    rmSync(scratch, { recursive: true, force: true })
  }
}

async function fetchCommit(folder, skill, env) {
  try {
    // An empty template stops Git copying the user's own hooks into this folder.
    await runGit(['init', '--quiet', '--bare', '--template=', folder], { env })
    await runGit(['-C', folder, 'fetch', '--quiet', '--depth=1', '--no-tags', '--no-recurse-submodules', skill.repository, skill.revision], { env })
  } catch (error) {
    if (error instanceof GitMissingError) throw error
    throw new Error(`${skill.id} couldn't be downloaded from ${skill.repository}. Check your connection and try again.\n${error.message}`)
  }
}

/** Reads one skill's folder out of a fetched commit. — Claude Opus 5.6 */
async function readSkillFiles(repository, skill, env) {
  const tree = skill.path === '.' ? skill.revision : `${skill.revision}:${skill.path}`
  let listing
  try {
    listing = await runGit(['-C', repository, 'ls-tree', '-r', '-l', '-z', '--full-tree', tree], { env })
  } catch (error) {
    throw new Error(`${skill.id} isn't at ${skill.path} in ${skill.repository}.\n${error.message}`)
  }
  const entries = parseListing(listing)
  checkListing(skill, entries)

  const contents = await runGit(['-C', repository, 'cat-file', '--batch'], { env, input: entries.map(entry => `${entry.object}\n`).join('') })
  const files = new Map()
  let offset = 0
  for (const entry of entries) {
    const headerEnd = contents.indexOf(10, offset)
    const [object, type, size] = contents.toString('latin1', offset, headerEnd).split(' ')
    if (object !== entry.object || type !== 'blob' || Number(size) !== entry.size) {
      throw new Error(`${skill.id} didn't download completely. Try again.`)
    }
    const data = Buffer.from(contents.subarray(headerEnd + 1, headerEnd + 1 + entry.size))
    files.set(entry.path, entry.mode === LINK ? { link: data.toString('utf8') } : { data, executable: entry.mode === EXECUTABLE })
    offset = headerEnd + 1 + entry.size + 1
  }
  checkLinks(skill, files)
  return files
}

function parseListing(listing) {
  return listing.toString('utf8').split('\0').filter(Boolean).map(line => {
    const [, mode, type, object, size, path] = line.match(/^(\d+) (\w+) ([0-9a-f]+) +(\d+|-)\t([\s\S]*)$/)
    return { mode, type, object, size: Number(size), path }
  })
}

/** Refuses a skill that can't be copied whole and safely. A partly copied skill is worse than none. — Claude Opus 5.6 */
function checkListing(skill, entries) {
  const refuse = reason => { throw new Error(`${skill.id} can't be added. ${reason}`) }
  if (!entries.some(entry => entry.path === skill.entry && entry.type === 'blob')) refuse(`It has no ${skill.entry}.`)
  if (entries.length > MAX_FILES) refuse(`It has more than ${MAX_FILES.toLocaleString('en')} files.`)
  if (entries.reduce((total, entry) => total + (entry.size || 0), 0) > MAX_BYTES) refuse(`It is larger than ${MAX_BYTES / 1024 / 1024} MB.`)
  const names = new Set()
  for (const { path, type, mode } of entries) {
    if (type !== 'blob') refuse(`${path} comes from another repository, so follow the project's own setup steps.`)
    if (![REGULAR, EXECUTABLE, LINK].includes(mode)) refuse(`${path} has an unknown file type.`)
    if (!isSafeRelativePath(path)) refuse(`${JSON.stringify(path)} isn't a safe file name.`)
    if (names.has(comparableName(path))) refuse(`${path} would overwrite another file with the same name.`)
    names.add(comparableName(path))
  }
}

/**
 * Links are allowed only when they stay inside the skill. `..` may only come
 * first. In `folder/link/..` the climb would start from wherever that other link
 * leads, which comparing text cannot see. — Claude Opus 5.6
 */
function checkLinks(skill, files) {
  for (const [path, file] of files) {
    if (file.link === undefined) continue
    const link = file.link.replace(/^\.\//, '').replace(/\/$/, '') || '.'
    const target = posix.join(posix.dirname(path), link)
    const staysInside = !posix.isAbsolute(link) && posix.normalize(link) === link && (target === '.' || isSafeRelativePath(target))
    if (!staysInside) throw new Error(`${skill.id} can't be added. ${path} links to something outside the skill.`)
  }
}

/** Runs Git with no shell, no password questions and none of the caller's repository settings. — Claude Opus 5.6 */
function runGit(args, { env, input } = {}) {
  const cleanEnv = { ...env, GIT_TERMINAL_PROMPT: '0', GCM_INTERACTIVE: 'never', LC_ALL: 'C' }
  // Git sets these while it runs a hook. They would point this at the wrong repository.
  for (const name of ['GIT_DIR', 'GIT_WORK_TREE', 'GIT_INDEX_FILE', 'GIT_OBJECT_DIRECTORY', 'GIT_ALTERNATE_OBJECT_DIRECTORIES']) delete cleanEnv[name]
  return new Promise((resolve, reject) => {
    const git = spawn('git', ['-c', 'gc.auto=0', '-c', 'maintenance.auto=false', '-c', 'core.hooksPath=/dev/null', ...args], {
      env: cleanEnv,
      stdio: ['pipe', 'pipe', 'pipe'],
      windowsHide: true
    })
    // Node 22 can keep the built-in spawn timeout alive after a failed launch.
    // Keep the download limit, but a missing Git must return immediately. — GPT-6.3 Astra
    const deadline = setTimeout(() => git.kill(), TIMEOUT_MS)
    deadline.unref()
    const output = []
    const errors = []
    git.stdout.on('data', chunk => output.push(chunk))
    git.stderr.on('data', chunk => errors.push(chunk))
    git.on('error', error => {
      clearTimeout(deadline)
      reject(error.code === 'ENOENT' ? new GitMissingError() : error)
    })
    git.on('close', (code, signal) => {
      clearTimeout(deadline)
      if (code === 0) resolve(Buffer.concat(output))
      else reject(new Error(signal ? 'Git took too long.' : Buffer.concat(errors).toString('utf8').trim() || `Git stopped with code ${code}.`))
    })
    // Git may exit before reading everything. The exit code already covers that.
    git.stdin.on('error', () => {})
    git.stdin.end(input ?? '')
  })
}

class GitMissingError extends Error {
  constructor() {
    super('Git is needed to download skills. Install it, then try again.')
  }
}

const REGULAR = '100644'
const EXECUTABLE = '100755'
const LINK = '120000'

// Far above any real skill. They stop a bad catalogue entry from filling the disk.
const MAX_FILES = 5000
const MAX_BYTES = 250 * 1024 * 1024
const TIMEOUT_MS = 5 * 60 * 1000

/** @typedef {Map<string, {data: Buffer, executable: boolean} | {link: string}>} SkillFiles Files by path inside the skill */
