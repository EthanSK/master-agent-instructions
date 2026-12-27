// A small stand-in for a browser, so tests can run the page's real code on its real HTML.
//
// It covers only what site/client uses: finding elements, events, focus, forms and
// popovers. A full browser copy such as jsdom would be the project's only
// dependency. This can't check how the page looks. tests/helpers/page.mjs adds
// sizes and positions worked out from styles.css, which is enough to follow the
// cord. An unknown selector throws, so a gap here can't pass as a working page.
// — Claude Opus 5.6

export class SmallNode {
  parentNode = null

  get parentElement() {
    return this.parentNode instanceof SmallElement && !(this.parentNode instanceof SmallDocument) ? this.parentNode : null
  }

  remove() {
    if (!this.parentNode) return
    this.parentNode.childNodes = this.parentNode.childNodes.filter(node => node !== this)
    this.parentNode = null
  }

  contains(other) {
    for (let node = other; node; node = node.parentNode) if (node === this) return true
    return false
  }
}

class SmallText extends SmallNode {
  constructor(data) {
    super()
    this.data = data
  }

  get textContent() {
    return this.data
  }

  cloneNode() {
    return new SmallText(this.data)
  }
}

export class SmallElement extends SmallNode {
  childNodes = []
  attributes = new Map()
  style = {setProperty(name,value){this[name]=String(value)}}
  rect = null
  selectionStart = null
  selectionEnd = null
  #listeners = []
  #value = null
  #checked = null

  constructor(name, document) {
    super()
    this.localName = name
    this.ownerDocument = document
    this.dataset = new Proxy({}, {
      get: (_, key) => this.getAttribute(toDataName(key)) ?? undefined,
      set: (_, key, value) => (this.setAttribute(toDataName(key), value), true),
      deleteProperty: (_, key) => (this.removeAttribute(toDataName(key)), true),
      has: (_, key) => this.hasAttribute(toDataName(key))
    })
  }

  getAttribute(name) { return this.attributes.get(name) ?? null }
  setAttribute(name, value) { this.attributes.set(name, String(value)) }
  removeAttribute(name) { this.attributes.delete(name) }
  hasAttribute(name) { return this.attributes.has(name) }
  toggleAttribute(name, force = !this.hasAttribute(name)) {
    if (force) this.setAttribute(name, '')
    else this.removeAttribute(name)
  }

