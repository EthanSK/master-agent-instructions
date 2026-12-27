// Checks the built website and the documents, without a browser.
//
// It fails when docs/ is out of date, so a forgotten build is noticed. It also catches
// what's easy to break by hand: links, labels, private details, and numbers or colours
// that two files share. tests/page.test.mjs uses the page and
// tests/share-card.test.mjs checks link previews. Run with
// `node --test tests/site.test.mjs`. — Claude Opus 5.6
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { dirname, extname, join } from 'node:path'
import { test } from 'node:test'
import { buildSite, compareSite } from '../scripts/build.mjs'
import { readCatalog } from '../scripts/lib/catalog.mjs'
import { matchSkills } from '../scripts/lib/match.mjs'
import { linkToSkill } from '../scripts/lib/selection.mjs'
import { REPOSITORY, writeAgentPrompt, writeSetupCommands } from '../scripts/lib/setup-command.mjs'
import { BASE } from '../scripts/preview.mjs'
import { listCharacters } from '../site/drawing/lettering.mjs'
import { COLOURS } from '../site/drawing/scenes.mjs'
import { projectOf } from '../site/groups.mjs'
import { EXAMPLES, SITE_URL, writeIndexPage } from '../site/page.mjs'
import { LAYOUT } from './helpers/page.mjs'
import { PROJECT, makeSandbox } from './helpers/sandbox.mjs'
import { parseHtml } from './helpers/small-dom.mjs'

const read = path => readFileSync(join(PROJECT, path), 'utf8')
const { skills } = readCatalog()
const site = buildSite()
const styles = read('site/styles.css')
const pages = Object.fromEntries(['index.html', '404.html'].map(name => [name, parseHtml(site.get(name).toString())]))
const home = pages['index.html']

test('docs/ is what the build makes from the current catalogue', () => {
  const { changed, unused } = compareSite(site, join(PROJECT, 'docs'))
  assert.equal(changed.join(', '), '', `Out of date: ${changed.join(', ')}. Run node scripts/build.mjs`)
  assert.equal(unused.join(', '), '', `Not part of the site: ${unused.join(', ')}`)
})

