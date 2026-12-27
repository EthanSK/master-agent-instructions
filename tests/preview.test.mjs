// Checks the local preview: what it serves, and how an open tab keeps up with it.
//
// Requests are handed straight to the server's own handler, so nothing listens on a
// port. The tab runs the real reload script in the pretend browser from
// tests/helpers. It still needs one look in a real browser after a change. Run with
// `node --test tests/preview.test.mjs`. — Claude Opus 5.6
import assert from 'node:assert/strict'
import { mkdirSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { dirname, join } from 'node:path'
import stream from 'node:stream'
import { test } from 'node:test'
import { buildSite } from '../scripts/build.mjs'
import { BASE, makePreview, watchSources } from '../scripts/preview.mjs'
import { SITE_URL } from '../site/page.mjs'
import { makeStorage, openPage, settle } from './helpers/page.mjs'
import { makeSandbox } from './helpers/sandbox.mjs'

// Gives each changed file a new version, and each tab its own copy of the script.
let counter = 0

test('it serves the real site at the address GitHub Pages will use', async t => {
  assert.equal(BASE, new URL(SITE_URL).pathname)
  const preview = makePreview({ folder: join(makeSandbox(t).root, 'preview') })
  assert.equal(await preview.build(), '')
  const site = buildSite()

  const home = await get(preview, BASE)
  assert.equal(home.status, 200)
  assert.match(home.body, /content="connect-src 'self'; default-src 'none'/)
  // Without the parts that make it update, it's exactly the page that gets published.
  assert.equal(home.body.replace("connect-src 'self'; ", '').replace(/<script type="module" src="\/__preview\/[^>]*><\/script>\n/, ''), site.get('index.html').toString())

  const types = { css: 'text/css', js: 'text/javascript', png: 'image/png', svg: 'image/svg+xml', webp: 'image/webp' }
  for (const [name, contents] of site) {
    const type = types[name.split('.').at(-1)]
    if (!type) continue
    const { status, headers, body } = await get(preview, `${BASE}${name}?v=anything`)
    assert.equal(status, 200, name)
    assert.ok(headers['Content-Type'].startsWith(type), name)
    assert.equal(headers['Cache-Control'], 'no-store')
    assert.ok(Buffer.from(body).equals(contents), name)
  }

  const lost = await get(preview, `${BASE}some/old/page`)
  assert.equal(lost.status, 404)
  assert.match(lost.body, /<h1[^>]*><span class="unseen">Page Not Found<\/span>/)
  assert.match(lost.body, /data-page="404"/)
  for (const address of ['/', BASE.slice(0, -1)]) assert.deepEqual([(await get(preview, address)).status, (await get(preview, address)).headers.Location], [302, BASE])
  for (const address of ['//', '/%', `${BASE}../package.json`, `${BASE}%2e%2e/package.json`]) assert.equal((await get(preview, address)).status, 404, address)
})

test('a tab hears about each build until it closes', async t => {
  const { preview, next } = previewOf(t)
  await preview.build()
  const tab = follow(preview)
  assert.equal(tab.headers['Content-Type'], 'text/event-stream')
  const [first] = tab.messages
  assert.deepEqual(Object.keys(first.pages).sort(), ['404', 'index'])

  await preview.build()
  assert.deepEqual(tab.messages.at(-1), first, 'building the same files again changes nothing')

  next.files = changeVersion(next.files, 'styles.css')
  await preview.build()
  assert.equal(tab.messages.at(-1).pages.index.code, first.pages.index.code)
  assert.notEqual(tab.messages.at(-1).pages.index.styles, first.pages.index.styles)

  next.files = changeVersion(next.files, 'app.js')
  await preview.build()
  assert.notEqual(tab.messages.at(-1).pages.index.code, first.pages.index.code)
  assert.equal(tab.messages.at(-1).pages['404'].code, first.pages['404'].code, 'the other page has not changed')

  const count = tab.messages.length
  tab.close()
  await preview.build()
  assert.equal(tab.messages.length, count)
})

// Early versions of Node 22 don't have duplexPair.
test('Node’s own server can use it, and a dropped connection is forgotten', { skip: !stream.duplexPair }, async t => {
  const { preview } = previewOf(t)
  await preview.build()
  const writes = []
  const server = createServer((request, response) => {
    writes.push(t.mock.method(response, 'write').mock)
    preview.handle(request, response)
  })
  // The two ends of this connection are in memory, so no port is opened.
  const request = async (address, isReady) => {
    const [browser, socket] = stream.duplexPair()
    let text = ''
    browser.setEncoding('utf8').on('data', chunk => { text += chunk })
    server.emit('connection', socket)
    browser.write(`GET ${address} HTTP/1.1\r\nHost: localhost\r\n\r\n`)
    await until(() => isReady(text))
    return { text, socket }
  }

  const page = await request(BASE, text => text.includes('</html>'))
  assert.match(page.text, /^HTTP\/1\.1 200 OK\r\nContent-Type: text\/html; charset=utf-8\r\nCache-Control: no-store\r\n/)
  const { text, socket } = await request('/__preview/changes', text => text.includes('data: '))
  assert.match(text, /^HTTP\/1\.1 200 OK\r\nContent-Type: text\/event-stream\r\n/)
  const [, changes] = writes
  const before = changes.callCount()
  await preview.build()
  assert.equal(changes.callCount(), before + 1, 'an open tab hears about it')
  socket.destroy()
  await new Promise(setImmediate)
  await preview.build()
  assert.equal(changes.callCount(), before + 1, 'a closed one is not written to')
})

test('changes that arrive during a build cause one more, not one each', async t => {
  const waiting = []
  const { folder, next } = previewOf(t)
  const preview = makePreview({ folder, runBuild: async folder => {
    await new Promise(resolve => waiting.push(resolve))
    return next.runBuild(folder)
  } })
  const builds = [preview.build(), preview.build(), preview.build()]
  assert.equal(waiting.length, 1)
  waiting[0]()
  await until(() => waiting.length === 2)
  waiting[1]()
  await Promise.all(builds)
  assert.equal(waiting.length, 2)
})

test('a broken build leaves the last good page up and says what went wrong', async t => {
  const { preview, next } = previewOf(t)
  await preview.build()
  const tab = await openTab(t, preview)
  const notice = () => tab.page.document.querySelector('#preview-problem')?.textContent
  next.problem = 'SyntaxError: Unexpected token'
  await preview.build()
  await settle()
  assert.match(notice(), /^The build failed\. This page updates when it works again\.\n\nSyntaxError: Unexpected token$/)
  assert.equal((await get(preview, BASE)).status, 200)

  // Fixed by putting things back, so the tab already has the right version.
  next.problem = ''
  await preview.build()
  await settle()
  assert.equal(notice(), undefined)
  assert.equal(tab.reloads, 0)
})

test('a preview that starts with a broken build recovers without a refresh', async t => {
  const { preview, next } = previewOf(t)
  next.problem = 'SyntaxError: Unexpected token'
  await preview.build()
  const { status, body } = await get(preview, BASE)
  assert.equal(status, 200)
  assert.match(body, /data-page="index" data-code=""/)
  next.problem = ''
  await preview.build()
  assert.match(follow(preview).messages[0].pages.index.code, /^\w{12}$/, 'which differs from the empty one the tab has')
})

test('new code reloads the tab, then puts back where you were', async t => {
  const { preview, next } = previewOf(t)
  await preview.build()
  const sessionStorage = makeStorage()
  let hash = ''
  await t.test('before', async t => {
    const tab = await openTab(t, preview, { sessionStorage })
    const { page } = tab
    page.ask('short links')
    page.click(page.find('.choices [data-help="codex-folder"]'))
    const folder = page.find('#codex-folder')
    page.document.isUsingKeyboard = true
    folder.focus()
    folder.value = '~/work'
    folder.dispatch('input')
    folder.setSelectionRange(2, 4)
    globalThis.scrollY = 640

    next.files = changeVersion(next.files, 'match.js')
    await preview.build()
    await settle()
    assert.equal(tab.reloads, 1)
    await preview.build()
    await settle()
    assert.equal(tab.reloads, 1, 'it is already on its way')
    hash = page.location.hash
  })
  await t.test('after', async t => {
    const tab = await openTab(t, preview, { sessionStorage, hash })
    const { page } = tab
    assert.equal(tab.reloads, 0)
    assert.equal(page.find('#ask').value, 'short links')
    assert.match(page.text('#setup-command'), /--codex-home ~\/work$/)
    assert.deepEqual(tab.scrolls.at(-1), { left: 0, top: 640, behavior: 'instant' })
    const folder = page.find('#codex-folder')
    assert.equal(page.document.activeElement, folder)
    assert.deepEqual([folder.selectionStart, folder.selectionEnd], [2, 4])
    assert.ok(page.document.openPopovers.has(page.find('#tip')), 'the open tip came back')
    assert.equal(sessionStorage.getItem('preview:view'), null, 'an ordinary refresh starts normally')
  })
})

test('the selected ship on a small screen comes back too', async t => {
  const { preview, next } = previewOf(t)
  await preview.build()
  const sessionStorage = makeStorage()
  const options = { sessionStorage, width: 375, height: 700 }
  await t.test('before', async t => {
    const { page } = await openTab(t, preview, options)
    page.document.scrolled = 1200
    page.click(page.find('#tab-whats-next'))
    assert.ok(page.find('#skill-whats-next').hasAttribute('data-current'))
    next.files = changeVersion(next.files, 'app.js')
    await preview.build()
    await settle()
  })
  await t.test('after', async t => {
    const { page } = await openTab(t, preview, { ...options, hash: '#skill=whats-next', scrolled: 1200 })
    assert.ok(page.find('#skill-whats-next').hasAttribute('data-current'))
    assert.equal(page.find('#tab-whats-next').getAttribute('aria-selected'), 'true')
  })
})

test('new styles are swapped in place', async t => {
  const { preview, next } = previewOf(t)
  await preview.build()
  const tab = await openTab(t, preview)
  const links = () => tab.page.document.querySelectorAll('link[rel="stylesheet"]').map(link => link.getAttribute('href')).filter(address => address.startsWith('styles.css'))
  const [original] = links()

  next.files = changeVersion(next.files, 'styles.css', 'second')
  await preview.build()
  await settle()
  assert.deepEqual(links(), [original, 'styles.css?v=second'], 'the old styles stay until the new ones have loaded')
  next.files = changeVersion(next.files, 'styles.css', 'third')
  await preview.build()
  await settle()
  const load = version => tab.page.find(`link[href="styles.css?v=${version}"]`).dispatch('load')
  load('second')
  load('third')
  assert.deepEqual(links(), ['styles.css?v=third'])
  assert.equal(tab.reloads, 0)
})

test('a tab that was hidden or cut off catches up', async t => {
  await t.test('after the server restarts', async t => {
    const { preview, next, folder } = previewOf(t)
    await preview.build()
    const tab = await openTab(t, preview)
    const [stream] = tab.streams
    next.files = changeVersion(next.files, 'app.js')
    const restarted = makePreview({ folder, runBuild: next.runBuild })
    await restarted.build()
    tab.connectTo(restarted)
    stream.readyState = 2
    stream.onerror()
    tab.page.wait(1000)
    await settle()
    assert.equal(tab.streams.length, 2)
    assert.equal(tab.reloads, 1)
  })
  await t.test('when someone comes back to it', async t => {
    const { preview, next } = previewOf(t)
    await preview.build()
    const tab = await openTab(t, preview)
    tab.streams[0].onmessage = () => {}
    next.files = changeVersion(next.files, 'app.js')
    tab.page.document.hidden = true
    tab.page.document.dispatch('visibilitychange')
    await settle()
    assert.equal(tab.reloads, 0)
    tab.page.document.hidden = false
    tab.page.document.dispatch('visibilitychange')
    await until(() => tab.reloads)
    assert.equal(tab.reloads, 1, 'the change was built and loaded, though nobody announced it')
  })
})

test('a tab that keeps getting the old page stops after one try', async t => {
  const { preview, next } = previewOf(t)
  await preview.build()
  const { body: oldPage } = await get(preview, BASE)
  next.files = changeVersion(next.files, 'app.js')
  await preview.build()
  const sessionStorage = makeStorage()
  for (const expected of [1, 0]) {
    await t.test(expected ? 'first try' : 'second try', async t => {
      const tab = await openTab(t, preview, { sessionStorage, html: oldPage })
      assert.equal(tab.reloads, expected)
      if (!expected) assert.match(tab.page.text('#preview-problem'), /Refresh it to try again/)
    })
  }
})

test('saving a source file is noticed', { timeout: 30_000 }, async t => {
  const { root, write } = makeSandbox(t)
  const sources = ['site/client/app.mjs', 'scripts/lib/match.mjs', 'catalog.json']
  for (const path of [...sources, 'README.md']) write(path, 'first')
  for (const path of sources) {
    await new Promise(resolve => {
      const stop = watchSources(root, () => {
        stop()
        clearInterval(saving)
        resolve()
      })
      // Watching takes a moment to start, so this saves until it's heard.
      const saving = setInterval(() => write(path, String(performance.now())), 200)
    })
  }
})

/** A preview with instant builds. Tests change `next` to decide what the next one contains. — Claude Opus 5.6 */
function previewOf(t) {
  const folder = join(makeSandbox(t).root, 'preview')
  const next = {
    files: buildSite(),
    problem: '',
    runBuild: async folder => {
      if (next.problem) return next.problem
      for (const [name, contents] of next.files) {
        mkdirSync(dirname(join(folder, name)), { recursive: true })
        writeFileSync(join(folder, name), contents)
      }
      return ''
    }
  }
  return { folder, next, preview: makePreview({ folder, runBuild: next.runBuild }) }
}

/** What the page looks like after one of its files has changed. — Claude Opus 5.6 */
function changeVersion(files, name, version = `changed${++counter}`) {
  const page = files.get('index.html').toString()
  assert.ok(page.includes(`"${name}?v=`), name)
  return new Map(files).set('index.html', Buffer.from(page.replace(new RegExp(`"${name}\\?v=\\w+"`, 'g'), `"${name}?v=${version}"`)))
}

/** Sends one request and waits for the whole answer. — Claude Opus 5.6 */
function get(preview, url) {
  return new Promise(resolve => {
    const answer = {}
    preview.handle({ url }, {
      writeHead: (status, headers) => Object.assign(answer, { status, headers }),
      end: (body = '') => resolve({ ...answer, body })
    })
  })
}

/** Opens the connection that tabs listen on. — Claude Opus 5.6 */
function follow(preview, onMessage = () => {}) {
  const messages = []
  const tab = { messages, headers: {}, close() {} }
  preview.handle({ url: '/__preview/changes' }, {
    writeHead: (status, headers) => { tab.headers = headers },
    write(text) {
      const [, data] = text.match(/^data: (.*)\n\n$/) ?? []
      if (!data) return
      messages.push(JSON.parse(data))
      onMessage(data)
    },
    on: (type, listener) => { if (type === 'close') tab.close = listener }
  })
  return tab
}

/** Opens a served page with its reload script running. — Claude Opus 5.6 */
async function openTab(t, preview, { html, scrolled = 0, ...options } = {}) {
  let server = preview
  const tab = { page: null, reloads: 0, streams: [], scrolls: [], connectTo: other => { server = other } }
  class EventSource {
    static CLOSED = 2
    readyState = 1
    constructor() {
      tab.streams.push(this)
      // Messages never arrive before the page has had a chance to listen.
      follow(server, data => queueMicrotask(() => this.onmessage({ data })))
    }
  }
  const globals = {
    EventSource,
    fetch: async address => {
      const { body } = await get(server, address)
      return { json: async () => JSON.parse(body) }
    },
    scrollTo: place => tab.scrolls.push(place)
  }
  tab.page = await openPage(t, { ...options, html: html ?? (await get(server, BASE)).body, globals })
  tab.page.location.reload = () => { tab.reloads++ }
  tab.page.document.scrolled = scrolled
  await import(`../scripts/preview-client.mjs?tab=${++counter}`)
  await settle()
  return tab
}

/** Waits for something that needs real files, without using the pretend clock. — Claude Opus 5.6 */
async function until(isReady) {
  for (let turn = 0; turn < 1000 && !isReady(); turn++) await new Promise(setImmediate)
  assert.ok(isReady())
}
