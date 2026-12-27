// Gives each test its own pretend computer.
//
// A sandbox has a home folder, a project folder, a fresh copy of Master Agent
// Skill like the one people download, and a stand-in for Git. Tests run the real
// command in a separate process with that home folder. Everything lives in this
// project's .tmp folder and is deleted afterwards, so tests never read or change
// anyone's real skills and never use the network. — Claude Opus 5.6
import { spawn, spawnSync } from 'node:child_process'
import { chmodSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, readlinkSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { readCatalog } from '../../scripts/lib/catalog.mjs'
import { readMasterFiles } from '../../scripts/lib/master-package.mjs'

/** Makes a sandbox that cleans up after the test. — Claude Opus 5.6 */
export function makeSandbox(t) {
  mkdirSync(SCRATCH, { recursive: true })
  const root = mkdtempSync(join(SCRATCH, 'sandbox-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))

  const home = join(root, 'home')
  const project = join(root, 'project')
  const temporary = join(root, 'temporary')
  const gitLog = join(root, 'git-calls.txt')
  const publishedFile = join(root, 'published.json')
  // An empty .git folder marks where the project stops, as it does in a real checkout.
  for (const folder of [home, join(project, '.git'), temporary]) mkdirSync(folder, { recursive: true })
  const published = {}
  writeFileSync(publishedFile, '{}')
  writeFileSync(gitLog, '')
  write('bin/git', `#!/bin/sh\nexec "${process.execPath}" "${FAKE_GIT}" "$@"\n`, 0o755)

  const env = { HOME: home, USERPROFILE: home, TMPDIR: temporary, PATH: join(root, 'bin'), FAKE_GIT_PUBLISHED: publishedFile, FAKE_GIT_LOG: gitLog }
  const sandbox = { root, home, project, temporary, env, codexHome: join(home, '.codex'), write, read, exists, link, writeSkill, publish, download, run, runWithAnswers, snapshot, gitCalls }
  return sandbox

  function write(path, contents, mode = 0o644) {
    const file = join(root, path)
    mkdirSync(dirname(file), { recursive: true })
    writeFileSync(file, contents)
    chmodSync(file, mode)
    return file
  }

  function read(path) {
    return readFileSync(join(root, path), 'utf8')
  }

  function exists(path) {
    return Boolean(lstatSync(join(root, path), { throwIfNoEntry: false }))
  }

  /** Makes a link at `path` that leads to `target`, both inside the sandbox. — Claude Opus 5.6 */
  function link(path, target) {
    mkdirSync(dirname(join(root, path)), { recursive: true })
    symlinkSync(join(root, target), join(root, path))
  }

  function writeSkill(folder, { name = folder.split('/').at(-1), description = 'An example.', body = '' } = {}) {
    return write(`${folder}/SKILL.md`, writeSkillText(name, description, body))
  }

  /**
   * Puts a version of a skill where the stand-in for Git can fetch it. Files are
   * text, `{text, executable}`, `{link}` or a raw `{mode, type, text}`.
   * — Claude Opus 5.6
   */
  function publish(skill, files, revision = skill.revision) {
    const inside = path => (skill.path === '.' ? path : `${skill.path}/${path}`)
    published[`${skill.repository} ${revision}`] = Object.fromEntries(Object.entries(files).map(([path, file]) => {
      const { text = file, link: target, executable, mode, type = 'blob' } = typeof file === 'string' ? {} : file
      return [inside(path), {
        type,
        mode: mode ?? (target !== undefined ? '120000' : executable ? '100755' : '100644'),
        data: Buffer.from(target ?? text).toString('base64')
      }]
    }))
    writeFileSync(publishedFile, JSON.stringify(published))
  }

  /**
   * Copies this package the way a download would arrive. `change` can edit the
   * catalogue to stand for a different version of it. — Claude Opus 5.6
   */
  function download(name = 'download', change = skills => skills) {
    const folder = join(root, name, 'master-agent-instructions')
    for (const [path, file] of readMasterFiles(PROJECT)) write(join(name, 'master-agent-instructions', path), file.data, file.executable ? 0o755 : 0o644)
    const catalog = readCatalog()
    // Tests also run on Linux, where some of these skills would be refused.
    const skills = change(catalog.skills.map(skill => ({ ...skill, platforms: skill.platforms.length ? [...new Set([...skill.platforms, process.platform])] : [] })))
    writeFileSync(join(folder, 'catalog.json'), `${JSON.stringify({ ...catalog, skills }, null, 2)}\n`)
    return { folder, skill: id => skills.find(skill => skill.id === id) }
  }

  /** Runs the real command and waits for it. Nobody is there to answer questions, like when an agent runs it. — Claude Opus 5.6 */
  function run(folder, args, { cwd = project, env: extra = {}, timeout } = {}) {
    const { status, stdout, stderr } = spawnSync(process.execPath, [join(folder, 'scripts/master.mjs'), ...args], { cwd, env: { ...env, ...extra }, timeout, encoding: 'utf8', input: '' })
    return { code: status, out: stdout, err: stderr }
  }

  /**
   * Runs the command as if someone were typing. Each answer is sent once its
   * question appears. A function can change something first, and null closes the
   * input like Ctrl+D. — Claude Opus 5.6
   */
  function runWithAnswers(folder, args, answers) {
    return new Promise((resolve, reject) => {
      const child = spawn(process.execPath, ['--import', PRETEND_TERMINAL, join(folder, 'scripts/master.mjs'), ...args], { cwd: project, env })
      let out = ''
      let err = ''
      let answered = 0
      let searchFrom = 0
      const deadline = setTimeout(() => child.kill(), 20_000)
      child.stdout.on('data', chunk => {
        out += chunk
        const next = answers[answered]
        const at = next ? out.indexOf(next.question, searchFrom) : -1
        if (at === -1) return
        searchFrom = at + next.question.length
        answered++
        const answer = typeof next.answer === 'function' ? next.answer() : next.answer
        if (answer === null) child.stdin.end()
        else child.stdin.write(`${answer}\n`)
      })
      child.stderr.on('data', chunk => { err += chunk })
      child.on('error', reject)
      child.on('close', code => {
        clearTimeout(deadline)
        resolve({ code, out, err, answered })
      })
    })
  }

  /** Describes every file under a folder, so a test can prove that nothing changed. — Claude Opus 5.6 */
  function snapshot(folder = 'home') {
    const found = {}
    const walk = path => {
      for (const entry of readdirSync(join(root, path), { withFileTypes: true })) {
        const at = `${path}/${entry.name}`
        if (entry.isSymbolicLink()) found[at] = `link to ${readlinkSync(join(root, at))}`
        else if (entry.isDirectory()) {
          found[at] = 'folder'
          walk(at)
        } else found[at] = `${(lstatSync(join(root, at)).mode & 0o777).toString(8)} ${readFileSync(join(root, at), 'base64')}`
      }
    }
    if (existsSync(join(root, folder))) walk(folder)
    return found
  }

  function gitCalls() {
    return readFileSync(gitLog, 'utf8').split('\n').filter(Boolean).map(line => JSON.parse(line))
  }
}

export function writeSkillText(name, description = 'An example.', body = '') {
  return `---\nname: ${name}\ndescription: ${description}\n---\n\n# ${name}\n${body}`
}

export const PROJECT = fileURLToPath(new URL('../../', import.meta.url)).replace(/\/$/, '')
const SCRATCH = join(PROJECT, '.tmp')
const FAKE_GIT = join(PROJECT, 'tests/helpers/fake-git.mjs')
const PRETEND_TERMINAL = new URL('pretend-terminal.mjs', import.meta.url).href
