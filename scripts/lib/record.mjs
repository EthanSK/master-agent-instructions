// Remembers what setup added to this computer, so it never touches anything else.
//
// installs.json holds a fingerprint of every file setup wrote. Comparing it with
// the files on disk shows which ones someone has edited since. A skill with no
// entry here belongs to the person, and setup leaves it alone.
//
// The file contains local paths, so it lives in the Codex folder and never in
// this repository, the website or the skill's own folder. — Claude Opus 5.6
import { mkdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

/**
 * @param {string} stateDir
 * @returns {InstallRecord} An empty record when nothing has been added yet
 */
export function readRecord(stateDir) {
  const file = join(stateDir, RECORD_NAME)
  let text
  try {
    text = readFileSync(file, 'utf8')
  } catch (error) {
    if (error.code === 'ENOENT' || error.code === 'ENOTDIR') return { version: 1, skills: {}, startup: {}, history: [] }
    throw error
  }
  try {
    const record = JSON.parse(text)
    if (record.version !== 1 || ![record.skills, record.startup].every(part => part && typeof part === 'object')) throw new Error('unknown format')
    return { history: [], ...record }
  } catch {
    // Starting again without asking would lose the only proof of which files are safe to update.
    throw new Error(`${file} can't be read, so nothing was changed. Rename it to start a new record. Skills already added will then count as yours and stay as they are.`)
  }
}

/** Saves the record in one step, so a crash leaves either the old one or the new one. — Claude Opus 5.6 */
export function saveRecord(stateDir, record) {
  mkdirSync(stateDir, { recursive: true, mode: 0o700 })
  const file = join(stateDir, RECORD_NAME)
  const temporary = `${file}.${process.pid}`
  writeFileSync(temporary, `${JSON.stringify(record, null, 2)}\n`, { mode: 0o600 })
  renameSync(temporary, file)
}

/**
 * Finds the instructions file that goes with a skills folder. Someone can set up
 * Codex and another agent from one place, and each has its own file.
 * — Claude Opus 5.6
 */
export function findStartupFile(record, places) {
  const [file] = Object.entries(record.startup).find(([, saved]) => saved.skillsDir === places.skillsDir) ?? []
  return file ?? places.startupFile
}

/** Keeps a short history of what happened, enough to explain a surprise later. — Claude Opus 5.6 */
export function addToHistory(record, event) {
  record.history = [...record.history, { at: new Date().toISOString(), ...event }].slice(-HISTORY_LENGTH)
}

/** Stops two setups from writing at once. A lock left by a crash is cleared. — Claude Opus 5.6 */
export async function withLock(stateDir, work) {
  mkdirSync(stateDir, { recursive: true, mode: 0o700 })
  const lock = join(stateDir, 'lock')
  try {
    mkdirSync(lock)
  } catch (error) {
    if (error.code !== 'EEXIST') throw error
    if (isLockInUse(lock)) throw new Error('Another setup is running. Wait for it to finish, then try again.')
    rmSync(lock, { recursive: true, force: true })
    mkdirSync(lock)
  }
  try {
    writeFileSync(join(lock, 'pid'), String(process.pid))
    return await work()
  } finally {
    rmSync(lock, { recursive: true, force: true })
  }
}

function isLockInUse(lock) {
  let pid = 0
  try {
    pid = Number(readFileSync(join(lock, 'pid'), 'utf8'))
  } catch {}
  // Another setup may have made the folder a moment ago and not written its ID yet.
  if (!pid) return Date.now() - statSync(lock).mtimeMs < 10_000
  try {
    process.kill(pid, 0)
    return true
  } catch (error) {
    // EPERM means the process exists and belongs to someone else.
    return error.code === 'EPERM'
  }
}

const RECORD_NAME = 'installs.json'
const HISTORY_LENGTH = 100

/**
 * @typedef {object} InstallRecord
 * @property {1} version
 * @property {Record<string, InstalledSkill>} skills By full folder path, so one Codex folder can use several skills folders
 * @property {Record<string, SavedStartup>} startup By full path of the instructions file
 * @property {{at: string, action: string, skill?: string, detail?: string}[]} history
 */

/**
 * The lines setup added to one file, or the person's choice to leave it alone.
 * — Claude Opus 5.6
 *
 * @typedef {{off: true, skillsDir: string} | {block: string, before: string, createdFile: boolean, skillsDir: string}} SavedStartup
 */

/**
 * @typedef {object} InstalledSkill
 * @property {string} id Catalogue ID, or `master-agent-instructions`
 * @property {string | null} revision Commit the files came from. Null for Master Agent Instructions, which is copied from its download
 * @property {string} [listedRevision] Commit in the catalogue at the time. It differs when someone approved another one
 * @property {Record<string, string>} files Fingerprint of each file as setup wrote it
 * @property {string} changedAt
 */