test('every link, label and file on both pages leads somewhere', () => {
  for (const [name, page] of Object.entries(pages)) {
    const elements = page.querySelectorAll('*')
    const ids = elements.map(element => element.id).filter(Boolean)
    assert.deepEqual(ids.filter((id, index) => ids.indexOf(id) !== index), [], `${name} uses an ID twice`)
    const mustExist = id => assert.ok(ids.includes(id), `${name} has nothing called #${id}`)
    for (const element of elements) {
      for (const attribute of ['aria-labelledby', 'aria-describedby', 'for']) element.getAttribute(attribute)?.split(' ').forEach(mustExist)
      if (element.dataset.help) mustExist(`help-${element.dataset.help}`)
      for (const address of [element.getAttribute('href'), element.getAttribute('src')]) {
        if (address === null) continue
        if (address.startsWith('#')) mustExist(address.slice(1))
        else if (address.startsWith('https://')) assert.ok(address.startsWith('https://github.com/EthanSK/') || address.startsWith(SITE_URL), address)
        else mustBeBuilt(name, address)
      }
    }
  }
  for (const [name, contents] of site) {
    if (name.endsWith('.css')) for (const [, address] of contents.toString().matchAll(/url\('([^']+)'\)/g)) mustBeBuilt(name, address)
    if (name.endsWith('.js')) for (const [, address] of contents.toString().matchAll(/^(?:import|export)\b.*\bfrom '([^']+)'/gm)) mustBeBuilt(name, address.replace(/^\.\//, ''))
  }
})

/** GitHub Pages shows 404.html at any address, so only full addresses work there. — Claude Opus 5.6 */
function mustBeBuilt(from, address) {
  if (address === BASE) return
  if (from === '404.html') assert.ok(address.startsWith(BASE), `${from} needs the full address of ${address}`)
  const [name, version] = address.replace(BASE, '').split('?v=')
  assert.ok(site.has(name), `${from} asks for ${name}, which isn't built`)
  assert.match(version ?? '', /^[0-9a-f]{10}$/, `${from} asks for ${name} without a version`)
}

test('without scripts, the links at the top still lead to something visible', () => {
  const [, hidden] = read('site/no-script.css').replace(/\/\*[^]*?\*\//g, '').match(/^\s*([^{]+?) \{\s*display: none !important;/)
  for (const selector of hidden.split(',')) assert.ok(home.querySelector(selector.trim()), `${selector.trim()} matches nothing on the page`)
  for (const link of home.querySelectorAll('.skip, .nav a')) {
    const address = link.getAttribute('href')
    if (address.startsWith('#')) assert.equal(home.querySelector(address).closest(`${hidden}, [hidden]`), null, `${address} is hidden`)
  }
})

test('the pages keep to their own policy, and nothing on them can send data', () => {
  for (const [name, page] of Object.entries(pages)) {
    const head = page.querySelector('head').children
    const policyAt = head.findIndex(element => element.getAttribute('http-equiv') === 'Content-Security-Policy')
    assert.ok(policyAt !== -1 && policyAt < head.findIndex(element => ['link', 'script', 'noscript'].includes(element.localName)), `${name} loads something before its policy`)
    for (const element of page.querySelectorAll('*')) {
      assert.notEqual(element.localName, 'style', name)
      if (element.localName === 'script') assert.ok(element.hasAttribute('src') && !element.textContent, name)
      for (const attribute of element.attributes.keys()) assert.doesNotMatch(attribute, /^(?:on|style$)/, `${name} <${element.localName}>`)
    }
  }
  for (const [name, contents] of site) assert.doesNotMatch(contents.toString('latin1'), /__preview|EventSource|WebSocket|XMLHttpRequest|sendBeacon|\bfetch\(/, name)
})

test('headings are in order and every control has a name', () => {
  for (const [name, page] of Object.entries(pages)) {
    const levels = page.querySelectorAll('h1, h2, h3, h4').map(heading => Number(heading.localName[1]))
    assert.equal(levels.filter(level => level === 1).length, 1, name)
    levels.forEach((level, index) => assert.ok(level <= (levels[index - 1] ?? 0) + 1, `${name} skips a heading level before number ${index + 1}`))
    for (const control of page.querySelectorAll('a, button')) assert.ok((control.getAttribute('aria-label') ?? control.textContent).trim(), `${name} has a <${control.localName}> without a name`)
    for (const button of page.querySelectorAll('button')) assert.equal(button.getAttribute('type'), 'button', 'it would submit the form around it')
    for (const input of page.querySelectorAll('input')) assert.ok(input.closest('label') ?? page.querySelector(`label[for="${input.id}"]`), `${name} has an input without a label`)
    for (const image of page.querySelectorAll('img')) assert.ok(image.hasAttribute('alt'), name)
  }
})

test('every skill in the catalogue is there once, with links to its exact version', () => {
  const ids = skills.map(skill => skill.id).sort()
  assert.deepEqual(home.querySelectorAll('.jack').map(jack => jack.dataset.skill).sort(), ids)
  assert.deepEqual(home.querySelectorAll('.list .skill').map(entry => entry.dataset.id).sort(), ids)
  assert.deepEqual(home.querySelectorAll('.choices input[name="skill"]').map(box => box.value).sort(), skills.filter(skill => skill.mode === 'install').map(skill => skill.id).sort())
  for (const skill of skills) {
    const entry = home.querySelector(`#skill-${skill.id}`)
    assert.equal(entry.querySelector('.skill-about').textContent, skill.description)
    const links = entry.querySelectorAll('a').map(link => link.getAttribute('href'))
    for (const address of Object.values(linkToSkill(skill))) assert.ok(links.includes(address), address)
    for (const text of [...skill.needs, ...skill.requires]) assert.ok(entry.textContent.includes(text), `${skill.id} needs ${text}`)
    assert.equal(Boolean(entry.querySelector('[data-add]')), skill.mode === 'install', skill.id)
    // Voice control only works if the spoken name contains what's on screen.
    const jack = home.querySelector(`#jack-${skill.id}`)
    assert.ok(jack.getAttribute('aria-label').includes(jack.querySelector('.jack-label').textContent), skill.id)
  }
  assert.equal(home.querySelector('#status').textContent, `${skills.length} public skills from ${new Set(skills.map(projectOf)).size} projects`)
})

test('the examples find a skill, and show off different ones', () => {
  const shown = home.querySelectorAll('[data-example]').map(button => button.dataset.example)
  assert.deepEqual(shown, EXAMPLES.filter(request => matchSkills(request, skills).length))
  assert.ok(shown.length >= 3, 'too few examples still find something. Change EXAMPLES in site/page.mjs')
  const found = shown.map(request => matchSkills(request, skills)[0].skill.id)
  assert.equal(new Set(found).size, found.length, found.join(', '))
})

test('a description can never add its own HTML', () => {
  const description = `<img src="x" onerror="alert(1)"> & 'quotes' </code></script>`
  const changed = skills.map(skill => ({ ...skill, description, needs: [description] }))
  const page = parseHtml(writeIndexPage({ skills: changed }, { asset: name => name, scripts: ['app.js'] }))
  assert.equal(page.querySelectorAll('img').length, home.querySelectorAll('img').length)
  assert.equal(page.querySelectorAll('script').length, 1)
  for (const text of page.querySelectorAll('.skill-about')) assert.equal(text.textContent, description)
})

test('the page and the drawn images use the same colours, and text stands out from them', () => {
  for (const [name, colour] of Object.entries(COLOURS)) assert.equal(readValue(':root', `--${name}`), colour, name)
  const root = name => readValue(':root', `--${name}`)
  const paper = name => readValue('.paper,\n.tip', `--${name}`)
  // Each is tried on the background that shows it least: the lightest panel and the darkest paper.
  const [panel, sheet] = ['#2c5047', '#e9dec5']
  assert.ok(styles.includes(panel) && styles.includes(sheet), 'these colours have changed in styles.css')
  const pairs = [[root('paint'), panel], [root('dim'), panel], [root('ink'), sheet], [paper('quiet'), sheet], [root('ink'), root('cord')], ['#5d6a63', root('paint')]]
  for (const [text, background] of pairs) assert.ok(contrast(text, background) >= 4.5, `${text} on ${background} is ${contrast(text, background).toFixed(2)}`)
})

test('the pretend browser places things where styles.css does', () => {
  const [size, line] = readValue('.group-name', 'font').match(/600 ([\d.]+)rem\/([\d.]+)/).slice(1).map(Number)
  const [rowGap, columnGap] = readValue('.jacks,\n.small-groups', 'gap').split(' ').map(toPixels)
  const expected = {
    heading: size * 16 * line,
    headingGap: toPixels(readValue('.group-name', 'margin-bottom')),
    jack: toPixels(readValue('.jack', 'min-height')),
    socket: toPixels(readValue('.socket', 'width')),
    labelGap: toPixels(readValue('.jack', 'gap')),
    rowGap,
    columnGap,
    groupGap: toPixels(readValue('.board', 'row-gap')),
    cordWidth: Number(readValue('.cord-edge', 'stroke-width'))
  }
  assert.deepEqual(Object.keys(LAYOUT), Object.keys(expected))
  for (const [name, pixels] of Object.entries(expected)) assert.ok(Math.abs(LAYOUT[name] - pixels) < 0.2, `LAYOUT.${name} is ${LAYOUT[name]}, styles.css says ${pixels}`)
  assert.equal(readValue('.small-groups', 'row-gap'), readValue('.board', 'row-gap'))
  // The other numbers in layOut().
  assert.equal(readValue(':root', '--duct'), 'clamp(1.25rem, 4vw, 2.75rem)')
  assert.equal(readValue('.wrap', 'max-width'), 'calc(78rem + 2 * var(--duct))')
  assert.match(styles, /'board ticket' 1fr \/ minmax\(0, 1fr\) 22\.5rem;\n {4}column-gap: clamp\(1\.75rem, 3vw, 3rem\);/)
  for (const [width, columns] of [[40, 3], [76, 4]]) assert.match(styles, new RegExp(`@media \\(width >= ${width}rem\\) \\{\\n {2}\\.board \\{\\n {4}--columns: ${columns};`))
})

test('the drawn letters cover every heading, label and button', () => {
  const drawn = new Set([...listCharacters(), ' ', '\n'])
  const missing = text => [...text].filter(character => !drawn.has(character)).join('')
  for (const [name, page] of Object.entries(pages)) {
    for (const element of page.querySelectorAll('h1, h2, h3, legend, .brand, .nav, .motion, .label-row, .group-name, .jack-label, .choice-name, .push, .key, .switch, .field label')) {
      assert.equal(missing(element.textContent), '', `${name} “${element.textContent.trim()}”`)
    }
  }
  // Set by scripts.
  assert.equal(missing('Copied, Text selected, Added to setup, Needed by, Only on macOS, Linux or Windows, Play motion, No skills found'), '')
})

test('the wording follows the project’s rules', () => {
  const documents = ['README.md', 'SKILL.md', 'references/setup.md', 'references/finding-skills.md']
  const text = {
    ...Object.fromEntries(Object.entries(pages).map(([name, page]) => [name, page.querySelector('body').textContent])),
    ...Object.fromEntries(documents.map(name => [name, read(name)])),
    'the command line': runCommand('scripts/master.mjs', '--help').stdout
  }
  for (const [name, words] of Object.entries(text)) assert.doesNotMatch(words, /\b(?:whether|elsewhere)\b/i, name)
  // Catalogue descriptions belong to their own projects. The rest of the page is written here.
  for (const heading of home.querySelectorAll('h2, h3')) {
    if (heading.className === 'skill-name' || heading.className === 'group-name') continue
    for (const word of heading.textContent.split(' ')) assert.match(word, /^(?:[A-Z]|(?:a|an|and|for|in|of|on|or|the|to)$)/, `“${heading.textContent}” needs Title Case`)
  }
})

test('nothing private is in any public file', () => {
  const PRIVATE = {
    'a home folder': /\/(?:Users|home)\/(?!(?:example|me)\b)[\w.-]+|C:\\+Users\\+(?!me\b)\w+/,
    'an email address': /[\w.+-]+@(?!example\.com\b)[\w-]+\.[a-z]{2,}\b/i,
    'a private host': /\b[\w-]+\.(?:ts\.net|local|internal|lan)\b/,
    'a private address': /\b(?:10|192\.168|172\.(?:1[6-9]|2\d|3[01])|100\.(?:6[4-9]|[7-9]\d|1[01]\d|12[0-7]))(?:\.\d{1,3}){2,3}\b/,
    'a password or key': /\b(?:gh[pousr]_|github_pat_|sk-|xox[abprs]-|AKIA)[\w-]{12,}/
  }
  const files = listPublicFiles()
  assert.ok(files.length > 60)
  for (const file of files) {
    if (['.png', '.woff'].includes(extname(file))) continue
    for (const [what, pattern] of Object.entries(PRIVATE)) assert.equal(read(file).match(pattern)?.[0], undefined, `${file} has ${what}`)
  }
})

test('the documents show commands, links and folders that work', () => {
  const readme = read('README.md')
  assert.ok(readme.includes(`\`\`\`sh\n${writeSetupCommands()}\n\`\`\``), 'the README has an old setup command')
  assert.ok(readme.includes(`> ${writeAgentPrompt()}`), 'the README has an old prompt')
  const { scripts, homepage, repository } = JSON.parse(read('package.json'))
  assert.equal(homepage, SITE_URL)
  assert.equal(repository.url, `git+${REPOSITORY}.git`)
  const { stdout: help } = runCommand('scripts/master.mjs', '--help')
  const [, port] = read('scripts/preview.mjs').match(/default: '(\d+)'/)

  for (const file of ['README.md', 'AGENTS.md', 'SKILL.md', 'references/setup.md', 'references/finding-skills.md']) {
    const text = read(file)
    for (const [, name] of text.matchAll(/npm run ([\w-]+)/g)) assert.ok(scripts[name], `${file} uses npm run ${name}`)
    for (const [, command] of text.matchAll(/master\.mjs ([a-z]+)/g)) assert.match(help, new RegExp(`^  ${command}\\b`, 'm'), `${file} uses ${command}`)
    for (const [, option] of text.matchAll(/`(--[a-z-]+)/g)) if (option !== '--art') assert.ok(help.includes(option), `${file} uses ${option}`)
    for (const [address] of text.matchAll(/http:\/\/127\.0\.0\.1[^\s>.]*/g)) assert.equal(address, `http://127.0.0.1:${port}${BASE}`)
    for (const [, link] of text.matchAll(/\]\((?!https:)([^)]+)\)/g)) {
      const [path, anchor] = link.split('#')
      const target = path ? join(dirname(file), path) : file
      assert.ok(existsSync(join(PROJECT, target)), `${file} links to ${target}`)
      if (anchor) assert.ok(listAnchors(read(target)).includes(anchor), `${file} links to #${anchor} in ${target}`)
    }
  }
})

test('the build says what is out of date, and never deletes a file it did not make', t => {
  const { root } = makeSandbox(t)
  const folder = join(root, 'site')
  const early = runCommand('scripts/build.mjs', '--out', folder, '--check')
  assert.equal(early.status, 1)
  assert.match(early.stderr, /is out of date\. Run node scripts\/build\.mjs\n(?: {2}\S+\n)+/)
  assert.ok(!existsSync(folder), 'checking writes nothing')

  assert.match(runCommand('scripts/build.mjs', '--out', folder).stdout, new RegExp(`^${site.size} files in .*, ${site.size} changed`))
  assert.match(runCommand('scripts/build.mjs', '--out', folder).stdout, /, 0 changed/)
  assert.equal(runCommand('scripts/build.mjs', '--out', folder, '--check').status, 0)

  writeFileSync(join(folder, 'mine.txt'), 'keep')
  const extra = runCommand('scripts/build.mjs', '--out', folder, '--check')
  assert.equal(extra.status, 1)
  assert.match(extra.stdout, /mine\.txt isn't part of the site/)
  runCommand('scripts/build.mjs', '--out', folder)
  assert.equal(readFileSync(join(folder, 'mine.txt'), 'utf8'), 'keep')
})

function runCommand(...args) {
  return spawnSync(process.execPath, args, { cwd: PROJECT, encoding: 'utf8' })
}

/** Lists what Git would publish, going by the folders .gitignore names. — Claude Opus 5.6 */
function listPublicFiles(folder = '') {
  const ignored = [...read('.gitignore').split('\n').map(line => line.replace(/\/$/, '')), '.git']
  return readdirSync(join(PROJECT, folder), { withFileTypes: true }).filter(entry => !ignored.includes(entry.name)).flatMap(entry => {
    const path = join(folder, entry.name)
    return entry.isDirectory() ? listPublicFiles(path) : [path]
  })
}

/** Reads one value from styles.css. The selector has to be written exactly as it is there. — Claude Opus 5.6 */
function readValue(selector, property) {
  const rules = styles.split(`\n${selector} {\n`).slice(1).map(text => text.split('\n}')[0])
  const value = rules.flatMap(rule => rule.match(new RegExp(`^ {2}${property}: (.+);$`, 'm'))?.[1] ?? [])[0]
  assert.ok(value, `styles.css has no ${property} for ${selector}`)
  return value
}

function toPixels(rem) {
  return parseFloat(rem) * 16
}

/** The way WCAG measures it, from 1 for the same colour to 21 for black on white. — Claude Opus 5.6 */
function contrast(a, b) {
  const [light, dark] = [a, b].map(colour => {
    const [red, green, blue] = [1, 3, 5].map(at => parseInt(colour.slice(at, at + 2), 16) / 255).map(value => (value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4))
    return 0.2126 * red + 0.7152 * green + 0.0722 * blue
  }).sort((x, y) => y - x)
  return (light + 0.05) / (dark + 0.05)
}

/** Turns headings into the anchors GitHub gives them. — Claude Opus 5.6 */
function listAnchors(markdown) {
  return [...markdown.matchAll(/^#+ (.+)$/gm)].map(([, heading]) => heading.toLowerCase().replace(/[^\w\s-]/g, '').trim().replaceAll(' ', '-'))
}
