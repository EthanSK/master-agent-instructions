// Writes what the command line shows people.
//
// cli.mjs prints these. The website build calls `reportFind` too, so its example
// is the tool's real output and changes with it. Plans are written so someone can
// see exactly what will happen before they say yes. — Claude Opus 5.6
import { dirname, join } from 'node:path'
import { showPath } from './places.mjs'
import { linkToSkill } from './selection.mjs'

/**
 * Shows the skills that fit a request, with the file to open for each one.
 * — Claude Opus 5.6
 *
 * @param {{request: string, installed: {skill: import('./local-skills.mjs').LocalSkill}[], available: {skill: import('./selection.mjs').CatalogSkill}[], home: string, addCommand: string, width?: number}} results
 */
export function reportFind({ request, installed, otherProjects = [], available, home, addCommand, width = 80 }) {
  const lines = [installed.length
    ? `${count(installed.length, 'installed skill')} ${installed.length === 1 ? 'fits' : 'fit'} “${request}”`
    : `No installed skills found for “${request}”`]

  for (const { skill } of installed) {
    lines.push('', skill.insideSkill ? `${skill.name} (part of ${skill.insideSkill})` : skill.name)
    if (skill.description) lines.push(...wrap(shorten(skill.description), width, '  '))
    lines.push(`  ${showPath(skill.file, home)}`)
    const different = skill.sameName.filter(other => !other.identical)
    if (different.length) lines.push(`  Another version is at ${different.map(other => showPath(other.file, home)).join(', ')}`)
  }

  if (otherProjects.length) {
    lines.push('', 'In other projects')
    for (const { skill } of otherProjects) lines.push(`  ${skill.name}   ${showPath(skill.file, home)}`)
  }
  if (available.length) {
    lines.push('', 'Public skills you could add')
    for (const { skill } of available) {
      lines.push(...wrap(`${skill.id}. ${shorten(skill.description)}`, width, '  '))
      lines.push(skill.mode === 'install' ? `    ${addCommand} ${skill.id}` : `    ${linkToSkill(skill).project}`)
    }
  }
  return lines.join('\n')
}

/** Lists every local skill by where it was found. — Claude Opus 5.6 */
export function reportList({ skills, notes, home }) {
  if (!skills.length) return 'No skills yet'
  const lines = [`${count(skills.length, 'skill')} on this computer`]
  const longest = Math.max(...skills.map(skill => skill.name.length))
  for (const source of new Set(skills.map(skill => skill.source))) {
    lines.push('', source)
    for (const skill of skills.filter(other => other.source === source).sort((a, b) => (a.name < b.name ? -1 : 1))) {
      lines.push(`  ${skill.name.padEnd(longest)}  ${showPath(skill.folder, home)}`)
    }
  }
  const repeated = [...new Set(skills.filter(skill => skill.sameName.some(other => !other.identical)).map(skill => skill.name))]
  if (repeated.length) lines.push('', `More than one version of ${repeated.join(', ')}`)
  if (notes.length) lines.push('', 'Needs a look', ...notes.map(note => `  ${note}`))
  return lines.join('\n')
}

/** Lists public skills, with anything already here marked. — Claude Opus 5.6 */
export function reportCatalog({ skills, isInstalled, width = 80 }) {
  if (!skills.length) return 'No public skills found'
  const lines = []
  const add = (title, group) => {
    if (!group.length) return
    lines.push(...(lines.length ? [''] : []), title)
    for (const skill of group) {
      lines.push('', `  ${skill.id}${isInstalled(skill) ? ' (installed)' : ''}`)
      lines.push(...wrap(skill.description, width, '    '))
      if (skill.mode === 'guide') lines.push(`    ${linkToSkill(skill).project}`)
    }
  }
  // The website uses the same names for these two groups.
  add('Ready to add', skills.filter(skill => skill.mode === 'install'))
  add('With their own setup', skills.filter(skill => skill.mode === 'guide'))
  return lines.join('\n')
}

/** Numbers the skills someone can pick during setup. — Claude Opus 5.6 */
export function reportChoices(skills, width = 80) {
  return ['Skills you can add', ...skills.flatMap((skill, index) => [
    '', `  ${index + 1}. ${skill.id}`, ...wrap(skill.description, width, '     ')
  ])].join('\n')
}

/**
 * Explains a setup plan before anything is written. — Claude Opus 5.6
 *
 * @param {import('./setup.mjs').SetupPlan} plan
 */
