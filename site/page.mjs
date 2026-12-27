// Writes the HTML for the website: the main page and the page shown for a wrong link.
//
// scripts/build.mjs calls this with catalog.json. Everything about a skill comes
// from there, including counts, examples and links, so the page never needs its own
// list. All the content is in the HTML. It can be read, searched and linked to
// before any script runs, and site/client/app.mjs reads the skills back from it
// instead of loading a second data file. — Claude Opus 5.6
import { matchSkills } from '../scripts/lib/match.mjs'
import { reportFind } from '../scripts/lib/report.mjs'
import { PLATFORM_NAMES, describePlatforms, linkToSkill } from '../scripts/lib/selection.mjs'
import { REPOSITORY, writeAgentPrompt, writeSetupCommands } from '../scripts/lib/setup-command.mjs'
import { COLOURS } from './drawing/scenes.mjs'
import { groupSkills, projectOf } from './groups.mjs'
import { HELP } from './help.mjs'

/**
 * @param {{skills: import('../scripts/lib/selection.mjs').CatalogSkill[]}} catalog
 * @param {{asset: (name: string) => string, scripts: string[]}} files `asset` returns the
 *   address of a built file. `scripts` lists them with the one that starts the page first.
 */
export function writeIndexPage({ skills }, { asset, scripts }) {
  const groups = groupSkills(skills)
  const examples = EXAMPLES.filter(request => matchSkills(request, skills).length)
  const [startScript, ...otherScripts] = scripts
  return writeDocument({
    title: SITE_NAME,
    asset,
    head: html`
<link rel="canonical" href="${SITE_URL}">
${shareCard(asset)}
<noscript><link rel="stylesheet" href="${asset('no-script.css')}"></noscript>
${otherScripts.map(script => html`<link rel="modulepreload" href="${script}">\n`)}<script type="module" src="${startScript}"></script>`,
    body: html`
<a class="skip" href="#skills">Go to skills</a>
${ICONS}
${writeHeader(asset, html`
<nav class="nav">
  <a href="#skills">Skills</a>
  <a href="#setup">Set Up</a>
  <a href="#help">Help</a>
  <a href="${REPOSITORY}">Source</a>
</nav>
<button type="button" class="motion" id="motion" hidden>${icon('pause')}${icon('play')}<span id="motion-label">Pause motion</span></button>`)}
<main>
${writeSwitchboard({ skills, groups, examples })}
<hr class="seam">
${writeSetup(skills)}
<hr class="seam">
${writeHowItWorks(skills, examples)}
<hr class="seam">
${writeHelp()}
</main>
<hr class="seam">
${writeFooter()}
<div class="tip" id="tip" popover="manual" hidden><p class="tip-title" id="tip-title"></p><div id="tip-text"></div></div>
<p class="unseen" id="announcement" role="status"></p>`
  })
}

// A shared link to a missing path should point people back to the catalogue.
// Keep the two sets of preview tags in step. — GPT-6.3 Astra
function shareCard(asset) {
  const image = SITE_URL + asset('art/card.png')
  const alt = 'A green switchboard with a coral cord plugged into one lit socket'
  return html`<meta property="og:type" content="website">
<meta property="og:title" content="${SITE_NAME}">
<meta property="og:description" content="${SUMMARY}">
<meta property="og:url" content="${SITE_URL}">
<meta property="og:image" content="${image}">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="${alt}">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${SITE_NAME}">
<meta name="twitter:description" content="${SUMMARY}">
<meta name="twitter:image" content="${image}">
<meta name="twitter:image:alt" content="${alt}">`
}

/**
 * Writes 404.html. GitHub Pages shows it at any address, however deep, so its links
 * start from the site's own folder. — Claude Opus 5.6
 */
