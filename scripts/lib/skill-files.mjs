// Compares and writes the files of one skill folder without losing anyone's edits.
//
// Every file has up to three versions: the one setup wrote, the one on disk now
// and the new one. A file is replaced only when the one on disk is exactly what
// setup wrote. If both the person and the new version changed a file, the whole
// skill is left alone, because half an update can be worse than an old skill.
//
// Overwriting and keeping a copy of the edits was the simpler choice. It was
// rejected because an agent reads these files as instructions, so a customised
// rule would silently stop working. — Claude Opus 5.6
import { createHash } from 'node:crypto'
import {
  chmodSync, cpSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, readlinkSync, renameSync, rmSync, rmdirSync,
  symlinkSync, unlinkSync, writeFileSync
} from 'node:fs'
import { dirname, join, posix, relative } from 'node:path'

/**
 * Works out what an update would do. Reads only. — Claude Opus 5.6
 *
 * @param {string} folder The skill's folder on disk
 * @param {import('./download.mjs').SkillFiles} files The new version
 * @param {Record<string, string>} previous Fingerprints of what setup wrote last time
 * @returns {FileChanges}
 */
export function compareSkillFiles(folder, files, previous) {
  const changes = { write: [], remove: [], kept: [], conflicts: [] }
  const removedPaths = Object.keys(previous).filter(path => !files.has(path))

  for (const path of removedPaths) {
    const now = readFingerprint(folder, path)
    if (now === MISSING) continue
    if (isSameFile(now, previous[path])) changes.remove.push(path)
    else changes.kept.push(path)
  }
  const goingAway = new Set(changes.remove)
  const oldNames = new Map(removedPaths.map(path => [comparableName(path), path]))

  for (const [path, file] of files) {
    const next = fingerprint(file)
    const before = previous[path]
    // When skill.md becomes SKILL.md, a Mac or Windows finds the old file under the new
    // name. It would look up to date, then disappear when the old name is removed.
    const oldName = oldNames.get(comparableName(path))
    let now = readFingerprint(folder, path, goingAway)
    // Different spellings can also name separate files on a case-sensitive disk.
    // Only disregard the entry we are actually removing. — GPT-6.3 Astra
    if (goingAway.has(oldName) && now !== BLOCKED && now !== MISSING) {
      const a = lstatSync(join(folder, oldName), { bigint: true })
      const b = lstatSync(join(folder, path), { bigint: true })
      if (a.dev === b.dev && a.ino === b.ino) now = MISSING
    }
    if (isSameFile(now, next)) continue
    if (now === MISSING) {
      // A file the person deleted stays deleted. A file that is new here gets added.
      if (before || (oldName && !goingAway.has(oldName) && !changes.kept.includes(oldName))) changes.kept.push(path)
      else if (changes.kept.includes(oldName)) changes.conflicts.push(path)
      else changes.write.push(path)
    } else if (before && isSameFile(now, before)) {
      changes.write.push(path)
    } else if (before && isSameFile(next, before)) {
      changes.kept.push(path)
    } else if (contentOf(now) !== contentOf(next)) {
      changes.conflicts.push(path)
    }
  }
  for (const list of Object.values(changes)) list.sort()
  return changes
}

/** Puts a new skill in place in one step, so an agent never sees half of it. — Claude Opus 5.6 */
export function createSkillFolder(folder, files, stateDir) {
  mkdirSync(stateDir, { recursive: true, mode: 0o700 })
  mkdirSync(dirname(folder), { recursive: true })
  const staging = mkdtempSync(join(stateDir, 'staging-'))
  try {
    const staged = join(staging, 'skill')
    mkdirSync(staged)
    // Links come last, so nothing can be written through one.
    const inOrder = [...files].sort(([, a], [, b]) => Number('link' in a) - Number('link' in b))
    for (const [path, file] of inOrder) writeSkillFile(join(staged, path), file)
    if (existsOrIsLink(folder)) throw new Error(`${folder} appeared while this was running. Nothing was replaced.`)
    try {
      renameSync(staged, folder)
    } catch (error) {
      if (error.code !== 'EXDEV') throw error
      // The skills folder is on another disk, where a rename can't reach. Copy beside it first.
      const temporary = mkdtempSync(join(dirname(folder), '.incoming-'))
      const beside = join(temporary, 'skill')
      try {
        cpSync(staged, beside, { recursive: true, verbatimSymlinks: true, errorOnExist: true, force: false })
        renameSync(beside, folder)
      } finally {
        rmSync(temporary, { recursive: true, force: true })
      }
    }
  } finally {
    rmSync(staging, { recursive: true, force: true })
  }
}

/**
 * Applies changes from `compareSkillFiles`. If anything fails, every file goes
 * back to how it was. A crash is safe too: files that already match the new
 * version are accepted next time, so running it again finishes the job.
 * — Claude Opus 5.6
 *
 * @param {string} folder
 * @param {import('./download.mjs').SkillFiles} files
 * @param {FileChanges} changes
 */
