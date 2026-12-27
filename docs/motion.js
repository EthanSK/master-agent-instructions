// Decides when things on the page may move.
//
// It follows the visitor's own reduced motion setting until they use the button at
// the top. That choice then wins, and this browser remembers it. The styles only
// run an animation under data-motion="on", so everything stops together.
// — Claude Opus 5.6

export function makeMotion(button, label) {
  const reduced = matchMedia('(prefers-reduced-motion: reduce)')
  let choice = readChoice()
  update()
  button.hidden = false
  button.addEventListener('click', () => {
    choice = isWanted() ? 'off' : 'on'
    saveChoice(choice)
    update()
  })
  reduced.addEventListener('change', update)

  // Nobody can see a hidden tab, so there's nothing to animate in one.
  return { isOn: () => isWanted() && !document.hidden }

  function isWanted() {
    return choice ? choice === 'on' : !reduced.matches
  }

  function update() {
    document.documentElement.dataset.motion = isWanted() ? 'on' : 'off'
    label.textContent = isWanted() ? 'Pause motion' : 'Play motion'
  }
}

function readChoice() {
  try {
    const saved = localStorage.getItem(STORAGE_KEY)
    return ['on', 'off'].includes(saved) ? saved : ''
  } catch {
    return ''
  }
}

function saveChoice(choice) {
  try {
    localStorage.setItem(STORAGE_KEY, choice)
  } catch {
    // The choice still lasts until the page is closed.
  }
}

const STORAGE_KEY = 'master-agent-skill:motion'
