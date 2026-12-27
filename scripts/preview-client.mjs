// Keeps an open preview tab up to date.
//
// scripts/preview.mjs adds this to the pages it serves. Nothing else loads it, and it
// never goes into docs/. The version a tab really loaded is written in its own HTML.
// This compares that with the last good build, so a tab that was hidden or cut off
// can't take a newer version for its own. New styles are swapped in place. Anything
// else reloads the tab, then puts back where you were. The page already keeps the
// search, skill and view in its address and the setup choices in this tab.
// — Claude Opus 5.6

const { page, code, styles } = document.getElementById('preview-client').dataset
const loaded = { code, styles }
const VIEW_KEY = 'preview:view'
const STEP_KEY = 'preview:step'
let isReloading = false

putBack()
follow()
document.addEventListener('visibilitychange', check)
window.addEventListener('pageshow', event => {
  if (event.persisted) check()
})

/** Listens for new builds. The first message says which one is ready now. — Claude Opus 5.6 */
function follow() {
  const changes = new EventSource('/__preview/changes')
  changes.onmessage = event => update(JSON.parse(event.data))
  changes.onerror = () => {
    // Browsers normally connect again by themselves. Some give up while the server is away.
    if (changes.readyState === EventSource.CLOSED) setTimeout(follow, 1000)
  }
}

/** Asks for the latest version when someone comes back to the tab. — Claude Opus 5.6 */
async function check() {
  if (document.hidden) return
  try {
    const answer = await fetch('/__preview/check')
    update(await answer.json())
  } catch {
    // The preview isn't running. follow() connects once it is.
  }
}

function update({ problem, pages }) {
  if (isReloading) return
  showProblem(problem && `The build failed. This page updates when it works again.\n\n${problem}`)
  const latest = pages[page]
  if (!latest) return
  if (latest.code !== loaded.code) reload(latest.code)
  else if (latest.styles !== loaded.styles) swapStyles(latest.styles)
}

function reload(latest) {
  // If this same step left the tab where it was, doing it again would never end.
  const step = `${loaded.code} to ${latest}`
  if (sessionStorage.getItem(STEP_KEY) === step) return showProblem('This tab couldn’t load the latest version. Refresh it to try again.')
  sessionStorage.setItem(STEP_KEY, step)
  sessionStorage.setItem(VIEW_KEY, JSON.stringify(describeView()))
  isReloading = true
  location.reload()
}

/** The old styles stay until the new ones are ready, so the page never appears without any. — Claude Opus 5.6 */
function swapStyles(address) {
  const findAll = () => document.querySelectorAll('link[rel="stylesheet"]')
  const next = findAll()[0].cloneNode()
  next.setAttribute('href', address)
  next.addEventListener('load', () => {
    // A newer change may have arrived while this one was loading.
    if (loaded.styles !== address) return next.remove()
    for (const link of findAll()) if (link !== next) link.remove()
  })
  findAll()[0].after(next)
  loaded.styles = address
}

function describeView() {
  const active = document.activeElement
  const sheet = document.querySelector('[data-sheet]') && document.querySelector('.jack[aria-selected="true"]')
  const tip = document.querySelector('[data-help][aria-expanded="true"]')
  return {
    address: location.href,
    scroll: [scrollX, scrollY],
    // Pressing these again opens them again.
    opened: [sheet, tip].filter(Boolean).map(describePlace),
    focused: active && active !== document.body && active.matches(':focus-visible') ? describePlace(active) : null,
    // Checkboxes and radio buttons have this too, but it's empty.
    caret: Number.isInteger(active?.selectionStart) ? [active.selectionStart, active.selectionEnd] : null
  }
}

async function putBack() {
  const view = JSON.parse(sessionStorage.getItem(VIEW_KEY) ?? 'null')
  sessionStorage.removeItem(VIEW_KEY)
  if (view?.address !== location.href) return
  const scroll = () => scrollTo({ left: view.scroll[0], top: view.scroll[1], behavior: 'instant' })
  scroll()
  // The first scroll lays the page out, which starts loading its fonts. They change its height.
  await document.fonts.ready
  scroll()
  for (const place of view.opened) findPlace(place)?.click()
  const focused = view.focused && findPlace(view.focused)
  focused?.focus({ preventScroll: true })
  if (view.caret) focused?.setSelectionRange(...view.caret)
}

/** Remembers an element by the nearest ID and the steps down from there. — Claude Opus 5.6 */
function describePlace(element) {
  const steps = []
  for (let node = element; node.parentElement; node = node.parentElement) {
    if (node.id) return { id: node.id, steps }
    steps.unshift([...node.parentElement.children].indexOf(node))
  }
  return { id: '', steps }
}

function findPlace({ id, steps }) {
  return steps.reduce((element, step) => element?.children[step], id ? document.getElementById(id) : document.documentElement)
}

function showProblem(text) {
  document.getElementById('preview-problem')?.remove()
  if (!text) return
  const notice = document.createElement('pre')
  notice.setAttribute('id', 'preview-problem')
  notice.setAttribute('role', 'alert')
  notice.textContent = text
  // Set one by one, because the page's own policy blocks a style attribute.
  Object.assign(notice.style, {
    position: 'fixed', inset: 'auto 1rem 1rem', zIndex: '99', maxHeight: '60vh', overflow: 'auto', margin: '0', padding: '1rem 1.2rem',
    borderRadius: '.5rem', background: '#2b0f0a', color: '#ffe9e2', font: '14px/1.5 ui-monospace, Menlo, Consolas, monospace', whiteSpace: 'pre-wrap'
  })
  document.body.append(notice)
}