export function reportPlan(plan) {
  const { places } = plan.request
  const show = path => showPath(path, places.home)
  if (plan.problems.length) return ['Nothing was changed', ...plan.problems.map(problem => `  ${problem}`)].join('\n')

  const lines = []
  const add = (title, rows) => {
    if (rows.length) lines.push(...(lines.length ? [''] : []), title, ...rows.map(row => `  ${row}`))
  }
  const of = kind => plan.items.filter(item => item.kind === kind)

  add('Will be added', of('add').map(item => `${show(item.folder)}${item.neededBy.length ? `, needed by ${item.neededBy.join(' and ')}` : ''}`))
  add('Will be updated', of('update').map(item => {
    const changed = item.changes.write.length + item.changes.remove.length
    const kept = item.changes.kept.length
    return `${item.id}, ${count(changed, 'file')}${kept ? `. ${count(kept, 'file')} you changed ${kept === 1 ? 'stays' : 'stay'} as ${kept === 1 ? 'it is' : 'they are'}` : ''}`
  }))
  add('Already up to date', [
    ...of('here').map(item => item.id),
    ...of('current').map(item => `${item.id}${item.edits?.length ? ', with your changes' : ''}`)
  ])
  add('Left as is', [
    ...of('present').map(item => `${item.id} is already at ${show(item.at)}`),
    ...of('conflict').flatMap(item => [
      `${item.id}. You and the new version both changed ${item.changes.conflicts.join(', ')}`,
      '  To use the new version, remove the skill and add it again. Your folder will be kept'
    ])
  ])
  add('With their own setup', of('guide').flatMap(item => [`${item.id}. ${item.needs.join('. ')}`, `  ${item.link}`]))
  add('What these need', [...of('add'), ...of('update')].filter(item => item.skill?.needs.length).map(item => `${item.id}. ${item.skill.needs.join(', ')}`))
  if (plan.startup) add('Every chat', [reportStartup(plan.startup, places), ...plan.startup.notes])
  return lines.join('\n')
}

/** Explains what happens to the startup lines. — Claude Opus 5.6 */
export function reportStartup(startup, places) {
  const file = showPath(startup.file, places.home)
  if (startup.action === 'add') return startup.exists ? `A few lines will be added to the end of ${file}` : `${file} will be created with a few lines`
  const kept = startup.edited ? '. Your version of them will be kept' : ''
  if (startup.action === 'update') return startup.saved?.block ? `The added lines in ${file} will be updated` : `The added lines will be removed from ${file}${kept}`
  if (startup.action === 'delete') return `${file} will be removed, because it only had the added lines${kept}`
  return {
    'already on': `${file} already has the lines`,
    'already off': `${file} doesn't have the lines`,
    'turned off': `Startup is off. Turn it on with startup on`,
    skipped: `${file} will be left alone`,
    mentioned: `${file} already mentions master-agent-instructions, so it will be left as is`,
    edited: `You changed the added lines in ${file}, so they will be left as they are`,
    damaged: `One of the markers around the added lines in ${file} is missing, so it will be left as is`,
    unreadable: `${file} isn't plain text, so it will be left as is`
  }[startup.reason]
}

/** Explains a removal before anything moves. — Claude Opus 5.6 */
export function reportRemoval(plan) {
  const { places } = plan.request
  if (plan.problems.length) return ['Nothing was changed', ...plan.problems.map(problem => `  ${problem}`)].join('\n')
  const lines = [`Will be moved to ${showPath(join(places.stateDir, 'removed'), places.home)}`]
  for (const item of plan.items) {
    lines.push(`  ${item.id}${item.exists ? '' : ' is already gone'}${item.exists && item.edits.length ? ', with your changes' : ''}`)
  }
  if (plan.startup) lines.push('', 'Every chat', `  ${reportStartup(plan.startup, places)}`)
  return lines.join('\n')
}

/** Shows where everything is and what setup has added. — Claude Opus 5.6 */
export function reportStatus({ places, startup, added, localCount, packageFolder }) {
  const show = path => showPath(path, places.home)
  const lines = [
    `Codex folder   ${show(places.codexHome)}`,
    `Skills folder  ${show(places.skillsDir)}`,
    `Running from   ${show(packageFolder)}`,
    `Every chat     ${reportStartupState(startup, show)}`,
    `Skills found   ${localCount}`
  ]
  if (added.length) lines.push('', 'Added with this tool')
  for (const skill of added) {
    const isHere = dirname(skill.folder) === places.skillsDir
    const facts = [
      !isHere && `in ${show(dirname(skill.folder))}`,
      skill.missing && 'no longer in the skills folder',
      skill.edits.length && `${count(skill.edits.length, 'file')} changed by you`,
      skill.newer && 'newer version available'
    ].filter(Boolean)
    lines.push(`  ${skill.id}${facts.length ? `, ${facts.join(', ')}` : ''}`)
  }
  return lines.join('\n')
}

/** Reads the state from what `startup on` would have to do. — Claude Opus 5.6 */
function reportStartupState({ action, reason, file }, show) {
  if (action === 'update' || reason === 'already on') return 'On'
  if (reason === 'edited') return 'On, with your changes'
  if (reason === 'mentioned') return `Set up by hand in ${show(file)}`
  if (reason === 'damaged' || reason === 'unreadable') return `Needs a look in ${show(file)}`
  return 'Off'
}

export function count(number, noun) {
  return `${number} ${noun}${number === 1 ? '' : 's'}`
}

/** Keeps long descriptions to a readable length without cutting a word. — Claude Opus 5.6 */
function shorten(text, longest = 220) {
  return text.length <= longest ? text : `${text.slice(0, text.lastIndexOf(' ', longest)).replace(/[\s,.;:]+$/, '')}…`
}

function wrap(text, width, indent) {
  const lines = []
  let line = indent
  for (const word of text.split(' ')) {
    if (line !== indent && line.length + 1 + word.length > width) {
      lines.push(line)
      line = indent
    }
    line += line === indent ? word : ` ${word}`
  }
  return [...lines, line]
}
