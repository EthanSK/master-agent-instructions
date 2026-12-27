// Runs the commands behind scripts/master.mjs.
//
// Finding skills only reads. Commands that change files show the full plan first
// and wait for a yes. When nobody can answer, such as when an agent runs this,
// they stop after the plan unless --yes was given, so an agent has to show its
// person the plan before anything changes. — Claude Opus 5.6
import { once } from 'node:events'
import { createInterface } from 'node:readline/promises'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import { readCatalog } from './catalog.mjs'
import { findLocalSkills } from './local-skills.mjs'
import { MASTER_NAME } from './master-package.mjs'
import { communicationNames } from './workspaces.mjs'
import { matchSkills } from './match.mjs'
import { choosePlaces, listCodexRoots, listSkillRoots, showPath } from './places.mjs'
import { findStartupFile, readRecord } from './record.mjs'
import { reportCatalog, reportChoices, reportFind, reportList, reportPlan, reportRemoval, reportStartup, reportStatus } from './report.mjs'
import { worksOn } from './selection.mjs'
import { applyRemoval, applySetup, changeStartup, listAdded, planRemoval, planSetup } from './setup.mjs'
import { quoteForShell } from './setup-command.mjs'
import { planStartupOff, planStartupOn } from './startup.mjs'

/**
 * Runs one command and returns its exit code: 0 for success, 1 when something
 * stopped it, 2 for a command that doesn't make sense. — Claude Opus 5.6
 */
export async function runCli(args) {
  let command, names, options
  try {
    const parsed = parseArgs({ args, options: OPTIONS, allowPositionals: true })
    options = parsed.values
    ;[command, ...names] = parsed.positionals
  } catch (error) {
    return fail(`${error.message}\n\n${HELP}`, 2)
  }
  if (options.help || !command) return print(HELP)
  if (!Object.hasOwn(COMMANDS, command)) return fail(`There's no ${command} command\n\n${HELP}`, 2)
  // Ignoring an option could change something its author meant to leave alone.
  const unused = Object.keys(options).find(option => ![...SHARED_OPTIONS, ...COMMANDS[command].options].includes(option))
  if (unused) return fail(`--${unused} doesn't work with ${command}`, 2)

  try {
    const packageFolder = fileURLToPath(new URL('../../', import.meta.url)).replace(/[\\/]$/, '')
    const chosen = { codexHome: options['codex-home'], skillsDir: options['skills-dir'], startupFile: options['startup-file'], packageFolder }
    let places = choosePlaces(chosen)
    // Turning startup off has to look in the file it was turned on in.
    if (COMMANDS[command].usesRecord && !chosen.startupFile) places = { ...places, startupFile: findStartupFile(readRecord(places.stateDir), places) }
    return await COMMANDS[command].run({ names, options, places, packageFolder, catalog: readCatalog() })
  } catch (error) {
    return fail(error.message)
  }
}

function communicationSkills(places, catalog, extra) {
  const names = communicationNames(places, catalog)
  const { skills, notes } = findLocalSkills(listSkillRoots(places, extra))
  return { skills: skills.filter(skill => names.has(skill.name)), notes: notes.filter(note => [...names].some(name => note.includes('/' + name + ' '))) }
}

const COMMANDS = {
  find: { run: find, options: ['look-in', 'limit', 'json'] },
  list: { run: list, options: ['look-in', 'json'] },
  catalog: { run: showCatalog, options: ['limit', 'json'] },
  setup: {
    run: context => change(context, { includeMaster: true, startup: context.options['no-startup'] ? 'skip' : 'on' }),
    options: ['no-startup', 'startup-file', 'dry-run', 'yes'],
    usesRecord: true
  },
  add: { run: context => change(context, { needsNames: true }), options: ['dry-run', 'yes'], usesRecord: true },
  update: {
    run: context => change(context, { updateOnly: true, revision: context.options.revision }),
    options: ['revision', 'dry-run', 'yes'],
    usesRecord: true
  },
  remove: { run: remove, options: ['startup-file', 'dry-run', 'yes'], usesRecord: true },
  startup: { run: startup, options: ['startup-file', 'dry-run', 'yes'], usesRecord: true },
  status: { run: status, options: ['startup-file', 'json'], usesRecord: true }
}

