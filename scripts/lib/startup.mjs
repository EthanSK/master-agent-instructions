// Adds and removes the few lines in AGENTS.md that tell Codex to use this skill.
//
// AGENTS.md belongs to the person. Their order and their choice of skills come
// first, so new lines always go at the end, say so themselves, and sit between
// two markers. Only text between those markers is ever changed. If someone has
// already mentioned this skill by hand, edited the lines or turned them off,
// that choice stands. — Claude Opus 5.6
import { chmodSync, lstatSync, mkdirSync, readFileSync, readlinkSync, realpathSync, renameSync, rmSync, statSync, unlinkSync, writeFileSync } from 'node:fs'
import { basename, dirname, join, resolve } from 'node:path'
import { showPath } from './places.mjs'
import { quoteForShell } from './setup-command.mjs'

/**
 * Works out how to turn the startup lines on. Reads only. — Claude Opus 5.6
 *
 * @param {{places: ReturnType<typeof import('./places.mjs').choosePlaces>, saved: import('./record.mjs').SavedStartup | null, asked?: boolean}} options
 *   `asked` is true when someone ran `startup on`, which overrides an earlier `startup off`.
 * @returns {StartupPlan}
 */
export function planStartupOn({ places, saved, asked = false }) {
  const current = readStartupFile(places.startupFile)
  const lines = writeStartupLines(places)
  const plan = { file: places.startupFile, notes: findStartupNotes(places), saved, before: current.text, exists: current.exists }
  const leave = reason => ({ ...plan, action: 'leave', reason })

  if (saved?.off && !asked) return leave('turned off')
  if (current.unreadable) return leave('unreadable')
  if (current.block === 'damaged') return leave('damaged')
  if (current.block) {
    const block = normalize(current.block.text)
    if (block === lines) {
      // The record can be missing while the lines are still there. They match, so it's safe to look after them again.
      const known = saved?.block ? saved : { block: lines, before: '', createdFile: false, skillsDir: places.skillsDir }
      return { ...plan, action: 'none', reason: 'already on', saved: known }
    }
    if (block !== saved?.block) return leave('edited')
    const text = current.text.slice(0, current.block.start) + useNewlines(lines, current.text) + current.text.slice(current.block.end)
    return { ...plan, action: 'update', text, saved: { ...saved, block: lines } }
  }
  // The person looks after their own mention, so an earlier choice made here no longer applies.
  if (current.text.includes(SKILL_NAME)) return { ...leave('mentioned'), saved: null }

  // Exactly what goes before the new lines is saved, so turning this off can put
  // the file back byte for byte.
  const newline = current.text.includes('\r\n') ? '\r\n' : '\n'
  const gap = current.text === '' ? '' : /\r?\n$/.test(current.text) ? newline : newline + newline
  return {
    ...plan,
    action: 'add',
    text: current.text + gap + useNewlines(lines, current.text) + newline,
    saved: { block: lines, before: gap, createdFile: !current.exists, skillsDir: places.skillsDir }
  }
}

/**
 * Works out how to take the startup lines out again. Reads only. When someone
 * changed the lines, `edited` returns their version so it can be kept.
 * — Claude Opus 5.6
 *
 * @returns {StartupPlan & {edited?: string}}
 */
export function planStartupOff({ places, saved }) {
  const current = readStartupFile(places.startupFile)
  const plan = { file: places.startupFile, notes: [], saved: { off: true, skillsDir: places.skillsDir }, before: current.text, exists: current.exists }
  if (current.unreadable) return { ...plan, action: 'leave', reason: 'unreadable' }
  if (current.block === 'damaged') return { ...plan, action: 'leave', reason: 'damaged' }
  if (!current.block) return { ...plan, action: 'none', reason: current.text.includes(SKILL_NAME) ? 'mentioned' : 'already off' }
  const block = normalize(current.block.text)
  if (block !== saved?.block && block !== writeStartupLines(places)) plan.edited = current.block.text

  let { start, end } = current.block
  const gap = saved?.before ?? ''
  if (gap && current.text.slice(0, start).endsWith(gap)) start -= gap.length
  const after = current.text.slice(end).match(/^\r?\n/)
  if (after) end += after[0].length
  const text = current.text.slice(0, start) + current.text.slice(end)
  // An empty file is only removed when setup made it in the first place.
  return { ...plan, action: text === '' && saved?.createdFile ? 'delete' : 'update', text }
}

