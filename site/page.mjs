import { SITE_NAME, KIND } from './brand.mjs'
import { example } from './examples.mjs'
import footer from './footer.json' with {type:'json'}

// Writes the HTML for the website: the main page and the page shown for a wrong link.
//
// scripts/build.mjs calls this with catalog.json. The skill list comes
// from there, including counts, requirements and links, so the page never needs its own
// list. All the content is in the HTML. It can be read, searched and linked to
// before any script runs, and site/client/app.mjs reads the skills back from it
// instead of loading a second data file.
//
// Each skill is a ship in one fleet. fleet.mjs draws the ships and letters.mjs draws
// the display lettering. styles.css lights them and moves them. — Claude Opus 5.6
import { matchSkills } from '../scripts/lib/match.mjs'
import { reportFind } from '../scripts/lib/report.mjs'
import { PLATFORM_NAMES, describePlatforms, linkToSkill } from '../scripts/lib/selection.mjs'
import { REPOSITORY, writeAgentPrompt, writeSetupCommands } from '../scripts/lib/setup-command.mjs'
import { FLEET_DEFS, SHIP_BOX, drawShip, drawSilhouette } from './fleet.mjs'
import { orderSkills, projectOf } from './groups.mjs'
import { HELP } from './help.mjs'
import { drawWord } from './letters.mjs'

/**
 * @param {{skills: import('../scripts/lib/selection.mjs').CatalogSkill[]}} catalog
 * @param {{asset: (name: string) => string, scripts: string[]}} files `asset` returns the
 *   address of a built file. `scripts` lists them with the one that starts the page first.
 */
export function writeIndexPage(catalog, { asset, scripts }) {
  const skills = orderSkills(catalog.skills)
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
${writeFleetDrawings(skills)}
${ARMADA}
<canvas class="space" id="space" aria-hidden="true"></canvas>
${writeHeader(asset, html`
<nav class="nav">
  <a href="#skills">Skills</a>
  <a href="#setup">Set Up</a>
  <a href="#help">Help</a>
  <a href="${REPOSITORY}">Source</a>
</nav>
<button type="button" class="motion" id="motion" hidden>${icon('pause')}${icon('play')}<span id="motion-label">Pause motion</span></button>`)}
<main>
${writeHero()}
${writeSkills(skills, examples)}
${writeSetup(skills)}
${writeHowItWorks(skills, examples)}
${writeHelp()}
</main>
${writeFooter()}
<div class="tip" id="tip" popover="manual" hidden><p class="tip-title" id="tip-title"></p><div id="tip-text"></div></div>
<p class="unseen" id="announcement" role="status"></p>`
  })
}

// A shared link to a missing path should point people back to the catalogue.
// Keep the two sets of preview tags in step. — GPT-6.3 Astra
function shareCard(asset) {
  const image = SITE_URL + asset('art/card.png')
  const alt = 'Master Agent Instructions · A fleet above the horizon'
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
 * start from the site's own folder. One ship has drifted away from the fleet.
 * — Claude Opus 5.6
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
${writeFleetDrawings([])}
${writeHeader(absolute)}
<main class="lost wrap">
  <h1 class="heading">${lettering('Page Not Found')}</h1>
  <p class="lead">The page you’re looking for doesn’t exist.</p>
  <p><a class="push" href="${new URL(SITE_URL).pathname}">Home</a></p>
  <div class="adrift" data-ship="3" aria-hidden="true">${ship(3)}</div>
</main>`
  })
}

/** The name, landing one word at a time in front of the armada. — Claude Opus 5.6 */
function writeHero() {
  const words = SITE_NAME.split(' ')
  return html`
<section class="hero wrap" id="hero" aria-labelledby="title">
  <h1 class="mark" id="title">
    <span class="unseen">${SITE_NAME} ${KIND}</span>
    ${words.map(writeHullWord)}
    ${lettering(KIND, { className: 'mark-kind', isSpoken: false })}
  </h1>
  <p class="lead">${TAGLINE}.</p>
</section>`
}

