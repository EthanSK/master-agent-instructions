// Decides when things on the page may move.
//
// It follows the visitor's own reduced motion setting until they use the button at
// the top. That choice then wins, and this browser remembers it. The styles read
// data-motion on <html>, and the scripts ask isOn(), so everything stops together.
// — Claude Opus 5.6

export function makeMotion(button, label, onChange = () => {}) {
  const reduced = matchMedia('(prefers-reduced-motion: reduce)')
  let choice = readChoice()
  update()
  button.hidden = false
  button.addEventListener('click', () => {
    choice = isWanted() ? 'off' : 'on'
    saveChoice(choice)
    update()
    onChange()
  })
  reduced.addEventListener('change', () => {
    update()
    onChange()
  })
  document.addEventListener('visibilitychange', () => onChange())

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

/** Marks the parts that are out of view, so styles.css can stop their animations. — Claude Opus 5.6 */
export function pauseOutOfView(parts) {
  if (typeof IntersectionObserver !== 'function') return
  const watcher = new IntersectionObserver(entries => {
    for (const { target, isIntersecting } of entries) target.toggleAttribute('data-away', !isIntersecting)
  }, { rootMargin: '10%' })
  for (const part of parts) watcher.observe(part)
}

function readChoice() {
  try {
    const saved = (localStorage.getItem(STORAGE_KEY) ?? localStorage.getItem('master-agent-skill:motion'))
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

const STORAGE_KEY = 'master-agent-instructions:motion'
