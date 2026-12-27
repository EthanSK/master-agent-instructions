// Shows the board at work until the visitor starts using it.
//
// It types an example request into the empty field, then lets the page answer it
// the usual way. Nothing about the answers is scripted. It only runs on wide
// screens, where the field, the cord and the ticket can be seen together. It waits
// while someone is reading and stops for good at their first click or key.
// — Claude Opus 5.6

export function startDemo({ section, examples, motion, isWide, isOnScreen, show }) {
  const field = section.querySelector('#ask')
  // Someone who opened a link to one skill came for that skill.
  const status = { isStopped: examples.length < 2 || location.hash.includes('='), isReading: false }
  let at = 0
  let timer = 0

  for (const name of ['pointerdown', 'keydown', 'focusin']) section.addEventListener(name, stop, { once: true })
  for (const area of section.querySelectorAll('.board, .ticket')) {
    area.addEventListener('pointerenter', () => { status.isReading = true })
    area.addEventListener('pointerleave', () => { status.isReading = false })
  }
  wait(FIRST_WAIT, next)

  return { stop }

  function stop() {
    if (status.isStopped) return
    status.isStopped = true
    clearTimeout(timer)
    // Finishes a half-typed example, so the field never keeps part of a sentence.
    if (!field.value && field.placeholder !== examples[at]) show(examples[at])
  }

  function next() {
    if (!canRun()) return wait(1000, next)
    at = chooseNext(examples, at, isOnScreen)
    type(examples[at], 0)
  }

  function type(text, length) {
    // Someone who starts reading half way through still gets the whole sentence.
    if (length < text.length && motion.isOn()) {
      field.placeholder = text.slice(0, length + 1)
      return wait(LETTER_WAIT + (length * 37) % 30, () => type(text, length + 1))
    }
    show(text)
    wait(READING_WAIT, next)
  }

  function canRun() {
    return motion.isOn() && isWide() && !status.isReading && !section.hasAttribute('data-away') && section.dataset.view === 'board'
  }

  function wait(time, then) {
    if (!status.isStopped) timer = setTimeout(then, time)
  }
}

/** Prefers an example whose jack is on screen, so the cord doesn't disappear off the bottom. — Claude Opus 5.6 */
export function chooseNext(examples, at, isOnScreen) {
  const order = examples.map((_, step) => (at + 1 + step) % examples.length).filter(index => index !== at)
  return order.find(index => isOnScreen(examples[index])) ?? order[0]
}

const FIRST_WAIT = 4200
const READING_WAIT = 6400
const LETTER_WAIT = 42
