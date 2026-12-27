// Finds the skills already on this computer and who owns each one.
//
// This is what lets one skill point to all the others. Ethan first considered
// moving shared instructions into one place. He chose a separate skill that
// references the others so every instruction can stay where it was, with one
// original to edit. So this file only ever reads and reports real locations.
//
// The list is rebuilt for every question and never saved. Reading a few hundred
// small files takes a moment, a saved copy would go stale, and there is no index
// of someone's private skills left on disk to leak. — Claude Opus 5.6
import { createHash } from 'node:crypto'
import { readFileSync, readdirSync, realpathSync, statSync } from 'node:fs'
import { basename, dirname, join } from 'node:path'
import { readSkillDetails } from './frontmatter.mjs'
import { isInside } from './places.mjs'

/**
 * Reads every skill folder once and returns one entry per real skill file.
 * Links to the same file become `alsoAt` on that entry. — Claude Opus 5.6
 *
 * @param {{path: string, source: string, project?: string, entryOnly?: boolean}[]} roots Most
 *   preferred first. `entryOnly` reads that folder's own skill file and nothing below it.
 * @returns {{skills: LocalSkill[], notes: string[]}}
 */
export function findLocalSkills(roots) {
  const byRealFile = new Map()
  const visitedFolders = new Set()
  const notes = []

  for (const root of roots) walk(root.path, { root, depth: 0, insideSkill: false })

  const skills = [...byRealFile.values()]
  markBundledSkills(skills)
  markRepeatedNames(skills)
  return { skills, notes }

  function walk(folder, { root, depth, insideSkill }) {
    const realFolder = resolveLink(folder)
    if (!realFolder) {
      // A missing skills folder is normal. A broken link beside real skills is worth fixing.
      if (depth > 0 && !insideSkill) notes.push(`${folder} is a link to something that no longer exists`)
      return
    }
    let entries
    try {
      if (!statSync(realFolder).isDirectory()) return
      entries = readdirSync(realFolder, { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : 1))
    } catch (error) {
      notes.push(`${folder} could not be read (${error.code})`)
      return
    }

    const entry = pickEntryFile(entries)
    if (entry) addSkill(join(folder, entry), folder, root)
    // Two links can lead here, and a link can lead back up. Each folder is opened once.
    if (root.entryOnly || visitedFolders.has(realFolder)) return
    visitedFolders.add(realFolder)
    if (depth >= MAX_DEPTH) return

    for (const child of entries) {
      if (!child.isDirectory() && !child.isSymbolicLink()) continue
      if (isSkippedFolder(child.name, insideSkill || Boolean(entry))) continue
      walk(join(folder, child.name), { root, depth: depth + 1, insideSkill: insideSkill || Boolean(entry) })
    }
  }

  function addSkill(file, folder, {source, project}) {
    const realFile = resolveLink(file)
    if (!realFile) {
      notes.push(`${file} is a link to something that no longer exists`)
      return
    }
    const known = byRealFile.get(realFile)
    if (known) {
      if (file !== known.foundAt && !known.alsoAt.includes(file)) known.alsoAt.push(file)
      return
    }
    try {
      const text = readFileSync(realFile, 'utf8')
      const details = readSkillDetails(text)
      byRealFile.set(realFile, {
        name: details.name || basename(folder),
        description: details.description,
        file: realFile,
        folder: dirname(realFile),
        source,
        project: project ?? null,
        foundAt: file,
        alsoAt: [],
        insideSkill: null,
        sameName: [],
        fingerprint: createHash('sha256').update(text).digest('hex')
      })
    } catch (error) {
      notes.push(`${file} could not be read (${error.code})`)
    }
  }
}

/**
 * Names the skill that a bundled skill belongs to. This compares real folders,
 * because a link can reach one skill through another that doesn't own it.
 * — Claude Opus 5.6
 */
function markBundledSkills(skills) {
  for (const skill of skills) {
    const owners = skills.filter(other => other !== skill && isInside(other.folder, skill.folder))
    owners.sort((a, b) => b.folder.length - a.folder.length)
    skill.insideSkill = owners[0]?.name ?? null
  }
}

/** Reports separate files that share a name, so an agent never follows an old copy unknowingly. — Claude Opus 5.6 */
function markRepeatedNames(skills) {
  const byName = new Map()
  for (const skill of skills) byName.set(skill.name, [...(byName.get(skill.name) ?? []), skill])
  for (const copies of byName.values()) {
    for (const skill of copies) {
      skill.sameName = copies
        .filter(other => other !== skill)
        .map(other => ({ file: other.file, identical: other.fingerprint === skill.fingerprint }))
    }
  }
}

/** Finds a folder's own skill file by the same rule. Someone's copy can use a different letter case from the catalogue. — Claude Opus 5.6 */
export function findEntryFile(folder) {
  const entry = pickEntryFile(readdirSync(folder, { withFileTypes: true }))
  if (!entry) throw new Error(`${folder} has no SKILL.md`)
  return join(folder, entry)
}

/** Prefers SKILL.md and accepts skill.md, reporting the name actually on disk. — Claude Opus 5.6 */
function pickEntryFile(entries) {
  const names = entries.filter(entry => !entry.isDirectory()).map(entry => entry.name)
  return ['SKILL.md', 'skill.md'].find(name => names.includes(name)) ?? names.find(name => /^skill\.md$/i.test(name))
}

/**
 * Leaves out folders that hold tools, history or sample files. Inside a skill,
 * a SKILL.md under tests or templates is an example, not something to follow.
 * — Claude Opus 5.6
 */
function isSkippedFolder(name, insideSkill) {
  if (name === '.system') return false // Codex keeps its built-in skills here.
  if (name.startsWith('.') || name === 'node_modules' || name === '__pycache__' || name === 'venv') return true
  return insideSkill && SAMPLE_FOLDERS.has(name.toLowerCase())
}

function resolveLink(path) {
  try {
    // The native version also returns the real letter case, so ~/Skills and
    // ~/skills count as one folder on a Mac.
    return realpathSync.native(path)
  } catch {
    return null
  }
}

// Deep enough for skills bundled inside other skills, shallow enough to stay quick.
const MAX_DEPTH = 7

const SAMPLE_FOLDERS = new Set(['test', 'tests', 'fixture', 'fixtures', 'example', 'examples', 'template', 'templates', 'vendor', 'dist', 'build', 'coverage'])

/**
 * @typedef {object} LocalSkill
 * @property {string} name
 * @property {string} description
 * @property {string} file Real path of the skill file, after following links
 * @property {string} folder Folder that relative links in the skill start from
 * @property {string} source Which kind of folder it was found in
 * @property {string} foundAt Path before following links
 * @property {string[]} alsoAt Other links to the same file
 * @property {string | null} insideSkill Name of the skill whose folder contains this one
 * @property {{file: string, identical: boolean}[]} sameName Separate files using the same name
 * @property {string} fingerprint SHA-256 of the skill file
 */