export function writeNotFoundPage({ asset }) {
  const absolute = name => `${new URL(SITE_URL).pathname}${asset(name)}`
  return writeDocument({
    title: `Page Not Found · ${SITE_NAME}`,
    asset: absolute,
    motion: 'system',
    head: html`
<meta name="robots" content="noindex">
${shareCard(asset)}`,
    body: html`
${writeHeader(absolute)}
<main class="lost wrap">
  <h1>Page Not Found</h1>
  <p class="lead">The page you’re looking for doesn’t exist.</p>
  <p><a class="push" href="${new URL(SITE_URL).pathname}">Home</a></p>
  <svg class="cord cord-lost" viewBox="0 0 640 230" aria-hidden="true">
    <circle cx="560" cy="62" r="27" fill="#c9c9bb"/><circle cx="560" cy="62" r="20.5" fill="#5f665e"/><circle cx="560" cy="62" r="15.5" fill="#060b0a"/>
    <g class="loose">${writeCordLines('path', 'd="M-60 34C70 26 96 188 214 190S330 92 428 128"')}<g transform="translate(428 128) scale(1.3)">${PLUG}</g></g>
  </svg>
</main>`
  })
}

/** The first screen: ask for something and watch it reach the skill that fits. — Claude Opus 5.6 */
function writeSwitchboard({ skills, groups, examples }) {
  const [example] = examples
  const [best] = matchSkills(example ?? '', skills)
  const shown = best?.skill ?? skills[0]
  const projects = new Set(skills.map(projectOf)).size
  return html`
<section class="switchboard wrap" id="switchboard" data-view="board" aria-labelledby="title">
  <div class="title">
    <h1 id="title">${TAGLINE}</h1>
    <p class="lead">Ask your agent for something. Master Agent Skill finds the skill that fits and opens it where it’s already installed.</p>
  </div>

  <form class="request" id="skills" role="search">
    <div class="label-row"><label for="ask">What do you want to do?</label>${hint('matching')}</div>
    <div class="strip" id="strip">
      <input type="search" id="ask" placeholder="${example}" autocomplete="off" autocapitalize="off" spellcheck="false" enterkeyhint="search">
      <button type="button" class="strip-clear" id="clear" aria-label="Clear" hidden>${icon('close')}</button>
    </div>
    <div class="examples"><span id="try">Try</span>
      <ul aria-labelledby="try">
        ${examples.map(request => html`<li><button type="button" data-example="${request}">${request}</button></li>\n        `)}
      </ul>
    </div>
  </form>

  <div class="ticket-place" id="ticket-place">
    <div class="ticket-holder" id="ticket-holder">
      <aside class="ticket paper" id="ticket" aria-labelledby="ticket-name">
        <button type="button" class="ticket-close" id="ticket-close" aria-label="Close">${icon('close')}</button>
        <p class="ticket-from" id="ticket-from">Closest to “${example}”</p>
        <h2 class="skill-name" id="ticket-name">${shown.id}</h2>
        <div id="ticket-body">${writeSkillBody(shown, { isCopy: true })}</div>
      </aside>
    </div>
  </div>

  <div class="board-place">
    <div class="bar">
      <p class="status" id="status" role="status">${skills.length} public skills from ${projects} projects</p>
      <div class="switch" role="group" aria-label="View">
        <button type="button" data-view="board" aria-pressed="true">${icon('board')}Board</button>
        <button type="button" data-view="list" aria-pressed="false">${icon('list')}List</button>
      </div>
    </div>
    <div class="board" id="board" role="listbox" aria-label="Skills">
      ${writeBoardGroups(groups, shown)}
    </div>
    <div class="list" id="list" hidden>
      <ul class="skill-list" id="list-matches" aria-label="Skills that fit" hidden></ul>
      ${groups.map(group => html`<section class="list-group" aria-labelledby="list-${group.id}">
        <h2 class="group-name" id="list-${group.id}">${group.name}</h2>
        <ul class="skill-list">
          ${group.skills.map(writeListItem)}
        </ul>
      </section>
      `)}
    </div>
  </div>

  <svg class="cord" id="cord" aria-hidden="true" hidden>${writeCordLines('polyline')}<g class="plug">${PLUG}</g></svg>
  <i class="spark" hidden></i><i class="spark" hidden></i><i class="spark" hidden></i>
</section>`
}

