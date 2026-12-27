// Starts the page and keeps its parts in step.
//
// Every skill is already in the HTML, so this reads them from there instead of
// loading a second data file. A request goes through scripts/lib/match.mjs, the
// same code the installed skill uses, and the result goes to the board, the ticket
// and the list together. scripts/build.mjs copies this file and everything it
// imports into docs/. — Claude Opus 5.6
import { matchSkills } from './match.js?v=73041de3cf'
import { makeBoard } from './board.js?v=f09bc70a51'
import { setUpCopyButtons } from './copy.js?v=7f39ff39ab'
import { startDemo } from './demo.js?v=46e58123fe'
import { setUpHints } from './hints.js?v=5b0007b926'
import { makeList } from './list.js?v=8e365528dc'
import { makeMotion } from './motion.js?v=abf42f80a9'
import { makeSetup } from './setup.js?v=9417cd7f28'
import { makeTicket } from './ticket.js?v=b975838ef4'

const find = id => document.getElementById(id)
const ask = find('ask')
const skills = readSkills(find('list'))
const counts = find('status').textContent

// `request` is what the visitor typed. `picked` is a skill they chose themselves.
// `example` is the request shown in the empty field until they do either.
const state = { request: '', picked: '', view: 'board', example: ask.placeholder }

const motion = makeMotion(find('motion'), find('motion-label'))
// First, so Escape closes an open tip before it closes the ticket underneath.
setUpHints(find('tip'), find('tip-title'), find('tip-text'))
setUpCopyButtons(find('announcement'))
const board = makeBoard({ section: find('switchboard'), motion, onPick: pick })
const list = makeList(find('list'), find('list-matches'))
const ticket = makeTicket({ place: find('ticket-place'), holder: find('ticket-holder'), card: find('ticket') })
const setup = makeSetup({ form: find('choices'), skills, onChange: () => setup.markButtons(document) })

readAddress()
setup.markButtons(document)
render({ animate: false })
const demo = startDemo({
  section: find('switchboard'),
  examples: [...document.querySelectorAll('[data-example]')].map(button => button.dataset.example),
  motion,
  isWide: board.isWide,
  isOnScreen: request => board.isOnScreen(matchSkills(request, skills)[0]?.skill.id),
  show: showExample
})

ask.addEventListener('input', () => search(ask.value))
ask.addEventListener('keydown', event => {
  if (event.key === 'Escape' && ask.value) {
    event.preventDefault()
    search('')
  }
  if (event.key === 'ArrowDown' && state.view === 'board') {
    event.preventDefault()
    board.focus()
  }
})
find('skills').addEventListener('submit', event => {
  event.preventDefault()
  // On a small screen this only closes the keyboard, because the ticket is right below.
  if (board.isWide() && state.view === 'board' && current()) board.focus()
  else ask.blur()
})
find('clear').addEventListener('click', () => {
  search('')
  ask.focus()
})

document.addEventListener('click', event => {
  const example = event.target.closest('[data-example]')
  if (example) search(example.dataset.example)
  const view = event.target.closest('button[data-view]')
  if (view) {
    state.view = view.dataset.view
    render({ animate: false })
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
  if (readAddress()) render()
})
// So Back returns to what was last on screen, even right after a change.
window.addEventListener('pagehide', writeAddress)

/** Shows what fits a typed request. An empty one brings the example back. — Claude Opus 5.6 */
function search(request) {
  demo.stop()
  state.request = request
  state.picked = ''
  if (ask.value !== request) ask.value = request
  render()
}

/** Plugs into a skill the visitor chose on the board. — Claude Opus 5.6 */
function pick(id) {
  demo.stop()
  state.picked = id
  render()
  ticket.bringIntoView()
}

/** Shows an example from the demo, as long as the visitor hasn't started yet. — Claude Opus 5.6 */
function showExample(request) {
  state.example = request
  render()
}

function render({ animate = true } = {}) {
  const request = state.request.trim()
  // Naming a skill always reaches it, so the empty field shows the words that would.
  if (!request) ask.placeholder = state.picked ? `use ${state.picked}` : state.example
  const matches = matchSkills(request || ask.placeholder, skills)
  const skill = current(matches)

  find('switchboard').dataset.view = state.view
  find('board').hidden = state.view !== 'board'
  find('list').hidden = state.view !== 'list'
  for (const button of document.querySelectorAll('button[data-view]')) button.setAttribute('aria-pressed', String(button.dataset.view === state.view))
  find('clear').hidden = !ask.value

  // The board comes last. On a small screen the ticket's height decides where it is.
  list.show(request ? matches : null)
  ticket.show(skill, describeOrigin(skill, request, matches), { animate })
  board.show({ matches, skill, isAsked: Boolean(request), animate })
  finishAfterPause(describeResults(request, matches))
}

function current(matches = matchSkills(state.request.trim() || ask.placeholder, skills)) {
  return skills.find(skill => skill.id === state.picked) ?? matches[0]?.skill ?? null
}

function describeResults(request, matches) {
  if (!request) return counts
  if (!matches.length) return 'No skills found'
  const best = matches[0].skill.id
  return matches.length === 1 ? `1 skill fits. It’s ${best}` : `${matches.length} skills fit. Closest is ${best}`
}

/** Says why the ticket shows this skill. — Claude Opus 5.6 */
function describeOrigin(skill, request, matches) {
  const words = request || state.example
  if (!skill) return `For “${words}”`
  if (state.picked && !request) return `From ${skill.project}`
  const place = matches.findIndex(match => match.skill === skill)
  return place === 0 ? `Closest to “${words}”` : place > 0 ? `Also fits “${words}”` : `From ${skill.project}`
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
 * Reads a shared link such as #ask=short+links or #skill=whats-next. The part
 * after # is never sent to the server, so what someone types stays on their own
 * computer even when they reload. A question mark would have sent it.
 * — Claude Opus 5.6
 */
function readAddress() {
  if (!location.hash.includes('=')) return false
  const address = new URLSearchParams(location.hash.slice(1))
  state.request = address.get('ask') ?? ''
  state.picked = skills.some(skill => skill.id === address.get('skill')) ? address.get('skill') : ''
  state.view = address.get('view') === 'list' ? 'list' : 'board'
  ask.value = state.request
  return true
}

function writeAddress() {
  const address = new URLSearchParams()
  if (state.request.trim()) address.set('ask', state.request.trim())
  if (state.picked) address.set('skill', state.picked)
  if (state.view === 'list') address.set('view', 'list')
  const next = String(address) && `#${address}`
  // A plain #setup link stays until there's something else to show.
  if (location.hash === next || (!next && !location.hash.includes('='))) return
  history.replaceState(history.state, '', next || location.pathname + location.search)
}

function readSkills(from) {
  const split = text => text.split(' ').filter(Boolean)
  return [...from.querySelectorAll('.skill')].map(item => ({
    id: item.dataset.id,
    name: item.dataset.name,
    project: item.dataset.project,
    mode: item.dataset.mode,
    requires: split(item.dataset.requires),
    platforms: split(item.dataset.platforms),
    description: item.querySelector('.skill-about').textContent,
    item
  }))
}
