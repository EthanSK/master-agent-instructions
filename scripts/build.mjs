// Builds the website in docs/ from catalog.json.
//
//   node scripts/build.mjs            Build the site
//   node scripts/build.mjs --check    Say if docs/ is out of date, without writing
//   node scripts/build.mjs --art      Draw the images and fonts again first
//   node scripts/build.mjs --out <folder>   Build somewhere else, used by the preview
//
// GitHub Pages serves docs/ from the main branch, so the built site is committed.
// Run this after every catalogue refresh. The same source always gives the same
// files, which is what lets --check and tests/site.test.mjs compare them.
// — Claude Opus 5.6
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, readdirSync, realpathSync, writeFileSync } from 'node:fs'
import { basename, dirname, join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import { writeIndexPage, writeNotFoundPage } from '../site/page.mjs'
import { readCatalog } from './lib/catalog.mjs'

/**
 * Makes every file of the site in memory. — Claude Opus 5.6
 *
 * @returns {Map<string, Buffer>} By path inside the site
 */
export function buildSite() {
  const files = new Map()
  const add = (name, contents) => files.set(name, Buffer.from(contents))
  // The version changes only when the file does. Browsers can then keep files for as
  // long as they like and still pick up a new build straight away.
  const asset = name => {
    if (!files.has(name)) throw new Error(`The site has no ${name}`)
    return `${name}?v=${fingerprint(files.get(name))}`
  }

  for (const name of readdirSync(join(PROJECT, 'site/art')).sort()) {
    if (!name.startsWith('.')) add(`art/${name}`, readFileSync(join(PROJECT, 'site/art', name)))
  }
  for (const name of ['styles.css', 'no-script.css']) {
    add(name, readSource(`site/${name}`).replace(/url\('([^']+)'\)/g, (whole, path) => `url('${asset(path)}')`))
  }
  const scripts = buildScripts('site/client/app.mjs')
  for (const { name, text } of scripts) add(name, text)
  add('index.html', writeIndexPage(readCatalog(), { asset, scripts: scripts.map(({ name }) => asset(name)) }))
  add('404.html', writeNotFoundPage({ asset }))
  // Without this file, GitHub Pages would run the site through its own page builder.
  add('.nojekyll', '')
  return files
}

/**
 * Follows the imports from one script. Each file it reaches goes into the site
 * under its own name, so scripts/lib/match.mjs becomes match.js and the browser
 * runs the code the installer runs. Nothing is merged or shortened, which keeps
 * the published code and its comments readable. — Claude Opus 5.6
 *
 * @returns {{name: string, text: string}[]} The starting script first
 */
function buildScripts(start) {
  const built = new Map()
  const visit = (path, parents) => {
    if (parents.includes(path)) throw new Error(`${[...parents, path].join(' imports ')}, which goes round in a circle`)
    if (built.has(path)) return built.get(path)
    const name = `${basename(path, '.mjs')}.js`
    if ([...built.values()].some(script => script.name === name)) throw new Error(`Two scripts would both be called ${name}`)
    const text = readSource(path).replace(IMPORT, (whole, before, target) => {
      if (!target.startsWith('.')) throw new Error(`${path} imports ${target}, which only works in Node`)
      const imported = visit(join(dirname(path), target).replaceAll('\\', '/'), [...parents, path])
      return `${before}'./${imported.name}?v=${fingerprint(Buffer.from(imported.text))}'`
    })
    if (/\bfrom\s+['"][^'"]*\.mjs/.test(text)) throw new Error(`${path} has an import that isn't on one line`)
    built.set(path, { name, text })
    return built.get(path)
  }
  visit(start, [])
  return [...built.values()].reverse()
}

function readSource(path) {
  return readFileSync(join(PROJECT, path), 'utf8')
}

function fingerprint(contents) {
  return createHash('sha256').update(contents).digest('hex').slice(0, 10)
}

/** Compares a build with a folder on disk. — Claude Opus 5.6 */
export function compareSite(files, folder) {
  const changed = [...files].filter(([name, contents]) => {
    const file = join(folder, name)
    return !existsSync(file) || !readFileSync(file).equals(contents)
  }).map(([name]) => name)
  const unused = existsSync(folder)
    ? readdirSync(folder, { recursive: true, withFileTypes: true })
      .filter(entry => entry.isFile() && entry.name !== '.DS_Store')
      .map(entry => relative(folder, join(entry.parentPath, entry.name)).replaceAll('\\', '/'))
      .filter(name => !files.has(name))
    : []
  return { changed, unused }
}

/** Draws the images and fonts. The rest of the build only copies them. — Claude Opus 5.6 */
async function drawArtFiles() {
  // Loaded only here, because the drawing code is slow and a normal build doesn't need it.
  const { drawArt, drawProof } = await import('../site/drawing/scenes.mjs')
  mkdirSync(join(PROJECT, 'site/art'), { recursive: true })
  mkdirSync(join(PROJECT, '.tmp'), { recursive: true })
  for (const [name, contents] of Object.entries(drawArt())) {
    writeFileSync(join(PROJECT, 'site/art', name), contents)
    console.log(`site/art/${name}, ${(contents.length / 1024).toFixed(1)} KB`)
  }
  writeFileSync(join(PROJECT, '.tmp/lettering.png'), drawProof())
  console.log('.tmp/lettering.png shows every letter')
}

async function run() {
  const { values: options } = parseArgs({ options: { check: { type: 'boolean' }, art: { type: 'boolean' }, out: { type: 'string' } } })
  if (options.art) await drawArtFiles()
  const folder = resolve(options.out ?? join(PROJECT, 'docs'))
  const shown = relative(process.cwd(), folder) || '.'
  const files = buildSite()
  const { changed, unused } = compareSite(files, folder)
  // Nothing is deleted here, because someone may have put a file there on purpose.
  for (const name of unused) console.log(`${shown}/${name} isn't part of the site`)

  if (options.check) {
    if (!changed.length && !unused.length) return console.log(`${shown} is up to date`)
    if (changed.length) console.error(`${shown} is out of date. Run node scripts/build.mjs\n${changed.map(name => `  ${name}`).join('\n')}`)
    process.exitCode = 1
    return
  }
  for (const name of changed) {
    mkdirSync(dirname(join(folder, name)), { recursive: true })
    writeFileSync(join(folder, name), files.get(name))
  }
  console.log(`${files.size} files in ${shown}, ${changed.length} changed`)
}

const PROJECT = fileURLToPath(new URL('../', import.meta.url))
const IMPORT = /^((?:import|export)\b[^'"\n]*\bfrom\s+|import\s+)'([^']+)'/gm

// Tests import this file, so it only builds when it's the command being run. Links are
// followed first, because Node does the same for import.meta.url.
if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) await run()