export function updateSkillFolder(folder, files, changes) {
  if (changes.conflicts.length) throw new Error('An update with conflicts must not be applied')
  const undo = []
  try {
    for (const path of changes.remove) {
      const target = join(folder, path)
      const original = readSkillFile(target)
      unlinkSync(target)
      undo.push(() => writeSkillFile(target, original))
      removeEmptyParents(folder, path)
    }
    for (const path of changes.write) {
      const target = join(folder, path)
      const original = existsOrIsLink(target) ? readSkillFile(target) : null
      writeSkillFile(target, files.get(path))
      undo.push(() => {
        if (original) writeSkillFile(target, original)
        else unlinkSync(target)
      })
    }
  } catch (error) {
    for (const step of undo.reverse()) step()
    throw error
  }
}

/** Lists files in a skill folder that no longer match what setup wrote. — Claude Opus 5.6 */
export function findEdits(folder, previous) {
  return Object.keys(previous).filter(path => !isSameFile(readFingerprint(folder, path), previous[path])).sort()
}

/** Fingerprints a whole skill for the record. — Claude Opus 5.6 */
export function fingerprintAll(files) {
  return Object.fromEntries([...files].map(([path, file]) => [path, fingerprint(file)]).sort(([a], [b]) => (a < b ? -1 : 1)))
}

/** Reads one file or link from disk in the same form a download uses. — Claude Opus 5.6 */
export function readSkillFile(path) {
  const details = lstatSync(path)
  if (details.isSymbolicLink()) return { link: readlinkSync(path) }
  return { data: readFileSync(path), executable: Boolean(details.mode & 0o100) }
}

/** Two paths that give the same result here are usually one file on a Mac or Windows, like README.md and readme.md. — Claude Opus 5.6 */
export function comparableName(path) {
  return path.normalize('NFC').toLowerCase()
}

export function existsOrIsLink(path) {
  return existsSync(path) || Boolean(lstatSync(path, { throwIfNoEntry: false }))
}

function fingerprint(file) {
  if (file.link !== undefined) return `link:${file.link}`
  return createHash('sha256').update(file.data).digest('hex') + (file.executable ? '+x' : '')
}

/**
 * Fingerprints a file on disk. Anything that isn't a plain file or link inside
 * real folders comes back as BLOCKED, so an update never writes through a link
 * someone put there. — Claude Opus 5.6
 */
function readFingerprint(folder, path, goingAway = new Set()) {
  const parents = posix.dirname(path) === '.' ? [] : posix.dirname(path).split('/')
  for (let depth = 1; depth <= parents.length; depth++) {
    const parent = parents.slice(0, depth).join('/')
    const details = lstatSync(join(folder, parent), { throwIfNoEntry: false })
    // A file can become a folder in the new version once the file itself is removed.
    if (!details || goingAway.has(parent)) return MISSING
    if (!details.isDirectory()) return BLOCKED
  }
  const target = join(folder, path)
  const details = lstatSync(target, { throwIfNoEntry: false })
  if (!details) return MISSING
  if (details.isFile() || details.isSymbolicLink()) return fingerprint(readSkillFile(target))
  // A folder can become a file too, once everything in the folder is removed.
  const inside = details.isDirectory() ? listFiles(target).map(file => `${path}/${file}`) : []
  return inside.length && inside.every(file => goingAway.has(file)) ? MISSING : BLOCKED
}

function listFiles(folder) {
  return readdirSync(folder, { recursive: true, withFileTypes: true })
    .filter(entry => !entry.isDirectory())
    .map(entry => relative(folder, join(entry.parentPath, entry.name)).replaceAll('\\', '/'))
}

function isSameFile(a, b) {
  // Windows has no executable setting, so it always looks changed there.
  return a === b || (process.platform === 'win32' && contentOf(a) === contentOf(b))
}

function contentOf(value) {
  return value?.replace(/\+x$/, '')
}

function writeSkillFile(target, file) {
  mkdirSync(dirname(target), { recursive: true })
  // Allocate a fresh path so stale files and local notes are never used for staging.
  const staging = mkdtempSync(join(dirname(target), '.incoming-'))
  const temporary = join(staging, 'file')
  try {
    if (file.link !== undefined) symlinkSync(file.link, temporary)
    else {
      writeFileSync(temporary, file.data)
      chmodSync(temporary, file.executable ? 0o755 : 0o644)
    }
    renameSync(temporary, target)
  } finally {
    rmSync(staging, { recursive: true, force: true })
  }
}

function removeEmptyParents(folder, path) {
  for (let parent = posix.dirname(path); parent !== '.'; parent = posix.dirname(parent)) {
    try {
      rmdirSync(join(folder, parent))
    } catch {
      return // Something is still in it, so it stays.
    }
  }
}

const MISSING = 'missing'
const BLOCKED = 'blocked'

/**
 * @typedef {object} FileChanges
 * @property {string[]} write New or changed files that are safe to write
 * @property {string[]} remove Files the new version dropped and nobody edited
 * @property {string[]} kept Files the person edited or deleted, which stay that way
 * @property {string[]} conflicts Files changed by both, which stop the update
 */