/** Answers the question this whole skill exists for: which skill fits this request? — Claude Opus 5.6 */
async function find({ names, options, places, packageFolder, catalog }) {
  const request = names.join(' ').trim()
  if (!request) return fail('Say what you want to do, for example: find "make replies easier to scan"', 2)
  const { skills } = communicationSkills(places, catalog, options['look-in'])
  const others = skills.filter(skill => skill.name !== MASTER_NAME)
  // A match from another checkout is a reference, never a global instruction.
  const limit = readLimit(options, 5)
  const installed = matchSkills(request, others.filter(skill => !skill.project), { limit })
  const otherProjects = matchSkills(request, others.filter(skill => skill.project), { limit })
  const localNames = new Set(others.map(skill => skill.name))
  const available = matchSkills(request, catalog.skills.filter(skill => !localNames.has(skill.name)), { limit: 3 })
  if (options.json) {
    return printJson({
      request,
      installed: installed.map(({ skill, words }) => ({ ...describeLocal(skill), matched: words })),
      otherProjects: otherProjects.map(({ skill, words }) => ({ ...describeLocal(skill), matched: words })),
      available: available.map(({ skill, words }) => ({ ...skill, matched: words }))
    })
  }
  return print(reportFind({ request, installed, otherProjects, available, home: places.home, addCommand: `${showCommand(packageFolder, places)} add` }))
}

async function list({ options, places, catalog }) {
  const { skills, notes } = communicationSkills(places, catalog, options['look-in'])
  if (options.json) return printJson({ skills: skills.map(describeLocal), notes })
  return print(reportList({ skills, notes, home: places.home }))
}

async function showCatalog({ names, options, places, catalog }) {
  const request = names.join(' ').trim()
  const limit = readLimit(options, Infinity)
  const skills = request ? matchSkills(request, catalog.skills, { limit }).map(match => match.skill) : catalog.skills.slice(0, limit)
  if (options.json) return printJson({ skills })
  const local = new Set(communicationSkills(places, catalog).skills.map(skill => skill.name))
  return print(reportCatalog({ skills, isInstalled: skill => local.has(skill.name) }))
}

/** Handles setup, add and update, which differ only in what they include. — Claude Opus 5.6 */
async function change(context, { needsNames, includeMaster, updateOnly, startup, revision }) {
  const { options, places, packageFolder, catalog } = context
  let wanted = context.names.flatMap(name => name.split(',')).map(name => name.trim()).filter(Boolean)
  if (needsNames && !wanted.length) return fail('Name the skills to add. See them all with catalog.', 2)
  if (revision !== undefined && (!/^[0-9a-f]{40}$/.test(revision) || wanted.length !== 1)) {
    return fail('--revision needs a full 40-character commit and exactly one skill name', 2)
  }
  const canAsk = process.stdin.isTTY && process.stdout.isTTY && !options.yes && !options['dry-run']
  if (includeMaster && !wanted.length && canAsk) wanted = await askForSkills(catalog, places)

  const plan = await planSetup({ places, catalog, wanted, includeMaster, updateOnly, startup, packageFolder, revision })
  if (plan.problems.length) return fail(reportPlan(plan))
  if (!plan.items.length && !plan.startup) return print('No skills added with this tool yet')
  print(reportPlan(plan))

  if (plan.changes !== 'files') {
    if (plan.changes === 'record' && !options['dry-run']) await applySetup(plan)
    return print('\nNothing to change')
  }
  const answer = await confirm(options)
  if (answer !== 'yes') return answer === 'dry run' ? 0 : 1
  await applySetup(plan)
  const startsLater = includeMaster || plan.items.some(item => item.kind === 'add')
  return print(`\nDone.${startsLater ? ' Start a new chat to use it.' : ''}`)
}

async function remove({ names, options, places, catalog }) {
  if (!names.length) return fail('Name the skills to remove. See what was added with status.', 2)
  const plan = planRemoval({ places, catalog, wanted: names })
  if (plan.problems.length) return fail(reportRemoval(plan))
  print(reportRemoval(plan))
  const answer = await confirm(options)
  if (answer !== 'yes') return answer === 'dry run' ? 0 : 1
  const moved = await applyRemoval(plan)
  print('\nDone.')
  if (plan.startup?.keptAt) print(`Your version of the lines is at ${showPath(plan.startup.keptAt, places.home)}`)
  if (moved.length) print(['To bring one back, move its folder from here', ...moved.map(({ to }) => `  ${showPath(to, places.home)}`)].join('\n'))
  return 0
}

async function startup({ names, options, places }) {
  const [state] = names
  if (names.length !== 1 || !['on', 'off'].includes(state)) return fail('Use startup on or startup off. See which it is with status.', 2)
  const saved = readRecord(places.stateDir).startup[places.startupFile] ?? null
  const plan = state === 'on' ? planStartupOn({ places, saved, asked: true }) : planStartupOff({ places, saved })
  print([reportStartup(plan, places), ...plan.notes].join('\n'))
  if (plan.action === 'none' || plan.reason === 'mentioned') {
    if (!options['dry-run']) await changeStartup(plan, places)
    return print('Nothing to change')
  }
  if (plan.action === 'leave') return 1
  const answer = await confirm(options)
  if (answer !== 'yes') return answer === 'dry run' ? 0 : 1
  await changeStartup(plan, places)
  print('\nDone. New chats will follow this.')
  if (plan.keptAt) print(`Your version of the lines is at ${showPath(plan.keptAt, places.home)}`)
  return 0
}

