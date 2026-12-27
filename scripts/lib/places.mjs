// Knows where Master Agent Instructions reads and writes on this computer.
//
// Every command in scripts/master.mjs starts here. Codex keeps everything in one
// folder that CODEX_HOME can move, so paths follow that folder instead of
// assuming ~/.codex. Someone with a work and a personal Codex folder can set up
// each one separately. — Claude Opus 5.6
import { existsSync, realpathSync } from 'node:fs'
import { homedir } from 'node:os'
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from 'node:path'
import { readRecord } from './record.mjs'
import { workspaceRoots } from './workspaces.mjs'

/**
 * Picks the folders for this run. An option wins. Next, a copy that setup
 * installed works on the Codex folder it was installed in. Then CODEX_HOME, then
 * ~/.codex. — Claude Opus 5.6
 *
 * @param {{codexHome?: string, skillsDir?: string, startupFile?: string, packageFolder?: string, env?: NodeJS.ProcessEnv, home?: string, cwd?: string}} [options]
 */
export function choosePlaces({ codexHome, skillsDir, startupFile, packageFolder, env = process.env, home = homedir(), cwd = process.cwd() } = {}) {
  const fullPath = path => resolve(cwd, expandHome(path, home))
  const chosenHome = fullPath(codexHome || findSetupHome(packageFolder) || env.CODEX_HOME || join(home, '.codex'))
  // Kept apart from the skill's own folder. Updating or removing the skill must
  // not lose the record that protects people's edits.
  const stateDir = stateFor(chosenHome)
  // A copy installed for another agent keeps adding skills beside itself.
  const installedAt = findInstalledFolder(stateDir, packageFolder)
  return {
    home,
    cwd,
    codexHome: chosenHome,
    skillsDir: skillsDir ? fullPath(skillsDir) : installedAt ? dirname(installedAt) : join(chosenHome, 'skills'),
    startupFile: startupFile ? fullPath(startupFile) : join(chosenHome, 'AGENTS.md'),
    stateDir
  }
}

/**
 * Lists every folder that can hold skills, most specific first. When two copies
 * of a skill exist, the earlier folder is the one to use. — Claude Opus 5.6
 */
export function listSkillRoots(places, extraRoots = []) {
  const roots = []
  const realHome = followLinks(places.home)
  for (const folder of listProjectFolders(places.cwd)) {
    // The same folder names in someone's home hold their personal skills, listed below.
    if (followLinks(folder) === realHome) continue
    for (const agent of ['.agents', '.codex', '.claude']) {
      roots.push({ path: join(folder, agent, 'skills'), source: 'This project' })
    }
  }
  const personal = [
    { path: join(places.codexHome, 'skills'), source: 'Codex' },
    { path: join(places.home, '.agents', 'skills'), source: 'Shared agent skills' },
    { path: join(places.home, '.claude', 'skills'), source: 'Claude Code' }
  ]
  // The folder this copy adds skills to comes first, for whichever agent that is.
  const own = personal.find(root => root.path === places.skillsDir) ?? { path: places.skillsDir, source: 'Skills folder' }
  roots.push(own, ...personal.filter(root => root !== own))
  if (process.platform !== 'win32') roots.push({ path: '/etc/codex/skills', source: 'This computer' })
  for (const path of extraRoots) {
    roots.push({ path: resolve(places.cwd, expandHome(path, places.home)), source: 'Extra folder' })
  }
  return [...roots, ...readPrivateRoots(places)]
}

/**
 * Lists the personal folders where a skill is already available to Codex, so
 * setup never adds a second copy. Project folders don't count, because their
 * skills only work inside that project. — Claude Opus 5.6
 */
export function listCodexRoots(places) {
  const codexFolders = [join(places.codexHome, 'skills'), join(places.home, '.agents', 'skills'), '/etc/codex/skills']
  // Someone setting up another agent picked a folder Codex doesn't read. Only that folder matters then.
  const folders = codexFolders.includes(places.skillsDir) ? codexFolders : [places.skillsDir]
  return folders.map(path => ({ path, source: 'Codex' }))
}

/** Shows a path the way people write it, with ~ for their home folder. — Claude Opus 5.6 */
export function showPath(path, home) {
  if (path === home) return '~'
  return isInside(home, path) ? `~/${relative(home, path).split(sep).join('/')}` : path
}

/** True when `path` is somewhere below `folder`. — Claude Opus 5.6 */
export function isInside(folder, path) {
  const steps = relative(folder, path)
  return steps !== '' && steps !== '..' && !steps.startsWith(`..${sep}`) && !isAbsolute(steps)
}

/**
 * Finds the Codex folder an installed copy belongs to by checking that folder's
 * own record. Paths are compared after following links, because Codex folders are
 * often linked to another disk. — Claude Opus 5.6
 */
function findSetupHome(packageFolder) {
  if (!packageFolder) return ''
  const installedAt = findInstalledFolder(stateFor(dirname(dirname(followLinks(packageFolder)))), packageFolder)
  return installedAt && basename(dirname(installedAt)) === 'skills' ? dirname(dirname(installedAt)) : ''
}

/** Finds the folder setup recorded for the copy that is running now. — Claude Opus 5.6 */
function findInstalledFolder(stateDir, packageFolder) {
  if (!packageFolder) return ''
  const realFolder = followLinks(packageFolder)
  try {
    return Object.keys(readRecord(stateDir).skills).find(folder => followLinks(folder) === realFolder) ?? ''
  } catch {
    // Finding skills still works with a damaged record. Commands that write report it themselves.
    return ''
  }
}

/** Reads the person's own list of extra folders, and names that file when something in it is wrong. — Claude Opus 5.6 */
function readPrivateRoots(places) {
  try {
    return workspaceRoots(places)
  } catch (error) {
    throw new Error(`${showPath(join(places.stateDir, 'roots.json'), places.home)} needs a fix. ${error.message}`)
  }
}

function followLinks(path) {
  try {
    return realpathSync.native(path)
  } catch {
    return path
  }
}

/** Expands ~ for paths that arrive in quotes, where the shell leaves it alone. — Claude Opus 5.6 */
function expandHome(path, home) {
  return path === '~' ? home : /^~[\\/]/.test(path) ? join(home, path.slice(2)) : path
}

/** Goes from the current folder up to its repository, the same range Codex uses for project skills. — Claude Opus 5.6 */
function listProjectFolders(cwd) {
  const folders = []
  for (let folder = cwd; ; folder = dirname(folder)) {
    folders.push(folder)
    if (existsSync(join(folder, '.git'))) return folders
    // Without a repository, only the current folder counts as the project.
    if (dirname(folder) === folder) return [cwd]
  }
}

// The folder in a Codex folder that holds the private record and removed skills.
// A pre-rename record protects edited skills, custom paths and the startup opt-out.
function stateFor(home) {
  const current = join(home, 'master-agent-instructions')
  const legacy = join(home, 'master-agent-skill')
  return !existsSync(current) && existsSync(legacy) ? legacy : current
}