/**
 * Small groups sit beside each other, each one column wide. Stacked, four headings
 * for eight skills would take as much room as the rest of the board.
 * — Claude Opus 5.6
 */
function writeBoardGroups(groups, shown) {
  const isSmall = group => group.isProject && group.skills.length <= 2
  const parts = []
  for (const group of groups) {
    const last = parts.at(-1)
    if (isSmall(group) && last?.isRow) last.groups.push(group)
    else parts.push({ isRow: isSmall(group), groups: [group] })
  }
  const write = group => html`<div class="board-group" role="group" aria-labelledby="group-${group.id}" data-group="${group.id}">
        <span class="group-name" id="group-${group.id}">${group.name}</span>
        <div class="jacks" role="presentation">
          ${group.skills.map(skill => html`<button type="button" class="jack" role="option" id="jack-${skill.id}" data-skill="${skill.id}" data-mode="${skill.mode}" aria-label="${skill.id}" aria-describedby="about-${skill.id}" aria-selected="${String(skill.id === shown.id)}" tabindex="${skill.id === shown.id ? 0 : -1}"><span class="socket"><i class="lamp"></i></span><span class="jack-label">${skill.label}</span></button>
          `)}
        </div>
      </div>
      `
  return parts.map(part => (part.isRow ? html`<div class="small-groups" role="presentation">${part.groups.map(write)}</div>\n      ` : write(part.groups[0])))
}

function writeListItem(skill) {
  return html`<li class="skill" id="skill-${skill.id}" data-id="${skill.id}" data-name="${skill.name}" data-project="${projectOf(skill)}" data-mode="${skill.mode}" data-requires="${skill.requires.join(' ')}" data-platforms="${skill.platforms.join(' ')}">
            <h3 class="skill-name">${skill.id}</h3>
            ${writeSkillBody(skill)}
          </li>
          `
}

/** Writes what people need to know about one skill. The ticket shows a copy of the same HTML. — Claude Opus 5.6 */
function writeSkillBody(skill, { isCopy = false } = {}) {
  const links = linkToSkill(skill)
  const isReady = skill.mode === 'install'
  const fact = (name, value) => html`<div><dt>${name}</dt><dd>${value}</dd></div>`
  return html`<div class="skill-body">
              <p class="skill-about"${isCopy ? '' : html` id="about-${skill.id}"`}>${skill.description}</p>
              <dl class="facts">${[
                skill.platforms.length > 0 && fact('Works on', describePlatforms(skill)),
                skill.needs.length > 0 && fact(isReady ? 'Needs' : 'Before you start', html`<ul>${skill.needs.map(need => html`<li>${need}</li>`)}</ul>`),
                skill.requires.length > 0 && fact('Also adds', skill.requires.join(', '))
              ]}</dl>
              <div class="actions">${isReady
                ? html`<button type="button" class="push" data-add="${skill.id}" aria-pressed="false">${icon('plus')}${icon('check')}<span data-add-label>Add to setup</span></button>`
                : html`<span class="with-hint"><a class="push" href="${links.project}">${icon('open')}Project setup</a>${hint('own-setup')}</span>`}
                <a href="${links.file}">Skill file</a>${isReady && html`
                <a href="${links.project}">Project</a>`}</div>
            </div>`
}

