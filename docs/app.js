// Starts the page and keeps its parts in step.
//
// Every skill is already in the HTML, so this reads them from there instead of
// loading a second data file. A request goes through scripts/lib/match.mjs, the
// same code the installed skill uses. The best match flies into view, and its tab
// and the others that fit light up. scripts/build.mjs copies this file and everything
// it imports into docs/. — Claude Opus 5.6
import { matchSkills } from './match.js?v=c9b2ef98bf'
import { setUpCopyButtons } from './copy.js?v=7f39ff39ab'
import { setUpHints } from './hints.js?v=5b0007b926'
import { makeMotion, pauseOutOfView } from './motion.js?v=bd42dd171b'
import { makeSetup } from './setup.js?v=1274d0b330'
import { makeSpace } from './space.js?v=3459df018f'
import { makeTabs } from './tabs.js?v=5cb5345997'

const find = id => document.getElementById(id)
const ask = find('ask')
const stage = find('stage')
const pinNote = find('pin-note')
const counts = find('status').textContent
const skills = readSkills(stage)

// `request` is what the visitor typed. `picked` is a skill they chose themselves.
// `shown` is the one on screen, which stays when a request matches nothing.
const state = { request: '', picked: '', shown: skills[0] }

const motion = makeMotion(find('motion'), find('motion-label'), () => space.refresh())
// First, so Escape closes an open tip before anything else sees it.
setUpHints(find('tip'), find('tip-title'), find('tip-text'))
setUpCopyButtons(find('announcement'))
const space = makeSpace({ canvas: find('space'), armada: find('armada'), title: find('title'), motion })
const tabs = makeTabs({ list: find('tabs'), stage, onPick: pick })
const setup = makeSetup({ form: find('choices'), skills, onChange: () => setup.markButtons(document) })

const isLinkedToSkill = readAddress() && state.picked
setup.markButtons(document)
render()
space.refresh()
pauseOutOfView(document.querySelectorAll('.armada, .stage, .section, .landfall'))
// A shared link opens on its skill. A reload keeps the place the visitor had reached.
if (isLinkedToSkill && performance.getEntriesByType?.('navigation')[0]?.type === 'navigate') showStage()

ask.addEventListener('input', () => search(ask.value))
ask.addEventListener('keydown', event => {
  if (event.key === 'Escape' && ask.value) {
    event.preventDefault()
    search('')
  }
  if (event.key === 'ArrowDown') {
    event.preventDefault()
    tabs.focus()
  }
})
find('request').addEventListener('submit', event => {
  event.preventDefault()
  // Closes the keyboard on a phone, so there's room for the ship.
  ask.blur()
  if (!state.picked && pinHelpOnly(state.request)) {
    pinNote.focus()
    return
  }
  showStage()
})
find('clear').addEventListener('click', () => {
  search('')
  ask.focus()
})

document.addEventListener('click', event => {
  const button = event.target.closest('[data-example]')
  if (button) {
    search(button.dataset.example)
    ask.focus()
  }
  const add = event.target.closest('[data-add]')
  if (add) setup.toggle(add.dataset.add)
})
document.addEventListener('keydown', event => {
  const isTyping = event.target.closest?.('input, textarea, select, [contenteditable]')
  if (event.key !== '/' || isTyping || event.metaKey || event.ctrlKey || event.altKey) return
  event.preventDefault()
  ask.focus()
  ask.select()
})
window.addEventListener('hashchange', () => {
  if (!readAddress()) return
  render()
  if (state.picked) showStage()
})
// So Back returns to what was last on screen, even right after a change.
window.addEventListener('pagehide', writeAddress)

/** Shows what fits a typed request. — Claude Opus 5.6 */
function search(request) {
  state.request = request
  state.picked = ''
  if (ask.value !== request) ask.value = request
  render()
}

/** Flies to a skill the visitor chose from the tabs. — Claude Opus 5.6 */
function pick(id, preview = true) {
  state.picked = id
  render()
  // Arrow keys keep the selected row in sight. Activating it opens its example.
  if (preview) showStage()
}

function showStage() {
  stage.focus({ preventScroll: true })
  stage.scrollIntoView({ block: 'start' })
}

// A passing mention of pinning in a public skill doesn't make it a pinning tool.
function pinHelpOnly(request) {
  return /\bpin(?:s|ning|ned)?\b/i.test(request) && !/\bunpin/i.test(request)
}

function render() {
  const request = state.request.trim()
  const helpOnly = pinHelpOnly(request)
  const matches = request && !helpOnly ? matchSkills(request, skills) : []
  const picked = skills.find(skill => skill.id === state.picked)
  state.shown = picked ?? matches[0]?.skill ?? (request && !helpOnly ? state.shown : skills[0])

  pinNote.hidden = !/\b(?:un)?pin(?:s|ned|ning)?\b/i.test(request)
  find('clear').hidden = !ask.value
  find('advice').hidden = !request || helpOnly || matches.length > 0
  const travel = tabs.show({ skill: state.shown, matches })
  if (travel) space.surge(travel)
  finishAfterPause(describeResults(request, matches))
}

function describeResults(request, matches) {
  if (!request) return counts
  if (pinHelpOnly(request)) return 'About pinning'
  if (!matches.length) return 'No skills found'
  const best = matches[0].skill.label
  return matches.length === 1 ? `1 skill fits. It’s ${best}` : `${matches.length} skills fit. Closest is ${best}`
}

/**
 * Updates the count and the address once things stop changing. Screen readers then
 * say one result, not one for every letter. Browsers also limit how often a page can
 * change its address. Safari allows 100 times in 30 seconds, then throws an error, and
 * holding an arrow key would go past that. — Claude Opus 5.6
 */
function finishAfterPause(results) {
  clearTimeout(finishAfterPause.timer)
  finishAfterPause.timer = setTimeout(() => {
    if (find('status').textContent !== results) find('status').textContent = results
    writeAddress()
  }, 400)
}

/**
 * Reads a shared link such as #ask=voice+note or #skill=whats-next. A tab's own link,
 * #skill-whats-next, works too. The part after # is never sent to the server, so what
 * someone types stays on their own computer even when they reload. A question mark
 * would have sent it. — Claude Opus 5.6
 */
function readAddress() {
  const isSkill = id => skills.some(skill => skill.id === id)
  const linked = location.hash.replace(/^#skill-/, '')
  if (linked !== location.hash && isSkill(linked)) {
    state.picked = linked
    return true
  }
  if (!location.hash.includes('=')) return false
  const address = new URLSearchParams(location.hash.slice(1))
  state.request = address.get('ask') ?? ''
  state.picked = isSkill(address.get('skill')) ? address.get('skill') : ''
  ask.value = state.request
  return true
}

function writeAddress() {
  const address = new URLSearchParams()
  if (state.request.trim()) address.set('ask', state.request.trim())
  if (state.picked) address.set('skill', state.picked)
  const next = String(address) && `#${address}`
  // A plain #setup link stays until there's something else to show.
  if (location.hash === next || (!next && !location.hash.includes('='))) return
  history.replaceState(history.state, '', next || location.pathname + location.search)
}

function readSkills(from) {
  const split = text => text.split(' ').filter(Boolean)
  return [...from.querySelectorAll('.skill')].map(panel => ({
    id: panel.dataset.id,
    name: panel.dataset.name,
    label: panel.dataset.label,
    project: panel.dataset.project,
    mode: panel.dataset.mode,
    requires: split(panel.dataset.requires),
    platforms: split(panel.dataset.platforms),
    description: panel.querySelector('.skill-about').dataset.description
  }))
}