/**
 * One word of the name, built like a ship: a lit face, thickness below it, plating
 * and windows cut to the letters, and a light that passes across. — Claude Opus 5.6
 */
function writeHullWord(word, index) {
  const drawn = drawWord(word)
  if (!drawn) return html`<span class="mark-word mark-plain" aria-hidden="true">${word}</span>`
  const width = Math.round(drawn.width)
  const sides = MARK_SIDES.map((colour, step) => {
    const depth = MARK_SIDES.length - step
    return `<use href="#mark-${index}" x="${(-0.75 * depth).toFixed(2)}" y="${(1.25 * depth).toFixed(2)}" fill="${colour}"/>`
  }).join('')
  return raw(`<svg class="mark-word" viewBox="0 0 ${width} 100" width="${width}" height="100" aria-hidden="true">
      <defs><path id="mark-${index}" fill-rule="evenodd" d="${drawn.d}"/><clipPath id="mark-cut-${index}"><path clip-rule="evenodd" d="${drawn.d}"/></clipPath></defs>
      <g class="mark-side">${sides}</g>
      <use href="#mark-${index}" fill="url(#mark-face)"/>
      <g clip-path="url(#mark-cut-${index})"><rect width="${width}" height="100" fill="url(#mark-plates)"/><rect width="${width}" height="100" fill="url(#mark-warmth)"/><path class="mark-windows" d="M0 88.5H${width}"/><path class="mark-windows mark-windows-slow" d="M0 13H${width}"/><rect class="glint" x="-260" y="-20" width="170" height="140" fill="url(#mark-glint)"/></g>
      <use class="mark-rim" href="#mark-${index}"/>
    </svg>
    `)
}

/** The request, the tabs and the selected skill below its ship. — Claude Opus 5.6 */
function writeSkills(skills, examples) {
  const projects = new Set(skills.map(projectOf)).size
  return html`
<section class="fleet" id="skills" aria-label="Skills">
  <div class="command wrap">
    <form class="request" id="request" role="search">
      <div class="label-row"><label for="ask">Find a skill</label>${hint('matching')}<p class="status" id="status" role="status">${skills.length} skills</p></div>
      <div class="ask-line">
        <input type="search" id="ask" placeholder="Search by name or task" autocomplete="off" autocapitalize="off" spellcheck="false" enterkeyhint="search">
        <button type="button" class="ask-clear" id="clear" aria-label="Clear" hidden>${icon('close')}</button>
      </div>
      <details class="examples"><summary id="try">Example searches</summary>
        <ul aria-labelledby="try">
          ${examples.map(request => html`<li><button type="button" data-example="${request}">${request}</button></li>
          `)}
        </ul>
      </details>
      <p class="pin-note" id="pin-note" tabindex="-1" hidden>${HELP.find(entry => entry.id === 'pins').text[0]}</p>
      <p class="advice" id="advice" hidden>Try “chat titles” or “missed dictation”.</p>
    </form>
  </div>
  <div class="tabs-place"><nav class="tabs" id="tabs" aria-label="Skills">
    ${skills.map((skill, index) => html`<a class="tab" id="tab-${skill.id}" aria-labelledby="label-${skill.id}" aria-describedby="summary-${skill.id}" href="#skill-${skill.id}" data-skill="${skill.id}" data-ship="${index % LIVERIES}"${isFirst(index)}><span class="tab-ship">${miniature(index)}</span><span class="tab-copy"><span class="tab-name" id="label-${skill.id}">${displayName(skill.id)}</span><span class="tab-description" id="summary-${skill.id}">${summary(skill)}</span></span></a>
    `)}
  </nav></div>
  <div class="stage" id="stage" tabindex="-1">
    <a class="back-to-skills" href="#skills">↑ All skills</a>
    <div class="sky" aria-hidden="true">
      <svg class="escorts" viewBox="0 0 2400 420">${ESCORTS.map(([kind, x, y, width]) => raw(`<use href="#ship-${kind % Math.max(1, skills.length)}" x="${x}" y="${y}" width="${width}" height="${Math.round(width * 0.325)}"/>`))}</svg>
      <div class="formation" id="formation">
        ${skills.map((skill, index) => html`<div class="berth" data-skill="${skill.id}" data-ship="${index % LIVERIES}"${isFirst(index)}>${ship(index)}</div>
        `)}
      </div>
    </div>
    ${skills.map(writeSkill)}
  </div>
</section>`
}

