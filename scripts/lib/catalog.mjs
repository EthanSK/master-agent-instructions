// Reads catalog.json and refuses anything the installer or website can't trust.
//
// catalog.json is the only list of public skills. The site, the commands and the
// examples are all built from it, so there is never a second list to update.
// scripts/refresh.mjs writes it. The values here end up as folder names, Git
// arguments and links, so each one is checked before anything uses it.
// — Claude Opus 5.6
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

/** Reads and checks the catalogue that came with this copy. — Claude Opus 5.6 */
export function readCatalog(file = CATALOG_FILE) {
  let data
  try {
    data = JSON.parse(readFileSync(file, 'utf8'))
  } catch (error) {
    throw new Error(error.code === 'ENOENT' ? `${file} is missing` : `${file} isn't valid JSON. ${error.message}`)
  }
  return checkCatalog(data)
}

/**
 * Returns the same catalogue when every entry is safe to use. Otherwise it lists
 * every problem at once. — Claude Opus 5.6
 *
 * @returns {{version: 1, skills: import('./selection.mjs').CatalogSkill[]}}
 */
export function checkCatalog(data) {
  if (data?.version !== 1 || !Array.isArray(data.skills)) {
    throw new Error('The catalogue needs "version": 1 and a list of skills')
  }
  const problems = []
  const ids = new Set()
  for (const [index, skill] of data.skills.entries()) {
    const label = typeof skill?.id === 'string' ? skill.id : `Skill ${index + 1}`
    for (const [field, isValid] of Object.entries(FIELD_CHECKS)) {
      if (!isValid(skill?.[field])) problems.push(`${label} has an invalid ${field}`)
    }
    if (ids.has(skill?.id)) problems.push(`${label} is listed twice`)
    ids.add(skill?.id)
  }
  for (const skill of data.skills) {
    for (const needed of Array.isArray(skill?.requires) ? skill.requires : []) {
      // Setup promises to add everything a skill needs, so each one must be installable.
      const match = data.skills.find(other => other?.id === needed)
      if (!match) problems.push(`${skill.id} needs ${needed}, which isn't in the catalogue`)
      else if (match.mode !== 'install') problems.push(`${skill.id} needs ${needed}, which has its own setup steps`)
    }
  }
  if (problems.length) throw new Error(`The catalogue has problems\n${problems.map(problem => `  ${problem}`).join('\n')}`)
  return data
}

/** True for a relative path that stays inside its folder on every operating system. — Claude Opus 5.6 */
export function isSafeRelativePath(path) {
  return typeof path === 'string' && path !== '' && !/[\0\\:]/.test(path) &&
    path.split('/').every(part => part !== '' && part !== '.' && part !== '..' && part.toLowerCase() !== '.git')
}

const isText = value => typeof value === 'string' && value.trim() !== ''
const isTextList = value => Array.isArray(value) && value.every(isText)

// Skill names become folder names, so they follow the same rule as refresh.mjs.
const FIELD_CHECKS = {
  id: value => typeof value === 'string' && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(value),
  name: value => typeof value === 'string' && /^[a-zA-Z0-9][a-zA-Z0-9._-]*$/.test(value),
  description: isText,
  repository: value => typeof value === 'string' && /^https:\/\/github\.com\/EthanSK\/[A-Za-z0-9][A-Za-z0-9._-]*$/.test(value),
  branch: value => typeof value === 'string' && /^[a-zA-Z0-9][a-zA-Z0-9._/-]*$/.test(value),
  revision: value => typeof value === 'string' && /^[0-9a-f]{40}$/.test(value),
  path: value => value === '.' || isSafeRelativePath(value),
  entry: value => value === 'SKILL.md' || value === 'skill.md',
  mode: value => value === 'install' || value === 'guide',
  requires: isTextList,
  platforms: isTextList,
  needs: isTextList
}

const CATALOG_FILE = fileURLToPath(new URL('../../catalog.json', import.meta.url))
