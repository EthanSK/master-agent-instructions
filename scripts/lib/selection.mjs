// Works out which catalogue skills a choice really means, and where they run.
//
// The installer and the website share these rules, so the setup command built on
// the page always asks for something the installer accepts. Nothing here may
// import a Node module. — Claude Opus 5.6

/**
 * Expands a choice to include every skill it needs. Needed skills come first,
 * and `neededBy` records why each one was added. — Claude Opus 5.6
 *
 * @param {CatalogSkill[]} skills
 * @param {string[]} chosenIds
 * @returns {{selected: CatalogSkill[], neededBy: Map<string, string[]>, unknown: string[]}}
 */
export function selectSkills(skills, chosenIds) {
  const byId = new Map(skills.map(skill => [skill.id, skill]))
  const selected = new Map()
  const neededBy = new Map()
  const unknown = []

  const visit = (id, parent) => {
    const skill = byId.get(id)
    if (!skill) {
      if (!unknown.includes(id)) unknown.push(id)
      return
    }
    if (parent && !chosenIds.includes(id)) {
      const parents = neededBy.get(id) ?? []
      if (!parents.includes(parent)) neededBy.set(id, [...parents, parent])
    }
    // Marked before its needs are read, so two skills that need each other still finish.
    if (selected.has(id)) return
    selected.set(id, null)
    for (const needed of skill.requires) visit(needed, id)
    selected.delete(id)
    selected.set(id, skill)
  }

  for (const id of chosenIds) visit(id)
  return { selected: [...selected.values()], neededBy, unknown }
}

/** Finds skills by ID, or by name when only one skill has that name. — Claude Opus 5.6 */
export function findCatalogSkill(skills, idOrName) {
  const exact = skills.find(skill => skill.id === idOrName)
  if (exact) return { skill: exact, sameName: [] }
  const sameName = skills.filter(skill => skill.name === idOrName)
  return sameName.length === 1 ? { skill: sameName[0], sameName: [] } : { skill: undefined, sameName }
}

/** An empty platform list means the skill runs anywhere. — Claude Opus 5.6 */
export function worksOn(skill, platform) {
  return skill.platforms.length === 0 || skill.platforms.includes(platform)
}

/** Names the computers a skill runs on, for example “macOS or Linux”. — Claude Opus 5.6 */
export function describePlatforms(skill) {
  const names = skill.platforms.map(platform => PLATFORM_NAMES[platform] ?? platform)
  return names.length > 1 ? `${names.slice(0, -1).join(', ')} or ${names.at(-1)}` : names[0] ?? ''
}

/**
 * Links to the exact version in the catalogue. A branch link could show
 * different instructions from the ones the catalogue describes. — Claude Opus 5.6
 */
export function linkToSkill(skill) {
  const folder = skill.path === '.' ? '' : `/${skill.path.split('/').map(encodeURIComponent).join('/')}`
  return {
    project: `${skill.repository}/tree/${skill.revision}`,
    file: `${skill.repository}/blob/${skill.revision}${folder}/${encodeURIComponent(skill.entry)}`
  }
}

export const PLATFORM_NAMES = { darwin: 'macOS', linux: 'Linux', win32: 'Windows' }

/**
 * One entry in catalog.json. — Claude Opus 5.6
 *
 * @typedef {object} CatalogSkill
 * @property {string} id Unique, and what people type
 * @property {string} name The skill's own name, which can repeat across projects
 * @property {string} description
 * @property {string} repository
 * @property {string} branch
 * @property {string} revision Exact commit
 * @property {string} path Folder inside the repository, or “.”
 * @property {string} entry `SKILL.md` or `skill.md`
 * @property {'install' | 'guide'} mode `guide` means the project has its own setup steps
 * @property {string[]} requires IDs of other catalogue skills
 * @property {string[]} platforms Node platform names, empty for any
 * @property {string[]} needs Written for people
 */
