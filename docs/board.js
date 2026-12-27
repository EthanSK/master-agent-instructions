// Runs the board: which lamps are lit, which jack is chosen, and where the cord goes.
//
// The board is one listbox. Tab reaches it once, then the arrow keys move between
// jacks the way they look on screen. Tabbing through fifty separate buttons to get
// past the board would be worse than having no board. — Claude Opus 5.6
import { followRoute, makeCord, planRoute } from './cord.js?v=024014a40f'

export function makeBoard({ section, motion, onPick }) {
  const board = section.querySelector('.board')
  const strip = section.querySelector('.strip')
  const jacks = [...board.querySelectorAll('.jack')]
  const jackFor = new Map(jacks.map(jack => [jack.dataset.skill, jack]))
  const cord = makeCord(section.querySelector('.cord'), [...section.querySelectorAll('.spark')], motion)
  const wide = matchMedia('(width >= 62rem)')
  let chosen = null
  let isPlugged = false

  board.addEventListener('click', event => {
    const jack = event.target.closest('.jack')
    if (jack) onPick(jack.dataset.skill)
  })
  board.addEventListener('keydown', event => {
    const next = findNextJack(jacks, event.target.closest('.jack'), event.key)
    if (!next) return
    event.preventDefault()
    next.focus()
    onPick(next.dataset.skill)
  })
  // The route depends on where everything is, so it's measured again after any change
  // of layout. A cord that's already moving carries on to the new place.
  const measureAgain = () => connect({ animate: cord.isMoving() })
  new ResizeObserver(measureAgain).observe(section)
  document.fonts?.ready.then(measureAgain)
  new IntersectionObserver(([entry]) => section.toggleAttribute('data-away', !entry.isIntersecting)).observe(section)

  return {
    show,
    focus: () => (chosen ?? jacks[0]).focus(),
    isWide: () => wide.matches,
    isOnScreen: id => jackFor.has(id) && isInView(jackFor.get(id))
  }

  function show({ matches, skill, isAsked, animate }) {
    board.toggleAttribute('data-asked', isAsked)
    const best = matches[0]?.score ?? 0
    const fits = new Map(matches.map(match => [match.skill.id, match.score >= best * 0.85 ? 3 : match.score >= best * 0.55 ? 2 : 1]))
    chosen = skill ? jackFor.get(skill.id) : null
    isPlugged = Boolean(chosen)
    for (const jack of jacks) {
      const fit = fits.get(jack.dataset.skill)
      if (fit) jack.dataset.fit = fit
      else delete jack.dataset.fit
      jack.setAttribute('aria-selected', String(jack === chosen))
      jack.tabIndex = jack === (chosen ?? jacks[0]) ? 0 : -1
    }
    connect({ animate })
  }

  function connect({ animate }) {
    if (board.hidden) return cord.hide()
    cord.connect(followRoute(isPlugged ? routeTo(chosen) : hangLoose()), { animate })
  }

  function routeTo(jack) {
    const origin = section.getBoundingClientRect()
    const group = jack.closest('.board-group').getBoundingClientRect()
    const socket = jack.querySelector('.socket').getBoundingClientRect()
    const row = getComputedStyle(jack.parentElement)
    const boardLeft = board.getBoundingClientRect().left - origin.left
    const groupLeft = group.left - origin.left
    const isFirst = groupLeft - boardLeft < 2
    const aboveGroup = parseFloat(getComputedStyle(jack.closest('.small-groups') ?? board).rowGap)
    return planRoute({
      start: startOfCord(origin),
      sideX: boardLeft / 2,
      groupX: isFirst ? boardLeft / 2 : groupLeft - parseFloat(getComputedStyle(jack.closest('.small-groups')).columnGap) / 2,
      aboveGroupY: group.top - origin.top - aboveGroup / 2,
      belowRowY: jack.getBoundingClientRect().bottom - origin.top + parseFloat(row.rowGap) / 2,
      end: [socket.left + socket.width / 2 - origin.left, socket.top + socket.height / 2 - origin.top]
    })
  }

  /** With nothing to plug into, the cord hangs down beside the request. — Claude Opus 5.6 */
  function hangLoose() {
    const origin = section.getBoundingClientRect()
    const start = startOfCord(origin)
    const sideX = (board.getBoundingClientRect().left - origin.left) / 2
    return [start, [sideX, start[1]], [sideX, start[1] + 96]]
  }

  function startOfCord(origin) {
    const from = strip.getBoundingClientRect()
    return [from.left - origin.left, from.top + from.height / 2 - origin.top]
  }
}

/** Picks the jack an arrow key leads to. Up and down follow what's on screen, across groups. — Claude Opus 5.6 */
export function findNextJack(jacks, from, key) {
  const at = jacks.indexOf(from)
  if (at === -1) return null
  if (key === 'Home') return jacks[0]
  if (key === 'End') return jacks.at(-1)
  if (key === 'ArrowRight') return jacks[at + 1] ?? null
  if (key === 'ArrowLeft') return jacks[at - 1] ?? null
  if (key !== 'ArrowUp' && key !== 'ArrowDown') return null

  const here = from.getBoundingClientRect()
  const way = key === 'ArrowDown' ? 1 : -1
  let best = null
  for (const jack of jacks) {
    const place = jack.getBoundingClientRect()
    const down = (place.top - here.top) * way
    if (down < here.height / 2) continue
    // The nearest row wins. Within it, the nearest column does.
    const distance = down * 4 + Math.abs(place.left - here.left)
    if (!best || distance < best.distance) best = { jack, distance }
  }
  return best?.jack ?? null
}

/** True when most of an element can be seen. — Claude Opus 5.6 */
export function isInView(element) {
  const { top, bottom, height } = element.getBoundingClientRect()
  return Math.min(bottom, innerHeight) - Math.max(top, 0) > height * 0.6
}
