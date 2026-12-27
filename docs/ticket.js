// Fills in the paper ticket for the skill the cord is plugged into.
//
// The ticket shows a copy of that skill's entry in the list, so both always say the
// same thing. On a small screen it sits above the board. If someone picks a jack
// further down, it would change where they can't see it, so it comes to the bottom
// of the screen until they close it. — Claude Opus 5.6
import { isInView } from './board.js?v=f09bc70a51'

export function makeTicket({ place, holder, card }) {
  const from = card.querySelector('.ticket-from')
  const name = card.querySelector('.skill-name')
  const body = card.querySelector('#ticket-body')
  const narrow = matchMedia('(width < 62rem)')
  let shownText = `${from.textContent} ${name.textContent}`

  card.querySelector('.ticket-close').addEventListener('click', close)
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && !event.defaultPrevented) close()
  })
  narrow.addEventListener('change', close)

  return { show, bringIntoView }

  /** Shows a skill, or how to find one when nothing fits. — Claude Opus 5.6 */
  function show(skill, origin, { animate }) {
    const title = skill?.id ?? 'No skills found'
    if (`${origin} ${title}` === shownText) return
    const isSameSkill = shownText.endsWith(` ${title}`)
    shownText = `${origin} ${title}`
    from.textContent = origin
    if (isSameSkill) return
    name.textContent = title
    body.replaceChildren(skill ? copyBody(skill.item) : writeAdvice())
    if (!skill) close()
    if (animate) card.dataset.turn = card.dataset.turn === 'a' ? 'b' : 'a'
  }

  function bringIntoView() {
    if (!narrow.matches || holder.hasAttribute('data-sheet') || isInView(card)) return
    // Keeps the ticket's own place the same height, so the board doesn't jump up.
    place.style.minHeight = `${holder.offsetHeight}px`
    holder.setAttribute('data-sheet', '')
  }

  function close() {
    if (!holder.hasAttribute('data-sheet')) return
    const hadFocus = holder.contains(document.activeElement)
    holder.removeAttribute('data-sheet')
    place.style.minHeight = ''
    if (hadFocus) document.querySelector('.jack[aria-selected="true"]')?.focus({ preventScroll: true })
  }
}

function copyBody(item) {
  const copy = item.querySelector('.skill-body').cloneNode(true)
  for (const element of copy.querySelectorAll('[id]')) element.removeAttribute('id')
  return copy
}

function writeAdvice() {
  const advice = document.createElement('p')
  advice.className = 'skill-about'
  advice.textContent = 'Try the name of an app, or a few words about the task.'
  return advice
}
