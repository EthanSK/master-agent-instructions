// Runs the website on this computer while you work on it.
//
//   npm run preview                     http://127.0.0.1:4747/master-agent-instructions/
//   npm run preview -- --port 5000      Use another port
//
// Leave the page open. A change to its code, styles, art or catalog.json builds the
// site again, and the open tab updates by itself. Each build is a new process, so it
// always runs the latest code. A broken build leaves the last good page up, with the
// error on it. `npm run preview` uses node --watch, which restarts this file when it
// changes. scripts/preview-client.mjs is the part that runs in the browser. Neither
// file reaches docs/, because scripts/build.mjs only follows the page's own imports.
// — Claude Opus 5.6
import { execFile } from 'node:child_process'
import { createHash } from 'node:crypto'
import { readFileSync, readdirSync, realpathSync, watch } from 'node:fs'
import { createServer } from 'node:http'
import { extname, join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'

/**
 * Builds the site, serves the last good build and tells open tabs about each new
 * one. — Claude Opus 5.6
 *
 * @param {{folder: string, runBuild?: (folder: string) => Promise<string>}} options
 *   `runBuild` fills the folder, then returns what went wrong or an empty string.
 */
export function makePreview({ folder, runBuild = buildInNewProcess }) {
  const tabs = new Set()
  let files = new Map() // Kept in memory, so nobody is ever sent a half-written build
  let problem = ''
  let building = null
  let isOutOfDate = false

  return { build, handle }

  /** Builds again. Changes that arrive during a build cause one more, not one each. — Claude Opus 5.6 */
  function build() {
    isOutOfDate = true
    building ??= (async () => {
      while (isOutOfDate) {
        isOutOfDate = false
        problem = await runBuild(folder)
      }
      if (!problem) files = readFiles(folder)
      building = null
      for (const tell of tabs) tell()
      return problem
    })()
    return building
  }

  /** Answers one request the way GitHub Pages would, with the reload script added to pages. — Claude Opus 5.6 */
  function handle(request, response) {
    const [pathname] = request.url.split('?')
    if (pathname === `${TOOLS}changes`) return follow(response)
    if (pathname === `${TOOLS}client.js`) return send(response, 200, '.js', readFileSync(CLIENT))
    // Tabs ask this when someone comes back to them. Building first catches any change
    // that wasn't noticed, for example while the computer was asleep.
    if (pathname === `${TOOLS}check`) return build().then(() => send(response, 200, '.json', JSON.stringify(describe())))
    if (pathname === '/' || `${pathname}/` === BASE) {
      response.writeHead(302, { Location: BASE })
      return response.end()
    }
    const name = pathname.startsWith(BASE) ? pathname.slice(BASE.length) || 'index.html' : ''
    if (files.has(name) && extname(name) !== '.html') return send(response, 200, extname(name), files.get(name))
    const page = name === 'index.html' ? 'index' : '404'
    return send(response, page === 'index' ? 200 : 404, '.html', preparePage(page))
  }

  /** Keeps a connection open and sends the latest version after every build. — Claude Opus 5.6 */
  function follow(response) {
    response.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store' })
    // After this server restarts, tabs try again this soon.
    response.write('retry: 500\n\n')
    const tell = () => response.write(`data: ${JSON.stringify(describe())}\n\n`)
    tabs.add(tell)
    // The request itself counts as closed once it has been read, long before the tab goes away.
    response.on('close', () => tabs.delete(tell))
    tell()
  }

  function describe() {
    const pages = ['index', '404'].filter(page => files.has(`${page}.html`))
    return { problem, pages: Object.fromEntries(pages.map(page => [page, describePage(page)])) }
  }

  /**
   * Says which version of a page is ready. The HTML names every file with its own
   * version, so `code` changes when any of them does. Styles are separate, because
   * a tab can swap those without reloading. — Claude Opus 5.6
   */
  function describePage(page) {
    const html = files.get(`${page}.html`).toString()
    const styles = html.match(/<link rel="stylesheet" href="([^"]+)">/)?.[1] ?? ''
    const code = createHash('sha256').update(html.replace(/\.css\?v=\w+/g, '.css')).update(readFileSync(CLIENT)).digest('hex').slice(0, 12)
    return { code, styles }
  }

  function preparePage(page) {
    if (!files.size) return `<!doctype html>\n<html lang="en"><head><meta charset="utf-8"><title>Preview</title>${writeClientTag(page, { code: '', styles: '' })}</head><body></body></html>`
    return files.get(`${page}.html`).toString()
      // The published page can't connect to anything. This copy has to hear about changes.
      .replace(/(http-equiv="Content-Security-Policy" content=")/, "$1connect-src 'self'; ")
      .replace('</head>', () => `${writeClientTag(page, describePage(page))}\n</head>`)
  }
}

/** The version goes in the HTML, so a tab always knows which one it really loaded. — Claude Opus 5.6 */
function writeClientTag(page, { code, styles }) {
  return `<script type="module" src="${TOOLS}client.js" id="preview-client" data-page="${page}" data-code="${code}" data-styles="${styles}"></script>`
}

function buildInNewProcess(folder) {
  return new Promise(resolve => {
    execFile(process.execPath, [join(PROJECT, 'scripts/build.mjs'), '--out', folder], (error, output, errorText) => {
      // Node prints what went wrong first, then a long list of calls.
      resolve(error ? (errorText || error.message).split(/\n\s+at /)[0].trim() : '')
    })
  })
}

function readFiles(folder) {
  return new Map(readdirSync(folder, { recursive: true, withFileTypes: true }).filter(entry => entry.isFile()).map(entry => {
    const file = join(entry.parentPath, entry.name)
    return [relative(folder, file).replaceAll('\\', '/'), readFileSync(file)]
  }))
}

function send(response, status, type, body) {
  response.writeHead(status, { 'Content-Type': TYPES[type] ?? 'application/octet-stream', 'Cache-Control': 'no-store' })
  response.end(body)
}

/**
 * Calls back shortly after a source file changes. Editors often save in several
 * steps, so it waits for them to finish. Returns a function that stops it.
 * — Claude Opus 5.6
 */
export function watchSources(project, onChange) {
  let timer = 0
  const changed = () => {
    clearTimeout(timer)
    timer = setTimeout(onChange, 60)
  }
  const watchers = [
    watch(join(project, 'site'), { recursive: true }, changed),
    watch(join(project, 'scripts'), { recursive: true }, changed),
    // Saving can replace catalog.json with a new file, which would end a watch on the old one.
    watch(project, (event, name) => {
      if (!name || name === 'catalog.json') changed()
    })
  ]
  return () => {
    clearTimeout(timer)
    for (const watcher of watchers) watcher.close()
  }
}

async function run() {
  const { values: { port } } = parseArgs({ options: { port: { type: 'string', default: '4747' } } })
  const address = `http://127.0.0.1:${port}${BASE}`
  const preview = makePreview({ folder: join(PROJECT, '.preview') })
  const build = async () => {
    const problem = await preview.build()
    if (problem) console.error(problem)
  }
  const server = createServer(preview.handle)
  server.on('error', error => {
    if (error.code !== 'EADDRINUSE') throw error
    console.error(`Something is already using port ${port}. If it's this preview, open ${address}. Otherwise add --port with another number.`)
    process.exit(1)
  })
  // Only this computer can open it.
  server.listen(Number(port), '127.0.0.1', () => console.log(address))
  watchSources(PROJECT, build)
  await build()
}

const PROJECT = fileURLToPath(new URL('../', import.meta.url))
const CLIENT = fileURLToPath(new URL('preview-client.mjs', import.meta.url))

// The same folder as on GitHub Pages, because 404.html links to it in full.
export const BASE = '/master-agent-instructions/'
const TOOLS = '/__preview/'

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.webp': 'image/webp'
}

if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) await run()