function writeSetup(skills) {
  const ready = skills.filter(skill => skill.mode === 'install')
  return html`
<section class="section wrap" id="setup" aria-labelledby="setup-title">
  <div class="section-top">
    <h2 id="setup-title">Set Up</h2>
    <p>You need Node 22 or later and Git. Setup shows what will change, then waits for your yes.</p>
  </div>
  <div class="sheet paper">
    <form class="choices" id="choices">
      <fieldset>
        <legend>Skills to Add</legend>${hint('already-installed')}
        <p class="note">None are required. You can add them later.</p>
        <ul class="choice-list">
          ${ready.map(skill => html`<li><label class="choice"><input type="checkbox" name="skill" value="${skill.id}"><span class="tick">${icon('check')}</span><span class="choice-text"><span class="choice-name">${skill.id}</span><span class="choice-about">${skill.description}</span><span class="choice-note" data-note="${skill.id}" hidden></span></span></label></li>
          `)}
        </ul>
      </fieldset>
      <fieldset>
        <legend>This Computer</legend>
        <div class="switch">
          ${Object.entries(PLATFORM_NAMES).map(([platform, name], index) => html`<label><input type="radio" name="platform" value="${platform}"${index === 0 ? raw(' checked') : ''}><span>${name}</span></label>
          `)}
        </div>
      </fieldset>
      <div class="field"><label class="choice"><input type="checkbox" id="startup" checked><span class="tick">${icon('check')}</span><span class="choice-text"><span class="choice-name">Use it in every chat</span></span></label>${hint('every-chat')}</div>
      <div class="field"><label for="codex-folder">Codex folder</label>${hint('codex-folder')}<input type="text" class="line" id="codex-folder" placeholder="~/.codex" autocomplete="off" autocapitalize="off" spellcheck="false"></div>
    </form>
    <div class="tear" aria-hidden="true"></div>
    <div class="results">
      <div class="copyable">
        <div class="copyable-top"><h3>Terminal</h3>${COPY_BUTTON}</div>
        <pre class="terminal"><code id="setup-command" data-copy-text>${writeSetupCommands()}</code></pre>
      </div>
      <div class="copyable">
        <div class="copyable-top"><h3>Or Ask Your Agent</h3>${COPY_BUTTON}</div>
        <p class="prompt" id="setup-prompt" data-copy-text>${writeAgentPrompt()}</p>
      </div>
    </div>
  </div>
  <div class="changes">
    <div>
      <h3>What Changes</h3>
      <ul>
        <li>One new folder for each skill you add</li>
        <li data-startup-change>A few lines at the end of <code>AGENTS.md</code></li>
        <li>A private record of what was added, kept in your Codex folder</li>
      </ul>
    </div>
    <div>
      <h3>What Stays the Same</h3>
      <ul>
        <li>Skills you already have, including links and older versions</li>
        <li>Everything else in <code>AGENTS.md</code>, including your startup order</li>
        <li>Skill files you edit later</li>
      </ul>
    </div>
  </div>
</section>`
}

function writeHowItWorks(skills, examples) {
  const steps = [
    ['You Ask', 'Say what you want in your own words, the way you do now.'],
    ['It Finds the Skill', 'It searches the names and descriptions of the skills on your computer, including private ones. Only your agent sees the results.'],
    ['Your Agent Opens It', 'Your agent reads that skill where it’s installed and follows it. Nothing is moved or copied.']
  ]
  return html`
<section class="section wrap" id="how" aria-labelledby="how-title">
  <div class="section-top"><h2 id="how-title">How It Works</h2></div>
  <ol class="steps">
    ${steps.map(([name, text]) => html`<li><span class="socket" aria-hidden="true"><i class="lamp"></i></span><h3>${name}</h3><p>${text}</p></li>
    `)}
  </ol>
  <h3 id="sample-title">What Your Agent Sees</h3>
  <pre class="terminal sample" tabindex="0" role="region" aria-labelledby="sample-title"><code>${writeSample(skills, examples[0] ?? '')}</code></pre>
  <h3>Things to Ask Your Agent</h3>
  <ul class="slips">
    ${writePrompts(skills, examples).map(prompt => html`<li class="slip paper copyable"><p data-copy-text>${prompt}</p>${COPY_BUTTON}</li>
    `)}
  </ul>
</section>`
}