/**
 * One skill in full. Its id is the address people can link to. `.skill-preview` is
 * where the skill shows its own style. Empty, it takes no room. — Claude Opus 5.6
 */
function displayName(id) {
  if (id === 'whats-next') return 'What’s Next'
  return id.split('-').map(word => word[0].toUpperCase()+word.slice(1)).join(' ')
}

// Plain-language examples accompany the original search metadata in each panel.
function benefit(skill) {
  switch(skill.id) {
    case 'response-preferences': return 'Formats replies and names your chats. See your question above the answer, with key points underlined and links to the files.'
    case 'voice-mode-skill': return 'Gives short spoken answers you can interrupt. Ask for a repeat or send a task to another chat while you keep talking.'
    case 'recover-missed-speech': return 'Finds missing words in recorded dictation. If a sentence gets cut off, your agent can check the original recording or a separate microphone track.'
    case 'whats-next': return 'Suggests which pinned chat to finish or unpin. During a Voice call, ask “What’s next?” to hear one recommendation.'
    case 'learned-user-preferences': return 'Remembers how you like your replies. Your agent keeps your feedback in a private folder and uses it next time.'
    default: return skill.description
  }
}

// The list and setup both use the opening sentence of the same example.
function summary(skill) {
  return benefit(skill).split(/(?<=[.?]) /)[0]
}

function writeSkill(skill, index) {
  const links = linkToSkill(skill)
  const isReady = skill.mode === 'install'
  const fact = (name, value) => html`<div><dt>${name}</dt><dd>${value}</dd></div>`
  return html`<section class="skill wrap" id="skill-${skill.id}" aria-labelledby="name-${skill.id}" data-id="${skill.id}" data-name="${skill.name}" data-label="${displayName(skill.id)}" data-project="${projectOf(skill)}" data-mode="${skill.mode}" data-requires="${skill.requires.join(' ')}" data-platforms="${skill.platforms.join(' ')}" data-ship="${index % LIVERIES}"${isFirst(index)}>
      <h2 class="skill-name" id="name-${skill.id}">${lettering(displayName(skill.id))}</h2>
      <div class="skill-body">
        <i class="projection" aria-hidden="true"></i>
        <div class="skill-preview" data-preview="${skill.id}" role="group" aria-label="Example">${raw(example(skill))}</div>
        <div class="skill-details">
          <p class="skill-about" id="about-${skill.id}" data-description="${skill.description}">${benefit(skill)}</p>
          <dl class="facts">${[
            skill.platforms.length > 0 && fact('Works on', describePlatforms(skill)),
            skill.needs.length > 0 && fact(isReady ? 'Needs' : 'Before you start', html`<ul>${skill.needs.map(need => html`<li>${need}</li>`)}</ul>`),
            skill.requires.length > 0 && fact('Also adds', skill.requires.map(displayName).join(', '))
          ]}</dl>
          <div class="actions">${isReady
            ? html`<button type="button" class="push" data-add="${skill.id}" aria-pressed="false">${icon('plus')}${icon('check')}<span data-add-label>Add to setup</span></button>`
            : html`<span class="with-hint"><a class="push" href="${links.project}">${icon('open')}Project setup</a>${hint('own-setup')}</span>`}
            <a href="${links.file}">Instructions</a>${isReady && html`
            <a href="${links.project}">Project</a>`}</div>
        </div>
      </div>
    </section>
    `
}

