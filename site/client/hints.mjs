// Shows a Help entry beside the control it explains.
//
// The ? buttons open a copy of the entry from the Help section, so each answer is
// written once. It opens on hover and keyboard focus. People can move into it,
// select text and use links. Clicking ? keeps it open, which is also how it works
// on a touch screen. Escape or a click outside closes it. Without scripts, ? is a
// plain link to the entry. — Claude Opus 5.6

export function setUpHints(tip, title, text) {
  const canFloat = typeof tip.showPopover === 'function'
  let trigger = null
  let isPinned = false
  let isReturningFocus = false
  let leaving = 0

  if (canFloat) tip.hidden = false
  else tip.removeAttribute('popover')
  for (const button of document.querySelectorAll('[data-help]')) button.setAttribute('role', 'button')

  document.addEventListener('pointerover', event => {
    if (event.pointerType !== 'mouse') return
    const button = findTrigger(event.target)
    if (button) open(button)
    else if (tip.contains(event.target)) clearTimeout(leaving)
  })
  document.addEventListener('pointerout', event => {
    if (event.pointerType !== 'mouse' || !trigger || isPinned) return
    if (!belongs(event.target) || belongs(event.relatedTarget)) return
    // Long enough to cross the gap between the button and the text.
    clearTimeout(leaving)
    leaving = setTimeout(() => close(), 220)
  })
  document.addEventListener('focusin', event => {
    if (isReturningFocus) return
    const button = findTrigger(event.target)
    if (button && button.matches(':focus-visible')) open(button)
    else if (trigger && !isPinned && !belongs(event.target)) close()
  })
  document.addEventListener('click', event => {
    const button = findTrigger(event.target)
    if (!button) {
      if (trigger && !tip.contains(event.target)) close()
      return
    }
    event.preventDefault()
    if (button === trigger && isPinned) return close()
    open(button)
    isPinned = true
  })
  document.addEventListener('keydown', event => {
    if (event.key === ' ' && findTrigger(event.target)) {
      event.preventDefault()
      event.target.click()
    }
    if (event.key !== 'Escape' || !trigger) return
    event.preventDefault()
    const button = trigger
    const hadFocus = tip.contains(document.activeElement)
    close()
    if (!hadFocus) return
    // Focus normally opens a tip, so it would come straight back without this.
    isReturningFocus = true
    button.focus()
    isReturningFocus = false
  })
  window.addEventListener('resize', () => {
    if (trigger) place()
  })

  function open(button) {
    clearTimeout(leaving)
    if (button === trigger && tip.isConnected) return
    close()
    const entry = document.getElementById(`help-${button.dataset.help}`)
    if (!entry) return
    title.textContent = entry.querySelector('h3').textContent
    text.replaceChildren(...entry.querySelector('.help-text').cloneNode(true).children)
    // Right after its button, so Tab goes from one into the other.
    button.after(tip)
    if (canFloat) tip.showPopover()
    else tip.hidden = false
    trigger = button
    trigger.setAttribute('aria-expanded', 'true')
    trigger.setAttribute('aria-describedby', tip.id)
    place()
  }

  function close() {
    clearTimeout(leaving)
    if (!trigger) return
    trigger.removeAttribute('aria-expanded')
    trigger.removeAttribute('aria-describedby')
    trigger = null
    isPinned = false
    if (!canFloat) tip.hidden = true
    else if (tip.isConnected && tip.matches(':popover-open')) tip.hidePopover()
  }

  /** Keeps the whole tip on screen, below the button when there's room. — Claude Opus 5.6 */
  function place() {
    const { left, top } = placeTip(trigger.getBoundingClientRect(), { width: tip.offsetWidth, height: tip.offsetHeight }, { width: document.documentElement.clientWidth, height: innerHeight })
    // Without popovers the tip sits inside its parent, so that offset comes off again.
    const parent = canFloat ? { left: -scrollX, top: -scrollY } : (tip.offsetParent ?? document.body).getBoundingClientRect()
    tip.style.left = `${left - parent.left}px`
    tip.style.top = `${top - parent.top}px`
  }

  function findTrigger(target) {
    return target instanceof Element ? target.closest('[data-help]') : null
  }

  function belongs(target) {
    return target instanceof Node && (tip.contains(target) || trigger.contains(target))
  }
}

/** Works out where a tip goes, measured from the top left of the window. — Claude Opus 5.6 */
export function placeTip(button, tip, screen) {
  const left = button.left + button.width / 2 - tip.width / 2
  const below = button.bottom + GAP
  const above = button.top - GAP - tip.height
  const fitsBelow = below + tip.height <= screen.height - EDGE
  return {
    left: Math.max(EDGE, Math.min(left, screen.width - tip.width - EDGE)),
    top: fitsBelow || above < EDGE ? below : above
  }
}

const GAP = 6
const EDGE = 12
