// Lists the files that make up Master Agent Instructions once it is set up.
//
// The repository also holds the website, the preview server and the tests. None
// of those help an agent, so setup copies only the files named here. The licence
// asks for its terms to travel with every copy, so both licence files are in the
// list. — Claude Opus 5.6
import { readdirSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'
import { readSkillFile } from './skill-files.mjs'

/**
 * Reads the skill's own files from the folder this copy runs from.
 * — Claude Opus 5.6
 *
 * @returns {import('./download.mjs').SkillFiles}
 */
export function readMasterFiles(packageFolder) {
  const files = new Map()
  for (const path of MASTER_FILES) {
    const details = statSync(join(packageFolder, path), { throwIfNoEntry: false })
    if (!details) throw new Error(`This download is missing ${path}. Download it again, then run setup.`)
    const paths = details.isDirectory()
      ? readdirSync(join(packageFolder, path), { recursive: true, withFileTypes: true })
        .filter(entry => entry.isFile() && !entry.name.startsWith('.'))
        .map(entry => relative(packageFolder, join(entry.parentPath, entry.name)).replaceAll('\\', '/'))
      : [path]
    for (const file of paths) files.set(file, readSkillFile(join(packageFolder, file)))
  }
  return files
}

export const MASTER_NAME = 'master-agent-instructions'

export const MASTER_FILES = [
  'SKILL.md',
  'catalog.json',
  'references',
  'scripts/master.mjs',
  'scripts/lib',
  // The weekly update check. See references/public-updates.md.
  'scripts/skill-update-state.py',
  'skill-update.json',
  'LICENSE',
  'LICENSING.md'
]
