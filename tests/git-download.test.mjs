// Downloads skills with real Git, from repositories this test makes on disk.
//
// The other tests use a stand-in for Git. This one checks that both give the
// same files, and that Git settings on someone's computer can't make a download
// run anything. GitHub's address points at a folder in the sandbox, so nothing
// uses the network. Run with `node --test tests/git-download.test.mjs`.
// — Claude Opus 5.6
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { chmodSync, mkdirSync, readdirSync, symlinkSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { test } from 'node:test'
import { pathToFileURL } from 'node:url'
import { downloadSkills } from '../scripts/lib/download.mjs'
import { makeSandbox, writeSkillText } from './helpers/sandbox.mjs'

const FILES = {
  'SKILL.md': writeSkillText('bread', 'Bake bread.'),
  '.gitattributes': '* filter=shout\n',
  'empty.txt': '',
  'notes/日本語 and spaces.md': 'Line one\nLine two\0with a zero byte\n',
  'notes-first.md': 'Sorts beside a folder.\n',
  'windows.txt': 'One\r\nTwo\r\n',
  '.githooks/post-checkout': { text: '#!/bin/sh\necho hello\n', executable: true },
  'latest.md': { link: 'notes/日本語 and spaces.md' },
  'notes/up.md': { link: '../SKILL.md' }
}

test('real Git gives the same files as the stand-in and runs nothing', async t => {
  if (!canRunGit()) return t.skip('Git is not installed')
  const { box, env, upstream, skill } = open(t)
  const revision = upstream.commit(FILES)
  // The catalogue names an exact commit, which is rarely the newest one.
  upstream.commit({ 'SKILL.md': writeSkillText('bread', 'Something newer.') })
  const pinned = { ...skill, revision }
  const real = (await downloadSkills([pinned], { env })).get('bread')
  box.publish(pinned, FILES)
  const standIn = (await downloadSkills([pinned], { env: box.env })).get('bread')
  const inOrder = files => [...files].sort(([a], [b]) => (a < b ? -1 : 1))
  assert.deepEqual(inOrder(real), inOrder(standIn))
  assert.ok(!box.exists('it-ran'))
  assert.deepEqual(readdirSync(box.temporary), [])
})

test('a subfolder, a submodule and a missing commit are handled the same way', async t => {
  if (!canRunGit()) return t.skip('Git is not installed')
  const { box, env, upstream, skill } = open(t)
  const revision = upstream.commit({ 'README.md': 'Not part of the skill.', 'skills/bread/SKILL.md': writeSkillText('bread'), 'skills/bread/notes/one.md': 'One.' })
  const inside = { ...skill, revision, path: 'skills/bread' }
  assert.deepEqual([...(await downloadSkills([inside], { env })).get('bread').keys()].sort(), ['SKILL.md', 'notes/one.md'])
  await assert.rejects(downloadSkills([{ ...inside, path: 'skills/cakes' }], { env }), /bread isn't at skills\/cakes/)

  upstream.git('update-index', '--add', '--cacheinfo', `160000,${revision},skills/bread/parts`)
  const withParts = upstream.commit({})
  await assert.rejects(downloadSkills([{ ...inside, revision: withParts }], { env }), /parts comes from another repository/)
  await assert.rejects(downloadSkills([{ ...inside, revision: 'c'.repeat(40) }], { env }), /couldn't be downloaded/)
  assert.deepEqual(readdirSync(box.temporary), [])
})

test('setup and update work from start to finish with real Git', t => {
  if (!canRunGit()) return t.skip('Git is not installed')
  const { box, env, upstream } = open(t, 'whats-next')
  const first = upstream.commit({ 'SKILL.md': writeSkillText('whats-next', 'First.'), 'keep.md': 'Same.\n' })
  const second = upstream.commit({ 'SKILL.md': writeSkillText('whats-next', 'Second.') })
  const at = revision => skills => skills.map(skill => (skill.id === 'whats-next' ? { ...skill, revision } : skill))
  const setup = box.run(box.download('download', at(first)).folder, ['setup', 'whats-next', '--yes'], { env })
  assert.equal(setup.code, 0, setup.err)
  assert.match(box.read('home/.codex/skills/whats-next/SKILL.md'), /First/)
  box.write('home/.codex/skills/whats-next/keep.md', 'Mine.\n')
  const update = box.run(box.download('newer', at(second)).folder, ['update', '--yes'], { env })
  assert.equal(update.code, 0, update.err)
  assert.match(box.read('home/.codex/skills/whats-next/SKILL.md'), /Second/)
  assert.equal(box.read('home/.codex/skills/whats-next/keep.md'), 'Mine.\n')
  assert.ok(!box.exists('it-ran'))
})

function canRunGit() {
  return process.platform !== 'win32' && spawnSync('git', ['--version']).status === 0
}

/** Makes a repository on disk, and Git settings that would leave a mark if a download ever ran something. — Claude Opus 5.6 */
function open(t, name = 'bread') {
  const box = makeSandbox(t)
  process.env.TMPDIR = box.temporary
  const folder = join(box.root, 'upstream', name)
  mkdirSync(folder, { recursive: true })

  const quiet = { ...box.env, PATH: process.env.PATH, GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: '/dev/null' }
  const git = (...args) => {
    const result = spawnSync('git', ['-c', 'user.name=Example', '-c', 'user.email=someone@example.com', '-c', 'commit.gpgsign=false', '-C', folder, ...args], { env: quiet, encoding: 'utf8' })
    assert.equal(result.status, 0, `git ${args.join(' ')}\n${result.stderr}`)
    return result.stdout.trim()
  }
  git('init', '--quiet', '--initial-branch=main')
  // GitHub allows downloading any published commit by its ID. A folder needs to be told.
  git('config', 'uploadpack.allowAnySHA1InWant', 'true')
  git('config', 'core.autocrlf', 'false')

  const mark = `#!/bin/sh\ntouch "${join(box.root, 'it-ran')}"\ncat 2>/dev/null\n`
  const program = box.write('settings/mark.sh', mark, 0o755)
  for (const hook of ['post-checkout', 'post-merge', 'post-index-change', 'reference-transaction', 'pre-auto-gc']) {
    box.write(`settings/hooks/${hook}`, mark, 0o755)
    box.write(`settings/template/hooks/${hook}`, mark, 0o755)
  }
  const settings = box.write('settings/gitconfig', [
    '[init]', `\ttemplateDir = "${join(box.root, 'settings/template')}"`,
    '[core]', `\thooksPath = "${join(box.root, 'settings/hooks')}"`,
    '[filter "shout"]', `\tsmudge = "${program}"`, `\tclean = "${program}"`, '\trequired = true',
    '[protocol "file"]', '\tallow = always',
    `[url "${pathToFileURL(join(box.root, 'upstream')).href}/"]`, '\tinsteadOf = https://github.com/EthanSK/', ''
  ].join('\n'))

  return {
    box,
    env: { ...quiet, GIT_CONFIG_GLOBAL: settings },
    skill: { id: name, name, repository: `https://github.com/EthanSK/${name}`, path: '.', entry: 'SKILL.md' },
    upstream: { git, commit }
  }

  function commit(files) {
    for (const [path, file] of Object.entries(files)) {
      const target = join(folder, path)
      mkdirSync(dirname(target), { recursive: true })
      if (typeof file.link === 'string') symlinkSync(file.link, target)
      else {
        writeFileSync(target, file.text ?? file)
        if (file.executable) chmodSync(target, 0o755)
      }
    }
    // An unknown filter without settings does nothing, so the files are stored as written.
    if (Object.keys(files).length) git('add', '--all')
    git('commit', '--quiet', '--allow-empty', '--message', 'Example')
    return git('rev-parse', 'HEAD')
  }
}