  get id() { return this.getAttribute('id') ?? '' }
  get name() { return this.getAttribute('name') ?? '' }
  get className() { return this.getAttribute('class') ?? '' }
  set className(value) { this.setAttribute('class', value) }
  get hidden() { return this.hasAttribute('hidden') }
  set hidden(value) { this.toggleAttribute('hidden', Boolean(value)) }
  get disabled() { return this.hasAttribute('disabled') }
  set disabled(value) { this.toggleAttribute('disabled', Boolean(value)) }
  get tabIndex() { return Number(this.getAttribute('tabindex') ?? 0) }
  set tabIndex(value) { this.setAttribute('tabindex', value) }
  get placeholder() { return this.getAttribute('placeholder') ?? '' }
  set placeholder(value) { this.setAttribute('placeholder', value) }
  get value() { return this.#value ?? this.getAttribute('value') ?? '' }
  set value(value) { this.#value = String(value) }
  get checked() { return this.#checked ?? this.hasAttribute('checked') }
  set checked(value) { this.#checked = Boolean(value) }

  get children() { return this.childNodes.filter(node => node instanceof SmallElement) }
  get isConnected() { return this.ownerDocument.contains(this) }
  get textContent() { return this.childNodes.map(node => node.textContent).join('') }
  set textContent(text) { this.replaceChildren(String(text)) }

  append(...nodes) { this.#insert(this.childNodes.length, nodes) }
  replaceChildren(...nodes) {
    for (const node of [...this.childNodes]) node.remove()
    this.append(...nodes)
  }
  after(...nodes) {
    for (const node of nodes) node.remove()
    this.parentNode.#insert(this.parentNode.childNodes.indexOf(this) + 1, nodes)
  }
  #insert(at, nodes) {
    const ready = nodes.map(node => (typeof node === 'string' ? new SmallText(node) : node))
    for (const node of ready) node.remove()
    this.childNodes.splice(Math.min(at, this.childNodes.length), 0, ...ready)
    for (const node of ready) node.parentNode = this
  }
  cloneNode(isDeep) {
    const copy = new SmallElement(this.localName, this.ownerDocument)
    copy.attributes = new Map(this.attributes)
    if (isDeep) copy.append(...this.childNodes.map(node => node.cloneNode(true)))
    return copy
  }

  matches(selector) { return selector.split(',').some(part => matchesPart(this, part.trim())) }
  closest(selector) {
    for (let node = this; node instanceof SmallElement; node = node.parentNode) if (node.matches(selector)) return node
    return null
  }
  querySelectorAll(selector) {
    const found = []
    const visit = element => {
      for (const child of element.children) {
        if (child.matches(selector)) found.push(child)
        visit(child)
      }
    }
    visit(this)
    return found
  }
  querySelector(selector) { return this.querySelectorAll(selector)[0] ?? null }

  addEventListener(type, handler, { once = false } = {}) { this.#listeners.push({ type, handler, once }) }
  dispatch(type, details = {}) {
    const event = {
      type, target: this, key: '', pointerType: '', relatedTarget: null, defaultPrevented: false, ...details,
      preventDefault() { this.defaultPrevented = true }
    }
    // pointerenter and pointerleave reach only the element itself.
    const stops = type.endsWith('enter') || type.endsWith('leave')
    for (let node = this; node; node = stops ? null : node.parentNode ?? (node === this.ownerDocument ? this.ownerDocument.window : null)) node.runListeners(event)
    return event
  }
  runListeners(event) {
    for (const listener of [...this.#listeners]) {
      if (listener.type !== event.type) continue
      if (listener.once) this.#listeners.splice(this.#listeners.indexOf(listener), 1)
      listener.handler(event)
    }
  }

  scrollIntoView() {
    this.ownerDocument.lastScrollTarget = this
  }

  /** Focuses the way a keyboard does, unless a pointer was used last. — Claude Opus 5.6 */
  focus() {
    const document = this.ownerDocument
    if (document.activeElement === this || this.disabled) return
    document.activeElement = this
    this.dispatch('focusin')
  }
  blur() {
    if (this.ownerDocument.activeElement === this) this.ownerDocument.activeElement = this.ownerDocument.body
  }
  select() {}
  setSelectionRange(start, end) {
    this.selectionStart = start
    this.selectionEnd = end
  }
  click() {
    if (this.disabled) return undefined
    const event = this.dispatch('click')
    const type = this.localName === 'input' ? this.getAttribute('type') : ''
    if (type === 'checkbox') this.checked = !this.checked
    else if (type === 'radio') {
      for (const other of this.ownerDocument.querySelectorAll(`input[name="${this.name}"]`)) other.checked = other === this
    } else return event
    this.dispatch('input')
    return event
  }

  getBoundingClientRect() {
    const { left = 0, top = 0, width = 0, height = 0 } = this.rect ?? {}
    const y = top - this.ownerDocument.scrolled
    return { left, top: y, width, height, right: left + width, bottom: y + height }
  }
  get offsetHeight() { return this.getBoundingClientRect().height }
  get offsetWidth() { return this.getBoundingClientRect().width }

  showPopover() { this.ownerDocument.openPopovers.add(this) }
  hidePopover() { this.ownerDocument.openPopovers.delete(this) }
}

export class SmallDocument extends SmallElement {
  openPopovers = new Set()
  scrolled = 0
  isUsingKeyboard = true

  constructor() {
    super('#document', null)
    this.ownerDocument = this
    this.window = new SmallElement('#window', this)
  }

  get documentElement() { return this.children.find(child => child.localName === 'html') }
  get body() { return this.documentElement.children.find(child => child.localName === 'body') }
  getElementById(id) { return this.querySelector(`#${id}`) }
  createElement(name) { return new SmallElement(name, this) }
}

/** Reads finished HTML. It's strict: a tag left open or closed twice is an error. — Claude Opus 5.6 */
export function parseHtml(html) {
  const document = new SmallDocument()
  const open = [document]
  let at = html.match(/^<!doctype html>\s*/)[0].length
  for (const match of html.matchAll(/<!--[^]*?-->|<(\/?)([a-zA-Z][\w-]*)((?:\s+[\w:-]+(?:="[^"]*")?)*)\s*(\/?)>/g)) {
    if (match.index < at) continue
    addText(html.slice(at, match.index))
    at = match.index + match[0].length
    const [, isEnd, name, attributes, isEmpty] = match
    if (!name) continue
    if (isEnd) {
      const element = open.pop()
      if (element.localName !== name) throw new Error(`<${element.localName}> is closed by </${name}>`)
      continue
    }
    const element = new SmallElement(name, document)
    for (const [, key, value] of attributes.matchAll(/([\w:-]+)(?:="([^"]*)")?/g)) {
      if (element.hasAttribute(key)) throw new Error(`<${name}> has ${key} twice`)
      element.setAttribute(key, decode(value ?? ''))
    }
    open.at(-1).append(element)
    if (!isEmpty && !VOID_ELEMENTS.has(name)) open.push(element)
  }
  addText(html.slice(at))
  if (open.length > 1) throw new Error(`<${open.at(-1).localName}> is never closed`)
  document.activeElement = document.body
  return document

  function addText(text) {
    if (/[<>]/.test(text)) throw new Error(`Couldn't read ${text.trim().slice(0, 80)}`)
    if (text) open.at(-1).append(decode(text))
  }
}

function decode(text) {
  return text.replace(/&(\w+);/g, (whole, name) => {
    if (!(name in ENTITIES)) throw new Error(`Unknown entity ${whole}`)
    return ENTITIES[name]
  })
}

function toDataName(key) {
  return `data-${String(key).replace(/[A-Z]/g, letter => `-${letter.toLowerCase()}`)}`
}

/** Understands `tag#id.class[name="value"]:state` and spaces for “anywhere inside”. — Claude Opus 5.6 */
function matchesPart(element, selector) {
  const steps = selector.match(/(?:\[[^\]]*\]|[^\s[])+/g)
  if (!matchesOne(element, steps.pop())) return false
  if (!steps.length) return true
  const outer = steps.join(' ')
  for (let node = element.parentNode; node instanceof SmallElement; node = node.parentNode) if (matchesPart(node, outer)) return true
  return false
}

function matchesOne(element, selector) {
  let rest = selector
  while (rest) {
    const [text, tag, id, className, attribute, value, state] = rest.match(/^(?:([a-z][\w-]*|\*)|#([\w-]+)|\.([\w-]+)|\[([\w-]+)(?:=["']?([^\]"']*)["']?)?\]|:([\w-]+))/) ?? []
    if (!text) throw new Error(`small-dom.mjs doesn't know the selector ${selector}`)
    rest = rest.slice(text.length)
    if (tag && tag !== '*' && element.localName !== tag) return false
    if (id && element.id !== id) return false
    if (className && !element.className.split(/\s+/).includes(className)) return false
    if (attribute && (value === undefined ? !element.hasAttribute(attribute) : element.getAttribute(attribute) !== value)) return false
    if (state) {
      if (!STATES[state]) throw new Error(`small-dom.mjs doesn't know :${state}`)
      if (!STATES[state](element)) return false
    }
  }
  return true
}

const STATES = {
  checked: element => element.checked,
  disabled: element => element.disabled,
  'focus-visible': element => element.ownerDocument.activeElement === element && element.ownerDocument.isUsingKeyboard,
  'popover-open': element => element.ownerDocument.openPopovers.has(element)
}

const VOID_ELEMENTS = new Set(['meta', 'link', 'img', 'input', 'hr', 'br'])
const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"' }