/** Writes a plan. Stops if the file changed after it was read. — Claude Opus 5.6 */
export function applyStartup(plan) {
  if (plan.action === 'none' || plan.action === 'leave') return
  const now = readStartupFile(plan.file)
  if (now.text !== plan.before || now.exists !== plan.exists) {
    throw new Error(`${plan.file} changed while this was running, so it was left as is. Run the command again.`)
  }
  if (plan.action === 'delete') {
    unlinkSync(plan.file)
    return
  }
  // AGENTS.md is often a link into a dotfiles folder. Writing to the real file keeps the link.
  const file = followLink(plan.file)
  const mode = plan.exists ? statSync(file).mode & 0o777 : 0o644
  mkdirSync(dirname(file), { recursive: true })
  const temporary = join(dirname(file), `.${basename(file)}.${process.pid}`)
  try {
    writeFileSync(temporary, plan.text, { mode })
    chmodSync(temporary, mode)
    renameSync(temporary, file)
  } catch (error) {
    rmSync(temporary, { force: true })
    throw error
  }
}

/** The lines themselves. Codex reads them in every chat, so they stay short. — Claude Opus 5.6 */
export function writeStartupLines(places) {
  const show = path => showPath(path, places.home)
  const folder = show(join(places.skillsDir, SKILL_NAME))
  const command = ['node', quoteForShell(`${folder}/scripts/master.mjs`), 'startup off']
  // A linked checkout can't tell where it was set up, so the command names every place that isn't the usual one.
  const usualHome = join(places.home, '.codex')
  if (places.codexHome !== usualHome || places.skillsDir !== join(usualHome, 'skills')) command.push('--codex-home', quoteForShell(show(places.codexHome)))
  if (places.startupFile !== join(places.codexHome, 'AGENTS.md')) command.push('--startup-file', quoteForShell(show(places.startupFile)))
  return [
    START,
    '## Master Agent Instructions',
    '',
    `For written replies and live Voice, read \`${folder}/SKILL.md\`. Follow the communication skills it points to where they’re installed.`,
    '',
    'The rest of this file comes first, including any order or skills chosen here.',
    `<!-- To remove these lines, run: ${command.join(' ')} -->`,
    END
  ].join('\n')
}

/** Finds the marked lines, and notices when the markers no longer make sense. — Claude Opus 5.6 */
function readStartupFile(file) {
  let contents = Buffer.alloc(0)
  let exists = true
  try {
    contents = readFileSync(file)
  } catch (error) {
    if (error.code !== 'ENOENT' && error.code !== 'ENOTDIR') throw error
    exists = false
  }
  const text = contents.toString('utf8')
  // Writing back text that didn't decode cleanly would change someone's file outside the marked lines.
  if (!Buffer.from(text, 'utf8').equals(contents)) return { text, exists, block: null, unreadable: true }
  const starts = text.split(START).length - 1
  const ends = text.split(END).length - 1
  if (!starts && !ends) return { text, exists, block: null }
  const start = text.indexOf(START)
  const end = text.indexOf(END) + END.length
  if (starts !== 1 || ends !== 1 || start > end) return { text, exists, block: 'damaged' }
  return { text, exists, block: { start, end, text: text.slice(start, end) } }
}

/** Codex reads AGENTS.override.md instead of AGENTS.md when both exist, so new lines would have no effect yet. — Claude Opus 5.6 */
function findStartupNotes(places) {
  const override = join(dirname(places.startupFile), 'AGENTS.override.md')
  if (basename(places.startupFile) !== 'AGENTS.md') return []
  try {
    if (!readFileSync(override, 'utf8').trim()) return []
  } catch {
    return []
  }
  return [`Codex reads ${showPath(override, places.home)} instead of AGENTS.md while that file has text in it`]
}

/** Returns the real file behind a link, including a link whose file doesn't exist yet. — Claude Opus 5.6 */
function followLink(file) {
  const details = lstatSync(file, { throwIfNoEntry: false })
  if (!details?.isSymbolicLink()) return file
  try {
    return realpathSync(file)
  } catch {
    return followLink(resolve(dirname(file), readlinkSync(file)))
  }
}

function normalize(text) {
  return text.replaceAll('\r\n', '\n')
}

function useNewlines(lines, text) {
  return text.includes('\r\n') ? lines.replaceAll('\n', '\r\n') : lines
}

const SKILL_NAME = 'master-agent-instructions'
const START = `<!-- ${SKILL_NAME}:start -->`
const END = `<!-- ${SKILL_NAME}:end -->`

/**
 * @typedef {object} StartupPlan
 * @property {'add' | 'update' | 'none' | 'leave' | 'delete'} action
 * @property {string} [reason] Why nothing changes
 * @property {string} file
 * @property {string} [text] New contents of the whole file
 * @property {string} before Contents this plan was made from
 * @property {boolean} exists
 * @property {string[]} notes
 * @property {import('./record.mjs').SavedStartup | null} saved What to remember about this file afterwards
 */