async function status({ options, places, packageFolder, catalog }) {
  const saved = readRecord(places.stateDir).startup[places.startupFile] ?? null
  const facts = {
    places,
    packageFolder,
    startup: planStartupOn({ places, saved, asked: true }),
    added: listAdded({ places, catalog }),
    localCount: communicationSkills(places, catalog).skills.length
  }
  if (!options.json) return print(reportStatus(facts))
  const { codexHome, skillsDir, startupFile, stateDir } = places
  const { action, reason = null } = facts.startup
  return printJson({ codexHome, skillsDir, startupFile, stateDir, packageFolder, startup: { action, reason }, added: facts.added, localCount: facts.localCount })
}

/** Lets someone pick from a numbered list, so nobody has to know a skill's name first. — Claude Opus 5.6 */
async function askForSkills(catalog, places) {
  const local = new Set(findLocalSkills(listCodexRoots(places)).skills.map(skill => skill.name))
  const choices = catalog.skills.filter(skill => skill.mode === 'install' && worksOn(skill, process.platform) && !local.has(skill.name))
  if (!choices.length) return []
  print(reportChoices(choices))
  const answer = await ask('\nNumbers or names to add, or Return for none: ')
  print('')
  return answer.split(/[\s,]+/).filter(Boolean).map(part => choices[Number(part) - 1]?.id ?? part)
}

/** Asks before writing. Without someone to ask, it explains how to continue. — Claude Opus 5.6 */
async function confirm(options) {
  if (options['dry-run']) {
    print('\nNothing was changed')
    return 'dry run'
  }
  if (options.yes) return 'yes'
  if (!process.stdin.isTTY) {
    print('\nNothing was changed. Run it again with --yes to go ahead.')
    return 'no'
  }
  if (/^y(es)?$/i.test((await ask('\nGo ahead? (y/N) ')).trim())) return 'yes'
  print('Nothing was changed')
  return 'no'
}

async function ask(question) {
  const reader = createInterface({ input: process.stdin, output: process.stdout })
  // Nothing has been written while a question is open, so Ctrl+C can stop right away.
  reader.on('SIGINT', () => process.exit(130))
  try {
    // Ctrl+D closes the question without an answer. That counts as an empty one.
    return await Promise.race([reader.question(question).catch(() => ''), once(reader, 'close').then(() => '')])
  } finally {
    reader.close()
  }
}

/** Chooses the fields an agent needs. The fingerprint stays internal. — Claude Opus 5.6 */
function describeLocal({ name, description, file, folder, source, alsoAt, insideSkill, sameName }) {
  return { name, description, file, folder, source, alsoAt, insideSkill, sameName }
}

function showCommand(packageFolder, places) {
  return `node ${quoteForShell(`${showPath(packageFolder, places.home)}/scripts/master.mjs`)}`
}

function readLimit(options, standard) {
  if (options.limit === undefined) return standard
  const limit = Number(options.limit)
  if (!Number.isInteger(limit) || limit < 1) throw new Error('--limit needs a whole number above 0')
  return limit
}

function print(text) {
  process.stdout.write(`${text}\n`)
  return 0
}

function printJson(value) {
  return print(JSON.stringify(value, null, 2))
}

function fail(text, code = 1) {
  process.stderr.write(`${text}\n`)
  return code
}

const OPTIONS = {
  'codex-home': { type: 'string' },
  'skills-dir': { type: 'string' },
  'startup-file': { type: 'string' },
  'look-in': { type: 'string', multiple: true },
  'no-startup': { type: 'boolean' },
  'dry-run': { type: 'boolean' },
  yes: { type: 'boolean', short: 'y' },
  revision: { type: 'string' },
  limit: { type: 'string' },
  json: { type: 'boolean' },
  help: { type: 'boolean', short: 'h' }
}

const SHARED_OPTIONS = ['codex-home', 'skills-dir']

const HELP = `Master Agent Instructions

Find skills
  find "<request>"        Skills that fit a request, best first
  list                    Installed communication skills
  catalog [words]         Public skills you can add

Set up
  setup [skills]          Set up Master Agent Instructions and any skills you name
  add <skills>            Add public skills
  update [skills]         Update skills added with this tool
  remove <skills>         Move added skills out of the skills folder
  startup on|off          Use Master Agent Instructions in every chat, or stop
  status                  What's set up, and where

Options
  --dry-run               Show what would change, then stop
  --yes                   Go ahead without asking
  --no-startup            Leave AGENTS.md alone during setup
  --codex-home <folder>   Use another Codex folder
  --skills-dir <folder>   Use another skills folder
  --startup-file <file>   Use another instructions file
  --look-in <folder>      Also look for skills here. Repeat it for more folders
  --revision <commit>     Update one skill to a commit you've reviewed
  --limit <number>        How many results to show
  --json                  Print JSON from find, list, catalog or status`
