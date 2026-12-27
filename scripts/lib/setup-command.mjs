// Writes the commands and prompts people copy to set up Master Agent Instructions.
//
// The website, the installer's own hints and the README test all use this, so a
// renamed option cannot leave one of them showing an old command. Nothing here
// may import a Node module. — Claude Opus 5.6

/**
 * Builds the commands for a clean setup, one per line. — Claude Opus 5.6
 *
 * @param {SetupChoices} choices
 */
export function writeSetupCommands(choices = {}) {
  return [`git clone ${REPOSITORY}.git`, 'cd master-agent-instructions', writeMasterCommand('setup', choices)].join('\n')
}

/** Builds one command that runs from inside the downloaded folder. — Claude Opus 5.6 */
export function writeMasterCommand(action, { skills = [], startup = true, codexHome = '', dryRun = false, platform = '' } = {}) {
  const parts = ['node', 'scripts/master.mjs', action, ...skills]
  if (!startup) parts.push('--no-startup')
  if (codexHome.trim()) parts.push('--codex-home', quoteForShell(codexHome.trim(), platform))
  if (dryRun) parts.push('--dry-run')
  return parts.join(' ')
}

/** Asks an agent to do the same setup, with a preview and a question before it changes anything. — Claude Opus 5.6 */
export function writeAgentPrompt(choices = {}) {
  const { skills = [], startup = true, codexHome = '' } = choices
  return [
    `Set up Master Agent Instructions from ${REPOSITORY}. Read its README first.`,
    skills.length ? `Include ${joinNames(skills)}.` : '',
    codexHome.trim() ? `My Codex folder is ${codexHome.trim()}.` : '',
    startup ? '' : 'Leave AGENTS.md alone.',
    'Run setup with --dry-run, show me what would change, then ask before you run it for real.'
  ].filter(Boolean).join(' ')
}

/** Leaves simple paths readable and quotes the rest for the shell people will paste into. — Claude Opus 5.6 */
export function quoteForShell(value, platform = '') {
  if (/^~?[\w@%+=:,./-]+$/.test(value)) return value
  if (platform === 'win32') return /^[\w@%+=:,.\\/~-]+$/.test(value) ? value : `'${value.replaceAll("'", "''")}'`
  // The shell only expands ~ outside quotes, so that part stays bare.
  const home = value.startsWith('~/') ? '~/' : ''
  return `${home}'${value.slice(home.length).replaceAll("'", `'\\''`)}'`
}

function joinNames(names) {
  return names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names.at(-1)}` : names[0]
}

export const REPOSITORY = 'https://github.com/EthanSK/master-agent-instructions'

/**
 * @typedef {object} SetupChoices
 * @property {string[]} [skills] Catalogue IDs to add
 * @property {boolean} [startup] False leaves AGENTS.md alone
 * @property {string} [codexHome] Only needed when it isn't ~/.codex
 * @property {boolean} [dryRun]
 * @property {string} [platform] Node platform name, used for quoting
 */
