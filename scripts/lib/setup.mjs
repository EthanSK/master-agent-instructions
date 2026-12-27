// Plans and applies setup, additions, updates and removals.
//
// scripts/master.mjs calls these. Each change happens in two steps. The first
// checks names, needed skills, the operating system, existing skills and every
// downloaded file, and writes nothing. The second applies exactly the plan that
// was shown, and stops if anything on disk changed in between. That order is why
// a missing requirement or a bad download can never leave a half-finished setup.
// — Claude Opus 5.6
import { cpSync, readFileSync, lstatSync, mkdirSync, realpathSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { readSkillDetails } from './frontmatter.mjs'
import { downloadSkills } from './download.mjs'
import { findEntryFile, findLocalSkills } from './local-skills.mjs'
import { matchSkills } from './match.mjs'
import { MASTER_NAME, readMasterFiles } from './master-package.mjs'
import { listCodexRoots, showPath } from './places.mjs'
import { addToHistory, readRecord, saveRecord, withLock } from './record.mjs'
import { describePlatforms, findCatalogSkill, linkToSkill, selectSkills, worksOn } from './selection.mjs'
import { quoteForShell } from './setup-command.mjs'
import { compareSkillFiles, createSkillFolder, existsOrIsLink, findEdits, fingerprintAll, updateSkillFolder } from './skill-files.mjs'
import { applyStartup, planStartupOff, planStartupOn } from './startup.mjs'

/**
 * Checks a request from start to finish without writing to the Codex folder.
 * — Claude Opus 5.6
 *
 * @param {SetupRequest} request
 * @param {Map<string, import('./download.mjs').SkillFiles>} [downloads] Files from an earlier check of the same request
 * @returns {Promise<SetupPlan>}
 */
export async function planSetup(request, downloads = null) {
  const { places, catalog, platform = process.platform, env = process.env, revision } = request
  const record = readRecord(places.stateDir)
  const { chosenIds, selected, neededBy, problems } = chooseSkills(request, record)
  const plan = { request, problems, items: [], startup: null, downloads }
  if (problems.length) return plan

  const added = selected.filter(skill => skill.mode === 'install')
  for (const skill of added) {
    if (worksOn(skill, platform)) continue
    const parents = neededBy.get(skill.id)
    problems.push(`${skill.id} only works on ${describePlatforms(skill)}${parents ? `, and ${parents.join(' and ')} needs it` : ''}`)
  }
  if (problems.length) return plan

  if (request.includeMaster) {
    const old = 'master-agent-skill'
    if (listCodexRoots(places).some(root => existsOrIsLink(join(root.path, old))) ||
        (existsOrIsLink(places.startupFile) && readFileSync(places.startupFile, 'utf8').includes(old))) {
      problems.push('Previous installation found. Follow “Upgrading from version 1” in the README before setup.')
      return plan
    }
    const other = findOtherMaster(places)
    if (other) {
      problems.push(`Master Agent Instructions is already in ${other}. To use that copy, run setup again with --skills-dir ${quoteForShell(other)}`)
      return plan
    }
    plan.items.push(checkMaster(places, record, request.packageFolder))
  }

  const local = findLocalSkills(listCodexRoots(places)).skills
  const checked = added.map(skill => {
    // A reviewed commit belongs to the skill it was asked for, never to the skills that one needs.
    const reviewed = chosenIds.includes(skill.id) ? revision : undefined
    return { ...checkExisting(skill, reviewed, { places, record, local }), neededBy: neededBy.get(skill.id) ?? [] }
  })
  // An occupied directory is not proof that a required skill is available.
  // Leave incomplete checkouts alone and stop before writing startup or fetching anything.
  for (const item of [...plan.items, ...checked]) {
    if (!['present', 'current', 'here'].includes(item.kind) && !(item.kind === 'download' && item.previous)) continue
    const folder = item.at ?? item.folder
    try {
      const text = readFileSync(findEntryFile(folder), 'utf8')
      const { name } = readSkillDetails(text)
      if (!text.trim() || (name && name !== item.name)) throw new Error('different skill')
    } catch {
      problems.push(`${folder} already exists but has no readable entry for ${item.name}. Check the folder before running setup again.`)
    }
  }
  if (problems.length) return plan
  plan.downloads ??= await downloadSkills(checked.filter(item => item.kind === 'download').map(item => item.skill), { env })
  for (const item of checked) {
    plan.items.push(item.kind === 'download' ? compareDownload(item, plan.downloads.get(item.id)) : item)
  }

  for (const skill of selected.filter(skill => skill.mode === 'guide')) {
    plan.items.push({ kind: 'guide', id: skill.id, name: skill.name, needs: skill.needs, link: linkToSkill(skill).project })
  }

  const saved = record.startup[places.startupFile] ?? null
  if (request.startup === 'on') plan.startup = planStartupOn({ places, saved })
  if (request.startup === 'skip') {
    plan.startup = { action: 'leave', reason: 'skipped', file: places.startupFile, notes: [], saved: saved ?? { off: true, skillsDir: places.skillsDir } }
  }
  plan.changes = findPlanChanges(plan, record)
  return plan
}

/**
 * Applies a plan. Checks everything on disk once more after taking the lock.
 * — Claude Opus 5.6
 *
 * @param {SetupPlan} plan
 */
export async function applySetup(plan) {
  const { places } = plan.request
  if (plan.problems.length) throw new Error('A plan with problems must not be applied')
  await withLock(places.stateDir, async () => {
    const latest = await planSetup(plan.request, plan.downloads)
    if (describePlan(latest) !== describePlan(plan)) {
      throw new Error('Something changed while this was waiting, so nothing was written. Run the command again.')
    }
    const record = readRecord(places.stateDir)
    for (const item of latest.items) {
      if (item.kind === 'conflict') addToHistory(record, { action: 'left as is', skill: item.id, detail: item.changes.conflicts.join(', ') })
      if (!item.files) continue
      const { id, revision, listedRevision } = item
      const saved = { id, revision, listedRevision, files: fingerprintAll(item.files), changedAt: new Date().toISOString() }
      const before = record.skills[item.folder]
      // Saved first, so a crash between the two steps can't turn a new skill into
      // one that looks like the person's own and never updates again.
      record.skills[item.folder] = item.kind === 'add' ? saved : before
      if (item.kind === 'add') saveRecord(places.stateDir, record)
      try {
        if (item.kind === 'add') createSkillFolder(item.folder, item.files, places.stateDir)
        else updateSkillFolder(item.folder, item.files, item.changes)
      } catch (error) {
        if (before) record.skills[item.folder] = before
        else delete record.skills[item.folder]
        addToHistory(record, { action: 'failed', skill: item.id, detail: error.message })
        saveRecord(places.stateDir, record)
        throw error
      }
      record.skills[item.folder] = saved
      if (item.kind !== 'current') addToHistory(record, { action: item.kind === 'add' ? 'added' : 'updated', skill: item.id, detail: item.revision ?? '' })
      saveRecord(places.stateDir, record)
    }
    if (latest.startup) saveStartup(latest.startup, places, record)
  })
}

/**
 * Works out what `remove` would move away. Only skills added by setup can be
 * removed, because anything else belongs to the person. — Claude Opus 5.6
 *
 * @param {{places: SetupRequest['places'], catalog: SetupRequest['catalog'], wanted: string[]}} request
 */
export function planRemoval({ places, catalog, wanted }) {
  const record = readRecord(places.stateDir)
  const inThisFolder = Object.entries(record.skills).filter(([folder]) => folder === join(places.skillsDir, lastPart(folder)))
  const problems = []
  const items = []
  for (const given of wanted) {
    const match = inThisFolder.find(([folder, saved]) => saved.id === given || lastPart(folder) === given)
    if (!match) {
      problems.push(`${given} wasn't added by this tool, so it stays where it is`)
      continue
    }
    const [folder, saved] = match
    items.push({ kind: 'remove', id: saved.id, folder, exists: existsOrIsLink(folder), edits: findEdits(folder, saved.files) })
  }
  const leaving = new Set(items.map(item => item.id))
  for (const [, saved] of inThisFolder) {
    if (leaving.has(saved.id)) continue
    const needs = catalog.skills.find(skill => skill.id === saved.id)?.requires.filter(id => leaving.has(id)) ?? []
    if (needs.length) problems.push(`${saved.id} still needs ${needs.join(' and ')}. Remove ${saved.id} too, or keep both`)
  }
  const saved = record.startup[places.startupFile] ?? null
  const startup = leaving.has(MASTER_NAME) ? planStartupOff({ places, saved }) : null
  // Removing the skill isn't a decision about startup, so setting it up again starts fresh.
  if (startup && !saved?.off) startup.saved = null
  return { request: { places }, problems, items, startup }
}

/** Moves skills out of the skills folder. Nothing is deleted, so a mistake can be undone by moving them back. — Claude Opus 5.6 */
export async function applyRemoval(plan) {
  const { places } = plan.request
  if (plan.problems.length) throw new Error('A plan with problems must not be applied')
  const moved = []
  await withLock(places.stateDir, async () => {
    const record = readRecord(places.stateDir)
    if (plan.startup) saveStartup(plan.startup, places, record)
    for (const item of plan.items) {
      if (existsOrIsLink(item.folder)) {
        const destination = join(places.stateDir, 'removed', `${lastPart(item.folder)}-${timestamp()}`)
        mkdirSync(join(places.stateDir, 'removed'), { recursive: true, mode: 0o700 })
        moveFolder(item.folder, destination)
        moved.push({ id: item.id, from: item.folder, to: destination })
      }
      delete record.skills[item.folder]
      addToHistory(record, { action: 'removed', skill: item.id })
      saveRecord(places.stateDir, record)
    }
  })
  return moved
}

/** Turns the startup lines on or off by themselves. — Claude Opus 5.6 */
export async function changeStartup(plan, places) {
  const saved = readRecord(places.stateDir).startup[plan.file] ?? null
  if (['none', 'leave'].includes(plan.action) && JSON.stringify(plan.saved) === JSON.stringify(saved)) return
  await withLock(places.stateDir, async () => saveStartup(plan, places, readRecord(places.stateDir)))
}

/** Lists what setup has added, with edits and newer versions marked. — Claude Opus 5.6 */
export function listAdded({ places, catalog }) {
  const record = readRecord(places.stateDir)
  return Object.entries(record.skills).map(([folder, saved]) => {
    const latest = catalog.skills.find(skill => skill.id === saved.id)
    return {
      id: saved.id,
      folder,
      revision: saved.revision,
      missing: !existsOrIsLink(folder),
      edits: existsOrIsLink(folder) ? findEdits(folder, saved.files) : [],
      newer: Boolean(latest && saved.revision && !hasNothingNew(saved, latest))
    }
  })
}

/** Turns the names someone typed into skills, and explains any that don't work. — Claude Opus 5.6 */
function chooseSkills({ places, catalog, wanted, updateOnly }, record) {
  const problems = []
  const ids = []
  const recorded = Object.entries(record.skills)
    .filter(([folder, saved]) => folder === join(places.skillsDir, lastPart(folder)) && saved.id !== MASTER_NAME)
  const recordedIds = recorded.map(([, saved]) => saved.id)
  // Deleting a skill's folder is a choice, so updating everything doesn't bring it back.
  const addedIds = recorded.filter(([folder]) => existsOrIsLink(folder)).map(([, saved]) => saved.id)

  for (const given of updateOnly && !wanted.length ? addedIds : wanted) {
    if (given === MASTER_NAME) continue // Setup always handles this one itself.
    const { skill, sameName } = findCatalogSkill(catalog.skills, given)
    if (!skill) {
      if (updateOnly && !wanted.length) continue // Added once, gone from the catalogue since. It stays as it is.
      const close = sameName.length ? sameName : matchSkills(given, catalog.skills, { limit: 3 }).map(match => match.skill)
      problems.push(close.length
        ? `${given} ${sameName.length ? 'could mean' : "isn't in the catalogue. Closest names are"} ${close.map(other => other.id).join(', ')}`
        : `${given} isn't in the catalogue`)
    } else if (updateOnly && !addedIds.includes(skill.id)) {
      problems.push(recordedIds.includes(skill.id)
        ? `${skill.id} is no longer in the skills folder. Use add to bring it back`
        : `${skill.id} wasn't added by this tool, so it can't be updated by it`)
    } else ids.push(skill.id)
  }
  return { ...selectSkills(catalog.skills, ids), chosenIds: ids, problems }
}

/**
 * Decides what to do about one skill before anything is downloaded. `reviewed` is
 * a commit the person approved in place of the one in the catalogue.
 * — Claude Opus 5.6
 */
function checkExisting(listed, reviewed, { places, record, local }) {
  const skill = { ...listed, revision: reviewed ?? listed.revision }
  const folder = join(places.skillsDir, skill.name)
  const item = { id: skill.id, name: skill.name, folder, revision: skill.revision, listedRevision: listed.revision, skill }
  const saved = record.skills[folder]
  if (existsOrIsLink(folder)) {
    const isOurs = saved?.id === skill.id && lstatSync(folder).isDirectory()
    if (!isOurs) return { ...item, kind: 'present', at: folder }
    if (reviewed ? saved.revision === reviewed : hasNothingNew(saved, listed)) {
      return { ...item, kind: 'current', edits: findEdits(folder, saved.files) }
    }
    return { ...item, kind: 'download', previous: saved.files }
  }
  const already = local.find(other => other.name === skill.name)
  if (already) return { ...item, kind: 'present', at: already.folder }
  return { ...item, kind: 'download', previous: null }
}

/**
 * True until the catalogue names a commit it didn't name last time. Someone can
 * approve a newer commit before the catalogue has it. The commit listed then is
 * the older one, so updating to it would undo what they approved.
 * — Claude Opus 5.6
 */
function hasNothingNew(saved, listed) {
  return [saved.revision, saved.listedRevision].includes(listed.revision)
}

/** Compares a finished download with what's on disk. — Claude Opus 5.6 */
function compareDownload(item, files) {
  // Nothing was downloaded for this when the plan was made, so `applySetup` sees a different plan and stops.
  if (!files) return item
  if (!item.previous) return { ...item, kind: 'add', files }
  const changes = compareSkillFiles(item.folder, files, item.previous)
  if (changes.conflicts.length) return { ...item, kind: 'conflict', changes }
  return { ...item, kind: changes.write.length || changes.remove.length ? 'update' : 'current', files, changes, edits: changes.kept }
}

/**
 * Sorts a plan into three cases. `files` changes something people can see, so it
 * needs a yes. `record` only updates setup's own notes, such as a newer commit
 * with the same files. `nothing` leaves no trace at all. — Claude Opus 5.6
 *
 * @returns {'files' | 'record' | 'nothing'}
 */
function findPlanChanges({ items, startup }, record) {
  if (items.some(item => item.kind === 'add' || item.kind === 'update')) return 'files'
  if (startup && !['none', 'leave'].includes(startup.action)) return 'files'
  const isNew = (value, saved) => JSON.stringify(value) !== JSON.stringify(saved)
  const hasNewFacts = items.some(item => item.files && (
    isNew(fingerprintAll(item.files), record.skills[item.folder].files) || isNew(item.revision, record.skills[item.folder].revision)
  ))
  return hasNewFacts || (startup && isNew(startup.saved, record.startup[startup.file] ?? null)) ? 'record' : 'nothing'
}

/**
 * Finds this skill in another folder that Codex reads, such as ~/.agents/skills.
 * Adding a second copy would list it twice, and only one of them would get updates.
 * — Claude Opus 5.6
 */
function findOtherMaster(places) {
  if (existsOrIsLink(join(places.skillsDir, MASTER_NAME))) return ''
  const root = listCodexRoots(places).find(({ path }) => existsOrIsLink(join(path, MASTER_NAME)))
  return root ? showPath(root.path, places.home) : ''
}

/** Handles this skill's own files, which come from the download that is running. — Claude Opus 5.6 */
function checkMaster(places, record, packageFolder) {
  const folder = join(places.skillsDir, MASTER_NAME)
  const item = { id: MASTER_NAME, name: MASTER_NAME, folder, revision: null, neededBy: [] }
  if (existsOrIsLink(folder)) {
    // Someone cloned straight into the skills folder, linked it there, or is
    // running the installed copy. It's already in place.
    if (realPath(folder) === realPath(packageFolder)) return { ...item, kind: 'here' }
    const saved = record.skills[folder]
    if (!saved || !lstatSync(folder).isDirectory()) return { ...item, kind: 'present', at: folder }
    return compareDownload({ ...item, previous: saved.files }, readMasterFiles(packageFolder))
  }
  return { ...item, kind: 'add', files: readMasterFiles(packageFolder) }
}

function saveStartup(startup, places, record) {
  applyStartup(startup)
  if (startup.edited) {
    const kept = join(places.stateDir, 'removed', `startup-lines-${timestamp()}.md`)
    mkdirSync(join(places.stateDir, 'removed'), { recursive: true, mode: 0o700 })
    writeFileSync(kept, `${startup.edited}\n`, { mode: 0o600 })
    startup.keptAt = kept
  }
  if (startup.action !== 'none' && startup.action !== 'leave') addToHistory(record, { action: `startup ${startup.saved?.block ? 'on' : 'off'}` })
  if (startup.saved) record.startup[startup.file] = startup.saved
  else delete record.startup[startup.file]
  saveRecord(places.stateDir, record)
}

/** Reduces a plan to the parts that decide what gets written, for comparing two of them. — Claude Opus 5.6 */
function describePlan({ problems, items, startup }) {
  return JSON.stringify([
    problems,
    items.map(({ kind, id, folder, revision, changes }) => [kind, id, folder, revision, changes]),
    startup && [startup.action, startup.file, startup.before, startup.text]
  ])
}

function moveFolder(from, to) {
  try {
    renameSync(from, to)
  } catch (error) {
    if (error.code !== 'EXDEV') throw error
    cpSync(from, to, { recursive: true, verbatimSymlinks: true, errorOnExist: true, force: false })
    rmSync(from, { recursive: true })
  }
}

function realPath(path) {
  try {
    return realpathSync.native(path)
  } catch {
    return path
  }
}

function lastPart(folder) {
  return folder.split(/[\\/]/).at(-1)
}

function timestamp() {
  return new Date().toISOString().replace(/\D/g, '').slice(0, 17)
}

/**
 * @typedef {object} SetupRequest
 * @property {ReturnType<typeof import('./places.mjs').choosePlaces>} places
 * @property {{skills: import('./selection.mjs').CatalogSkill[]}} catalog
 * @property {string[]} wanted Names as typed
 * @property {boolean} [includeMaster] True for `setup`
 * @property {boolean} [updateOnly] True for `update`
 * @property {'on' | 'skip' | undefined} [startup]
 * @property {string} packageFolder Folder this copy of Master Agent Instructions runs from
 * @property {string} [revision] A reviewed commit to use instead of the catalogue's
 * @property {string} [platform]
 * @property {NodeJS.ProcessEnv} [env]
 */

/**
 * What each kind of item means:
 * - `add`: a new folder
 * - `update`: files change in a folder setup added
 * - `current`: already has these files
 * - `conflict`: edited here and changed upstream, so it's left alone
 * - `present`: a skill with this name was already here, so it's left alone
 * - `here`: Master Agent Instructions already runs from the skills folder
 * - `guide`: the project has its own setup steps
 * — Claude Opus 5.6
 *
 * @typedef {object} SetupPlan
 * @property {SetupRequest} request
 * @property {string[]} problems Anything here stops the whole setup
 * @property {object[]} items
 * @property {'files' | 'record' | 'nothing'} changes See `findPlanChanges`
 * @property {import('./startup.mjs').StartupPlan | null} startup
 * @property {Map<string, import('./download.mjs').SkillFiles> | null} downloads
 */
