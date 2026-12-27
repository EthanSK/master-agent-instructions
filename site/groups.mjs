// Sorts the catalogue into the groups on the board.
//
// Everything comes from catalog.json, so a new skill or project appears after the
// next build with no change here. Skills that one command can add come first,
// because those are the ones a visitor can use straight away. — Claude Opus 5.6

/**
 * @param {import('../scripts/lib/selection.mjs').CatalogSkill[]} skills
 * @returns {{id: string, name: string, isProject: boolean, skills: (import('../scripts/lib/selection.mjs').CatalogSkill & {label: string})[]}[]}
 */
export function groupSkills(skills) {
  const ready = skills.filter(skill => skill.mode === 'install')
  const byProject = Map.groupBy(skills.filter(skill => skill.mode !== 'install'), projectOf)
  const projects = [...byProject].filter(([, inProject]) => inProject.length > 1)
    .sort(([a, inA], [b, inB]) => inB.length - inA.length || compareText(a.toLowerCase(), b.toLowerCase()))
  const alone = [...byProject.values()].filter(inProject => inProject.length === 1).flat()
  return [
    { id: 'ready', name: 'Ready to Add', isProject: false, skills: ready },
    ...projects.map(([name, inProject]) => ({ id: `project-${name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`, name, isProject: true, skills: inProject })),
    { id: 'other', name: 'Other Projects', isProject: false, skills: alone }
  ].filter(group => group.skills.length).map(group => ({ ...group, skills: addLabels(group) }))
}

export function projectOf(skill) {
  return skill.repository.split('/').at(-1)
}

/** Leaves out the part of each name that the project heading already says. — Claude Opus 5.6 */
function addLabels({ name, isProject, skills }) {
  const shared = isProject ? [`${name.toLowerCase()}-`, findSharedStart(skills.map(skill => skill.id))].filter(Boolean) : []
  return skills.map(skill => {
    const start = shared.find(prefix => skill.id.startsWith(prefix) && skill.id.length > prefix.length)
    return { ...skill, label: start ? skill.id.slice(start.length) : skill.id }
  })
}

/** Finds the whole words every name starts with. `agent-bridge` and `agent-bridge-openclaw` share `agent-bridge-`. — Claude Opus 5.6 */
function findSharedStart(ids) {
  const words = ids.map(id => id.split('-'))
  let length = 0
  while (words.every(parts => parts[length] !== undefined && parts[length] === words[0][length])) length++
  return length ? `${words[0].slice(0, length).join('-')}-` : ''
}

function compareText(a, b) {
  return a < b ? -1 : a > b ? 1 : 0
}
