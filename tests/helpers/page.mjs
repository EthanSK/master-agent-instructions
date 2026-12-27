// Opens the built page in a pretend browser and lets a test use it like a visitor.
//
// tests/page.test.mjs and tests/preview.test.mjs call openPage. The HTML comes from
// the real build and the code is site/client/app.mjs itself. Sizes follow the numbers
// in styles.css, so jacks sit in the same rows and columns as they do on screen.
// tests/site.test.mjs checks that LAYOUT still agrees with it. — Claude Opus 5.6
import { buildSite } from '../../scripts/build.mjs'
import { SmallElement, SmallNode, parseHtml } from './small-dom.mjs'

let pagesOpened = 0

/**
 * Loads the page and starts its script. Everything it adds to the global scope is
 * taken away again after the test, along with any extra `globals`. — Claude Opus 5.6
 */
export async function openPage(t, { html = buildSite().get('index.html').toString(), width = 1440, height = 900, hash = '', reducedMotion = false, platform = 'MacIntel', localStorage = makeStorage(), sessionStorage = makeStorage(), clipboard, globals: extra = {} } = {}) {
  const document = parseHtml(html)
  const location = { hash, pathname: '/master-agent-skill/', search: '', get href() { return `http://127.0.0.1${this.pathname}${this.search}${this.hash}` } }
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
  layOut(document, width)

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
    getComputedStyle: element => readGaps(element),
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
      for (const watcher of viewWatchers) watcher([{ isIntersecting: !isAway }])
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
function layOut(document, width) {
  const place = (element, left, top, w, h) => { element.rect = { left, top, width: w, height: h } }
  const duct = Math.min(44, Math.max(20, width * 0.04))
  const isWide = width >= 992
  const columns = width >= 1216 ? 4 : width >= 640 ? 3 : 2
  const content = Math.min(1248, width - 2 * duct)
  const boardWidth = isWide ? content - 360 - Math.min(48, Math.max(28, width * 0.03)) : content
  const left = (width - content) / 2
  const find = selector => document.querySelector(selector)

  place(find('.strip'), left + 4, 330, boardWidth - 8, 58)
  place(find('.ticket'), isWide ? left + content - 360 : left, isWide ? 290 : 480, isWide ? 360 : content, 430)
  find('.ticket-holder').rect = find('.ticket').rect
  const boardTop = isWide ? 500 : 1010
  const cell = (boardWidth - (columns - 1) * LAYOUT.columnGap) / columns

  const placeGroup = (group, groupLeft, groupTop, groupWidth, groupColumns) => {
    const heading = group.querySelector('.group-name')
    place(heading, groupLeft, groupTop, groupWidth, LAYOUT.heading)
    const jacks = group.querySelectorAll('.jack')
    const firstRow = groupTop + LAYOUT.heading + LAYOUT.headingGap
    jacks.forEach((jack, index) => {
      const x = groupLeft + (index % groupColumns) * (cell + LAYOUT.columnGap)
      const y = firstRow + Math.floor(index / groupColumns) * (LAYOUT.jack + LAYOUT.rowGap)
      place(jack, x, y, cell, LAYOUT.jack)
      place(jack.querySelector('.socket'), x, y + (LAYOUT.jack - LAYOUT.socket) / 2, LAYOUT.socket, LAYOUT.socket)
      // A long name can fill the whole height beside its socket.
      place(jack.querySelector('.jack-label'), x + LAYOUT.socket + LAYOUT.labelGap, y, cell - LAYOUT.socket - LAYOUT.labelGap, LAYOUT.jack)
    })
    const rows = Math.ceil(jacks.length / groupColumns)
    const groupHeight = LAYOUT.heading + LAYOUT.headingGap + rows * LAYOUT.jack + (rows - 1) * LAYOUT.rowGap
    place(group, groupLeft, groupTop, groupWidth, groupHeight)
    return groupHeight
  }

  let y = boardTop
  for (const part of find('.board').children) {
    if (part.className === 'board-group') y += placeGroup(part, left, y, boardWidth, columns) + LAYOUT.groupGap
    else {
      let tallest = 0
      part.children.forEach((group, index) => {
        if (index && index % columns === 0) {
          y += tallest + LAYOUT.groupGap
          tallest = 0
        }
        tallest = Math.max(tallest, placeGroup(group, left + (index % columns) * (cell + LAYOUT.columnGap), y, cell, 1))
      })
      y += tallest + LAYOUT.groupGap
    }
  }
  place(find('.board'), left, boardTop, boardWidth, y - LAYOUT.groupGap - boardTop)
  place(find('.switchboard'), left - duct, 80, content + 2 * duct, y - 80)
  place(find('.tip'), 0, 0, Math.min(368, width - 24), 150)
}

function readGaps(element) {
  const row = element.className === 'jacks' ? LAYOUT.rowGap : LAYOUT.groupGap
  return { rowGap: `${row}px`, columnGap: `${LAYOUT.columnGap}px` }
}

function matchesMedia(query, { width, reducedMotion }) {
  if (query === '(prefers-reduced-motion: reduce)') return reducedMotion
  const [, sign, rem] = query.match(/^\(width (>=|<) (\d+)rem\)$/)
  return sign === '<' ? width < rem * 16 : width >= rem * 16
}

// In pixels, from styles.css.
export const LAYOUT = { heading: 22, headingGap: 11.2, jack: 44, socket: 29.6, labelGap: 9.6, rowGap: 11.2, columnGap: 20, groupGap: 28, cordWidth: 7.6 }