/** Choosing skills here puts their ships on the launch line. — Claude Opus 5.6 */
function writeSetup(skills) {
  return html`
<section class="section wrap" id="setup" aria-labelledby="setup-title">
  <div class="section-top">
    <h2 class="heading" id="setup-title">${lettering('Set Up')}</h2>
    <p>Choose your skills, then copy the command or ask your agent. You’ll need Git and Node.js 22 or later. Setup asks before it makes changes.</p>
  </div>
  <div class="launch">
    <form class="choices" id="choices">
      <fieldset>
        <legend>Skills to Add</legend>${hint('already-installed')}
        <p class="note">Already have them? Leave them unchecked.</p>
        <ul class="choice-list">
          ${skills.map((skill, index) => skill.mode === 'install' && html`<li data-ship="${index % LIVERIES}"><label class="choice"><input type="checkbox" name="skill" value="${skill.id}"><span class="choice-ship">${miniature(index)}</span><span class="choice-text"><span class="choice-name">${displayName(skill.id)}</span><span class="choice-about">${summary(skill)}</span><span class="choice-note" data-note="${skill.id}" hidden></span></span><span class="tick">${icon('check')}</span></label></li>
          `)}
        </ul>
      </fieldset>
      <fieldset>
        <legend>Operating System</legend>
        <div class="switch">
          ${Object.entries(PLATFORM_NAMES).map(([platform, name], index) => html`<label><input type="radio" name="platform" value="${platform}"${index === 0 ? raw(' checked') : ''}><span>${name}</span></label>
          `)}
        </div>
      </fieldset>
      <div class="field"><label class="toggle"><input type="checkbox" id="startup" checked><span class="tick">${icon('check')}</span><span>Use it in every chat</span></label>${hint('every-chat')}</div>
      <div class="field"><label class="field-name" for="codex-folder">Codex folder</label>${hint('codex-folder')}<input type="text" class="line" id="codex-folder" placeholder="~/.codex" autocomplete="off" autocapitalize="off" spellcheck="false"></div>
    </form>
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
    ['You Ask', 'Ask for a shorter answer, a clearer layout or help during a call.'],
    ['It Finds the Skill', 'Master Agent Instructions looks for matching communication skills on your computer. You can include your own private skills.'],
    ['Your Agent Opens It', 'Your agent follows the original instructions where they’re installed. Edit a skill there and the next chat gets your changes.']
  ]
  return html`
<section class="section wrap" id="how" aria-labelledby="how-title">
  <div class="section-top"><h2 class="heading" id="how-title">${lettering('How It Works')}</h2></div>
  <ol class="steps">
    ${steps.map(([name, text]) => html`<li><i class="waypoint" aria-hidden="true"></i><h3>${name}</h3><p>${text}</p></li>
    `)}
  </ol>
  <h3 id="sample-title">What Your Agent Sees</h3>
  <pre class="terminal sample" tabindex="0" role="region" aria-labelledby="sample-title"><code>${writeSample(skills, examples[0] ?? '')}</code></pre>
  <h3>Things to Ask Your Agent</h3>
  <ul class="slips">
    ${writePrompts(skills, examples).map(prompt => html`<li class="slip copyable"><p data-copy-text>${prompt}</p>${COPY_BUTTON}</li>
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
    addCommand: 'node ~/.codex/skills/master-agent-instructions/scripts/master.mjs add',
    width: 76
  })
}

function writePrompts(skills, examples) {
  const added = skills.find(skill => skill.mode === 'install' && !skill.requires.length)
  return [
    examples[0] && `Which of my skills could help me ${examples[0]}?`,
    examples[1] && `Is there a public skill that can ${examples[1]}? Show me what adding it would change.`,
    'Which communication skills do I already have?',
    'Update the skills I added and tell me what changed.',
    'Show me which skills my Voice setup needs.',
    added && `Remove ${added.id}, but keep the folder in case I want it back.`
  ].filter(Boolean)
}

function writeHelp() {
  return html`
<section class="section wrap" id="help" aria-labelledby="help-title">
  <div class="section-top"><h2 class="heading" id="help-title">${lettering('Help')}</h2></div>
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

/** The page ends over a planet. Every other site is a world above its horizon. — Claude Opus 5.6 */
function writeFooter() {
  return html`
<footer class="landfall">
  <ul class="worlds wrap" data-ethan-links>
    <template><li><a class="world"><i class="orb" aria-hidden="true"></i><span data-label></span></a></li></template>
    ${WORLDS.map(({ name, address }) => html`<li><a class="world" href="${address}"><i class="orb" aria-hidden="true"></i><span>${name}</span></a></li>
    `)}
  </ul>
  <script defer src="${footer.source}"></script>
  <div class="planet">
    <i class="daybreak" aria-hidden="true"></i>
    <div class="footer wrap">
      <p>Made by Ethan S-K</p>
      <p class="footer-links"><a href="${REPOSITORY}/blob/main/LICENSING.md">Licence</a> <a href="${REPOSITORY}">Source</a></p>
    </div>
  </div>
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
<meta name="theme-color" content="#02040a">
<link rel="icon" href="${asset('art/favicon.svg')}" type="image/svg+xml">
<link rel="apple-touch-icon" href="${asset('art/icon.png')}">
<link rel="stylesheet" href="${asset('styles.css')}">${head}
</head>
<body>
<div class="deep" aria-hidden="true"><i class="nebula nebula-ice"></i><i class="nebula nebula-violet"></i><i class="nebula nebula-ember"></i></div>${body}
</body>
</html>`}\n`.replace(/^[ \t]+$/gm, '')
}

/**
 * Writes text in the display lettering. The shapes are only a picture, so the real
 * words go beside them. A word the lettering can't draw stays as text.
 * — Claude Opus 5.6
 */
function lettering(text, { className = '', isSpoken = true } = {}) {
  const words = text.split(/[\s-]+/).filter(Boolean).map(word => {
    const drawn = drawWord(word)
    if (!drawn) return html`<span class="plain-word">${word}</span>`
    const width = Math.round(drawn.width)
    return raw(`<svg viewBox="0 0 ${width} 100" width="${width}" height="100"><path fill-rule="evenodd" d="${drawn.d}"/></svg>`)
  })
  return html`${isSpoken && html`<span class="unseen">${text}</span>`}<span class="letters${className && ` ${className}`}" aria-hidden="true">${words}</span>`
}

/** Shapes and colours used more than once. Browsers ignore gradients inside anything hidden, so it has no size instead. — Claude Opus 5.6 */
function writeFleetDrawings(skills) {
  return raw(`<svg class="drawings" width="0" height="0" aria-hidden="true"><defs>${FLEET_DEFS}
<linearGradient id="mark-face" x2="0" y2="1"><stop stop-color="#fff"/><stop offset=".45" stop-color="#d3e8fb"/><stop offset="1" stop-color="#7fa6cf"/></linearGradient>
<linearGradient id="mark-warmth"><stop offset=".35" stop-color="#ff8a2b" stop-opacity="0"/><stop offset="1" stop-color="#ff7a1f" stop-opacity=".62"/></linearGradient>
<linearGradient id="mark-glint" x2="1" y2=".25"><stop stop-color="#fff" stop-opacity="0"/><stop offset=".5" stop-color="#fff" stop-opacity=".95"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient>
<pattern id="mark-plates" width="97" height="50" patternUnits="userSpaceOnUse"><path d="M0 25.5H97M0 49.5H61M61 25.5V50M23 0V25M97 0V25" fill="none" stroke="#0c2340" stroke-opacity=".3" stroke-width=".8"/><path d="M23 0H61V25H23ZM61 26H97V49H61Z" fill="#0c2340" fill-opacity=".07"/></pattern>
${skills.map((skill, index) => `<symbol id="ship-${index}" viewBox="${SHIP_BOX}" overflow="visible">${drawSilhouette(index)}</symbol>`).join('\n')}</defs></svg>`)
}

function ship(index) {
  return raw(`<svg class="ship" viewBox="${SHIP_BOX}">${drawShip(index)}</svg>`)
}

function miniature(index) {
  return raw(`<svg viewBox="${SHIP_BOX}" aria-hidden="true"><use href="#ship-${index}"/></svg>`)
}

/** Marks what's shown before a script or a visitor picks something. — Claude Opus 5.6 */
function isFirst(index) {
  return index === 0 && raw(' data-current')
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

export const SITE_URL = 'https://ethansk.github.io/master-agent-instructions/'

const TAGLINE = 'Choose how your agent replies in text and Voice, remembers your preferences and helps you organise chats'
const SUMMARY = `${TAGLINE}. One skill points to the instructions you choose. Each stays in its own folder.`

// Links in the footer. Any number fits, and each one gets its own planet.
const WORLDS = footer.links.map(([name,address])=>({name,address}))

// The only shared resource is the footer from the same Pages host.
export const SECURITY_POLICY = "default-src 'none'; script-src 'self' https://ethansk.github.io/agentic-system/footer.js; style-src 'self'; img-src 'self'; font-src 'self'; base-uri 'none'; form-action 'none'"

// Requests in ordinary words. The build leaves out any that no longer match a skill.
export const EXAMPLES = [
  'make replies easier to scan',
  'recover missed dictation',
  'answer in live Voice',
  'what should I do next'
]

// How many liveries styles.css has. Later skills start again from the first.
const LIVERIES = 5

// The thickness of the name, from the far edge to the face.
const MARK_SIDES = ['#010208', '#03070f', '#061020', '#0a1a32', '#102848', '#1a3c66', '#2c5a8f']

// Small ships far behind the one on show: which outline, then x, y and width.
const ESCORTS = [[1, 60, 60, 210], [3, 420, 170, 130], [0, 760, 40, 280], [4, 1180, 190, 150], [2, 1460, 70, 200], [3, 1800, 30, 120], [0, 1990, 180, 190], [1, 2250, 90, 110]]

const ARMADA = raw(`<div class="armada" aria-hidden="true"><div class="armada-move" id="armada"><div class="armada-image"><i class="fire fire-top"></i><i class="fire fire-middle"></i><i class="fire fire-low"></i><i class="sunrise"></i></div></div></div>`)

const ICON_SHAPES = {
  copy: '<rect x="6" y="6" width="7.5" height="7.5" rx="1.6"/><path d="M10.2 3.6V3.4A1.4 1.4 0 0 0 8.8 2H3.9A1.9 1.9 0 0 0 2 3.9v4.9a1.4 1.4 0 0 0 1.4 1.4h.2"/>',
  check: '<path d="M3 8.6 6.4 12 13 4.4"/>',
  plus: '<path d="M8 3v10M3 8h10"/>',
  open: '<path d="M4.6 11.4 11.4 4.6M5.8 4.6h5.6v5.6"/>',
  close: '<path d="m4 4 8 8M12 4l-8 8"/>',
  pause: '<path d="M5.6 3.4v9.2M10.4 3.4v9.2"/>',
  play: '<path d="M5 3.2v9.6L12.8 8Z"/>'
}

const ICONS = raw(`<svg hidden aria-hidden="true">${Object.entries(ICON_SHAPES).map(([name, shape]) => `<symbol id="icon-${name}" viewBox="0 0 16 16">${shape}</symbol>`).join('')}</svg>`)

const COPY_BUTTON = html`<button type="button" class="key" data-copy>${icon('copy')}${icon('check')}<span data-copy-label>Copy</span></button>`