/** Runs the real report on catalogue skills, as if they were installed in the usual place. — Claude Opus 5.6 */
function writeSample(skills, request) {
  const home = '/home/example'
  const isReady = skill => skill.mode === 'install'
  const installed = skills.filter(isReady).map(skill => ({ ...skill, file: `${home}/.codex/skills/${skill.name}/SKILL.md`, insideSkill: null, sameName: [] }))
  return reportFind({
    request,
    installed: matchSkills(request, installed, { limit: 1 }),
    available: matchSkills(request, skills.filter(skill => !isReady(skill)), { limit: 1 }),
    home,
    addCommand: 'node ~/.codex/skills/master-agent-skill/scripts/master.mjs add',
    width: 76
  })
}

function writePrompts(skills, examples) {
  const added = skills.find(skill => skill.mode === 'install' && !skill.requires.length)
  return [
    examples[0] && `Which of my skills could help me ${examples[0]}?`,
    examples[1] && `Is there a public skill that can ${examples[1]}? Show me what adding it would change.`,
    'List every skill I have and point out any that share a name.',
    'Update the skills I added and tell me what changed.',
    'From now on, look for skills in ~/shared-skills too.',
    added && `Remove ${added.id}, but keep the folder in case I want it back.`
  ].filter(Boolean)
}

function writeHelp() {
  return html`
<section class="section wrap" id="help" aria-labelledby="help-title">
  <div class="section-top"><h2 id="help-title">Help</h2></div>
  <div class="help">
    ${HELP.map(({ id, title, text, command }) => html`<article class="help-entry copyable" id="help-${id}">
      <h3>${title}</h3>
      <div class="help-text">${text.map(paragraph => html`<p>${raw(paragraph)}</p>`)}</div>${command && html`
      <div class="help-command"><pre class="terminal"><code data-copy-text>${command}</code></pre>${COPY_BUTTON}</div>`}
    </article>
    `)}
  </div>
</section>`
}

function writeFooter() {
  return html`
<footer class="footer wrap">
  <p>Made by Ethan S-K</p>
  <p>Free to use and change, but not to sell. Linked projects have their own licences.</p>
  <p class="footer-links"><a href="${REPOSITORY}/blob/main/LICENSING.md">Licence</a> <a href="${REPOSITORY}">Source</a></p>
</footer>`
}

function writeHeader(asset, controls = '') {
  return html`
<header class="header wrap">
  <a class="brand" href="${new URL(SITE_URL).pathname}"><img src="${asset('art/favicon.svg')}" alt="" width="30" height="30">${SITE_NAME}</a>${controls}
</header>`
}

function writeDocument({ title, asset, head, body, motion = '' }) {
  return `${html`<!doctype html>
<html lang="en"${motion && html` data-motion="${motion}"`}>
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="${SECURITY_POLICY}">
<title>${title}</title>
<meta name="description" content="${SUMMARY}">
<meta name="author" content="Ethan S-K">
<meta name="theme-color" content="${COLOURS.steel}">
<link rel="icon" href="${asset('art/favicon.svg')}" type="image/svg+xml">
<link rel="apple-touch-icon" href="${asset('art/icon.png')}">
<link rel="preload" href="${asset('art/headline.woff')}" as="font" type="font/woff" crossorigin>
<link rel="preload" href="${asset('art/label.woff')}" as="font" type="font/woff" crossorigin>
<link rel="stylesheet" href="${asset('styles.css')}">${head}
</head>
<body>
<div class="room" aria-hidden="true"><i class="light light-warm"></i><i class="light light-cool"></i><i class="light light-coral"></i></div>${body}
</body>
</html>`}\n`.replace(/^[ \t]+$/gm, '')
}

/** Five strokes of different widths on one line look like a round, woven cord. — Claude Opus 5.6 */
function writeCordLines(element, attributes = '') {
  return ['shadow', 'edge', 'body', 'weave', 'light'].map(layer => raw(`<${element} class="cord-${layer}"${attributes && ` ${attributes}`}/>`))
}

