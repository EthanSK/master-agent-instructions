// Opens the built page in a pretend browser and lets a test use it like a visitor.
//
// tests/page.test.mjs and tests/preview.test.mjs call openPage. The HTML comes from
// the real build. Layout and painting are checked separately in Chrome.
import { buildSite } from '../../scripts/build.mjs'
import { SmallElement, SmallNode, parseHtml } from './small-dom.mjs'

let pagesOpened = 0

/**
 * Loads the page and starts its script. Everything it adds to the global scope is
 * taken away again after the test, along with any extra `globals`. — Claude Opus 5.6
 */
export async function openPage(t, { html = buildSite().get('index.html').toString(), width = 1440, height = 900, hash = '', reducedMotion = false, platform = 'MacIntel', localStorage = makeStorage(), sessionStorage = makeStorage(), clipboard, globals: extra = {} } = {}) {
  const document = parseHtml(html)
  const location = { hash, pathname: '/master-agent-instructions/', search: '', get href() { return `http://127.0.0.1${this.pathname}${this.search}${this.hash}` } }
  const resizeWatchers = []
  const viewWatchers = []
  const frames = new Map()
  const copied = []
  let selected = null
  let addressChanges = 0
  let now = 0
  let frameId = 0

  document.fonts = { ready: Promise.resolve() }
  document.execCommand = () => false
  document.documentElement.clientWidth = width


  const globals = {
    document,
    window: document.window,
    location,
    localStorage,
    sessionStorage,
    Element: SmallElement,
    Node: SmallNode,
    innerHeight: height,
    scrollX: 0,
    scrollY: 0,
    history: {
      state: null,
      replaceState(state, title, address) {
        // Safari's limit is 100 in 30 seconds. No test takes that long.
        if (++addressChanges > 100) throw new Error('The address changed more than 100 times')
        location.hash = address.startsWith('#') ? address : ''
      }
    },
    navigator: { platform, userAgent: '', clipboard: clipboard ?? { writeText: async text => copied.push(text) } },
    matchMedia: query => ({ matches: matchesMedia(query, { width, reducedMotion }), addEventListener() {} }),
    getComputedStyle: () => ({}),
    getSelection: () => ({ selectAllChildren: element => { selected = element } }),
    ResizeObserver: class { constructor(callback) { resizeWatchers.push(callback) } observe() {} },
    IntersectionObserver: class { constructor(callback) { viewWatchers.push(callback) } observe() {} },
    requestAnimationFrame: callback => (frames.set(++frameId, callback), frameId),
    cancelAnimationFrame: id => frames.delete(id),
    ...extra
  }
  const before = Object.keys(globals).map(name => [name, Object.getOwnPropertyDescriptor(globalThis, name)])
  for (const [name, value] of Object.entries(globals)) Object.defineProperty(globalThis, name, { value, configurable: true, writable: true })
  t.mock.timers.enable({ apis: ['setTimeout'] })
  t.mock.method(performance, 'now', () => now)
  t.after(() => {
    for (const [name, descriptor] of before) {
      if (descriptor) Object.defineProperty(globalThis, name, descriptor)
      else delete globalThis[name]
    }
  })
  await import(`../../site/client/app.mjs?page=${++pagesOpened}`)

  const find = selector => {
    const element = document.querySelector(selector)
    if (!element) throw new Error(`The page has no ${selector}`)
    return element
  }
  return {
    document,
    location,
    localStorage,
    sessionStorage,
    copied,
    find,
    text: selector => find(selector).textContent.replace(/\s+/g, ' ').trim(),
    selected: () => selected,
    /** Types into the search field, then waits long enough for the page to answer. — Claude Opus 5.6 */
    ask(request) {
      find('#ask').focus()
      find('#ask').value = request
      find('#ask').dispatch('input')
      this.wait(500)
    },
    press(element, key, details = {}) {
      document.isUsingKeyboard = true
      return element.dispatch('keydown', { key, ...details })
    },
    /** Clicks like a mouse or finger does, with the focus that comes before it. — Claude Opus 5.6 */
    click(element) {
      document.isUsingKeyboard = false
      element.dispatch('pointerdown', { pointerType: 'mouse' })
      element.closest('button, a, input')?.focus()
      const event = element.click()
      this.wait(500)
      return event
    },
    hover(element, from = null) {
      from?.dispatch('pointerout', { pointerType: 'mouse', relatedTarget: element })
      element.dispatch('pointerover', { pointerType: 'mouse', relatedTarget: from })
    },
    leave(element, to = document.body) {
      element.dispatch('pointerout', { pointerType: 'mouse', relatedTarget: to })
    },
    /** Moves the pretend clock in small steps. One big step would skip timers that other timers start. — Claude Opus 5.6 */
    wait(time) {
      for (let left = time; left > 0; left -= 10) t.mock.timers.tick(Math.min(10, left))
    },
    /** Runs animation frames until the time is up. — Claude Opus 5.6 */
    animate(time = 3000) {
      for (const until = now + time; now < until;) {
        now += 16
        const due = [...frames.values()]
        frames.clear()
        for (const frame of due) frame(now)
      }
    },
    resize() {
      for (const watcher of resizeWatchers) watcher()
    },
    scrollAway(isAway) {
      for (const watcher of viewWatchers) watcher([{ target:find('.stage'), isIntersecting: !isAway }])
    },
    cord: () => find('.cord-body').getAttribute('points').split(' ').map(point => point.split(',').map(Number))
  }
}

export function makeStorage(saved = {}) {
  const items = new Map(Object.entries(saved))
  return { getItem: key => items.get(key) ?? null, setItem: (key, value) => items.set(key, String(value)), removeItem: key => items.delete(key), items }
}

/** Lets promises finish without moving the pretend clock. — Claude Opus 5.6 */
export async function settle() {
  for (let turn = 0; turn < 10; turn++) await Promise.resolve()
}

/** Places the parts of the first screen that the cord and the arrow keys depend on. — Claude Opus 5.6 */
function matchesMedia(query, { width, reducedMotion }) {
  if (query === '(prefers-reduced-motion: reduce)') return reducedMotion
  const [, sign, rem] = query.match(/^\(width (>=|<) (\d+)rem\)$/)
  return sign === '<' ? width < rem * 16 : width >= rem * 16
}