/** Opens one Help entry beside the control it explains. Without scripts it's a link to that entry. — Claude Opus 5.6 */
function hint(id) {
  const entry = HELP.find(other => other.id === id)
  if (!entry) throw new Error(`There's no help called ${id}`)
  return html`<a class="hint" href="#help-${id}" data-help="${id}" aria-label="${entry.title}">?</a>`
}

function icon(name) {
  return raw(`<svg class="icon icon-${name}" aria-hidden="true"><use href="#icon-${name}"/></svg>`)
}

/**
 * Builds HTML from a template. Values are escaped unless this function made them,
 * so a catalogue description can never add its own markup. False and empty values
 * disappear, which keeps conditions short. — Claude Opus 5.6
 */
function html(parts, ...values) {
  return new Markup(parts.reduce((text, part, index) => text + writeValue(values[index - 1]) + part))
}

function writeValue(value) {
  if (value instanceof Markup) return value.text
  if (Array.isArray(value)) return value.map(writeValue).join('')
  if (value === undefined || value === null || value === false) return ''
  return String(value).replace(/[&<>"]/g, character => ESCAPES[character])
}

/** Marks text written in this project as finished HTML. Never use it on catalogue text. — Claude Opus 5.6 */
function raw(text) {
  return new Markup(text)
}

class Markup {
  constructor(text) {
    this.text = text
  }

  toString() {
    return this.text
  }
}

const ESCAPES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }

export const SITE_URL = 'https://ethansk.github.io/master-agent-skill/'
const SITE_NAME = 'Master Agent Skill'
const TAGLINE = 'One skill that points to all my others'
const SUMMARY = `${TAGLINE}. It finds the right one for each request and opens it where it’s already installed.`

// The page only ever loads its own files, and nothing on it can send data anywhere.
export const SECURITY_POLICY = "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self'; font-src 'self'; base-uri 'none'; form-action 'none'"

// Requests in ordinary words. The build leaves out any that no longer match a skill.
// They alternate between groups, so the cord visits different parts of the board.
export const EXAMPLES = [
  'make replies easier to scan',
  'transcribe a voice note',
  'recover the dictation I lost',
  'expand short links',
  'solder the magic wand',
  'plan an air fryer dinner'
]

const PLUG = raw('<circle class="plug-shadow" cy="4" r="10"/><circle class="plug-body" r="9.5"/><circle class="plug-top" r="6.4"/><circle class="plug-light" cx="-2.4" cy="-3.2" r="1.9"/>')

const ICON_SHAPES = {
  copy: '<rect x="6" y="6" width="7.5" height="7.5" rx="1.6"/><path d="M10.2 3.6V3.4A1.4 1.4 0 0 0 8.8 2H3.9A1.9 1.9 0 0 0 2 3.9v4.9a1.4 1.4 0 0 0 1.4 1.4h.2"/>',
  check: '<path d="M3 8.6 6.4 12 13 4.4"/>',
  plus: '<path d="M8 3v10M3 8h10"/>',
  open: '<path d="M4.6 11.4 11.4 4.6M5.8 4.6h5.6v5.6"/>',
  close: '<path d="m4 4 8 8M12 4l-8 8"/>',
  pause: '<path d="M5.6 3.4v9.2M10.4 3.4v9.2"/>',
  play: '<path d="M5 3.2v9.6L12.8 8Z"/>',
  board: '<circle cx="4.4" cy="4.4" r="1.7"/><circle cx="11.6" cy="4.4" r="1.7"/><circle cx="4.4" cy="11.6" r="1.7"/><circle cx="11.6" cy="11.6" r="1.7"/>',
  list: '<path d="M2.6 4h10.8M2.6 8h10.8M2.6 12h10.8"/>'
}

const ICONS = raw(`<svg hidden aria-hidden="true">${Object.entries(ICON_SHAPES).map(([name, shape]) => `<symbol id="icon-${name}" viewBox="0 0 16 16">${shape}</symbol>`).join('')}</svg>`)

const COPY_BUTTON = html`<button type="button" class="key" data-copy>${icon('copy')}${icon('check')}<span data-copy-label>Copy</span></button>`
