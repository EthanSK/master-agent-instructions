// Checks the catalogue rules, how choices are expanded, and the commands people
// copy. Run with `node --test tests/catalog.test.mjs`. — Claude Opus 5.6
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { test } from 'node:test'
import { checkCatalog, isSafeRelativePath, readCatalog } from '../scripts/lib/catalog.mjs'
import { describePlatforms, findCatalogSkill, linkToSkill, selectSkills, worksOn } from '../scripts/lib/selection.mjs'
import { quoteForShell, writeAgentPrompt, writeSetupCommands } from '../scripts/lib/setup-command.mjs'

const { skills } = readCatalog()

const example = {
  id: 'bread', name: 'bread', description: 'Bake bread.', repository: 'https://github.com/EthanSK/bread', branch: 'main',
  revision: 'a'.repeat(40), path: '.', entry: 'SKILL.md', mode: 'install', requires: [], platforms: [], needs: ['An oven']
}

test('a catalogue with anything unsafe in it is refused, with every problem listed', () => {
  const wrong = {
    id: ['Bread', 'my bread', '../bread', '-bread', '--yes'],
    name: ['..', '../bread', 'a/b', '.hidden', '', 'C:'],
    description: ['', '  ', null],
    repository: ['http://github.com/EthanSK/bread', 'https://github.com/someone/bread', 'https://github.com/EthanSK/bread/tree/main', 'ext::sh -c id', 'https://github.com/EthanSK/..'],
    branch: ['--upload-pack=x', '', 'a b'],
    revision: ['main', 'A'.repeat(40), 'a'.repeat(39), `${'a'.repeat(40)}\n`],
    path: ['..', '/etc', 'skills/../..', 'skills//bread', '', '.git'],
    entry: ['README.md', '../SKILL.md'],
    mode: ['run', undefined],
    requires: ['bread', [1]],
    platforms: [null, ['']],
    needs: ['An oven', [null]]
  }
  for (const [field, values] of Object.entries(wrong)) {
    for (const value of values) {
      assert.throws(() => checkCatalog({ version: 1, skills: [{ ...example, [field]: value }] }), new RegExp(`has an invalid ${field}`), `${field}: ${JSON.stringify(value)}`)
    }
  }
  assert.throws(() => checkCatalog({ version: 2, skills: [] }), /needs "version": 1/)
  assert.throws(() => checkCatalog({ version: 1, skills: [example, example] }), /bread is listed twice/)
  assert.throws(() => checkCatalog({ version: 1, skills: [{ ...example, requires: ['oven'] }] }), /bread needs oven, which isn't in the catalogue/)
  assert.throws(() => checkCatalog({ version: 1, skills: [{ ...example, requires: ['oven'] }, { ...example, id: 'oven', mode: 'guide' }] }), /bread needs oven, which has its own setup steps/)
  assert.throws(() => checkCatalog({ version: 1, skills: [{ ...example, name: '..', path: '..' }] }), /invalid name\n {2}bread has an invalid path/)
  assert.throws(() => readCatalog('/missing/catalog.json'), /^Error: \/missing\/catalog\.json is missing$/)
  assert.doesNotThrow(() => checkCatalog({ version: 1, skills: [example] }))
})

test('safe paths stay inside their folder on every computer', () => {
  for (const path of ['SKILL.md', 'a/b/c.md', '..hidden', 'a..b', '.gitignore', 'with space.md']) assert.ok(isSafeRelativePath(path), path)
  for (const path of ['', '.', '..', '/a', 'a/', 'a//b', 'a/../b', './a', 'a\\b', 'C:a', 'a\0b', '.git', 'a/.Git/b', null]) assert.ok(!isSafeRelativePath(path), String(path))
})

test('needed skills come first and say what needs them', () => {
  const { selected, neededBy, unknown } = selectSkills(skills, ['voice-mode-skill', 'whats-next', 'nope'])
  const ids = selected.map(skill => skill.id)
  assert.equal(ids.at(-1), 'voice-mode-skill')
  assert.deepEqual([...ids].sort(), ['learned-user-preferences', 'response-preferences', 'voice-mode-skill', 'whats-next'])
  assert.deepEqual(neededBy.get('response-preferences'), ['voice-mode-skill'])
  assert.equal(neededBy.get('whats-next'), undefined, 'chosen directly')
  assert.deepEqual(unknown, ['nope'])

  const circle = [{ id: 'a', requires: ['b'] }, { id: 'b', requires: ['a'] }]
  assert.deepEqual(selectSkills(circle, ['a']).selected.map(skill => skill.id), ['b', 'a'])
})

test('a name used by two skills has to be typed as an ID', () => {
  assert.equal(findCatalogSkill(skills, 'whats-next').skill.id, 'whats-next')
  const { skill, sameName } = findCatalogSkill(['mac','windows'].map(os => ({...example, id:'speech-'+os, name:'speech'})), 'speech')
  assert.equal(skill, undefined)
  assert.deepEqual(sameName.map(other => other.id), ['speech-mac', 'speech-windows'])
})

test('platforms and links are written for people', () => {
  assert.equal(describePlatforms({ platforms: ['darwin'] }), 'macOS')
  assert.equal(describePlatforms({ platforms: ['darwin', 'linux', 'win32'] }), 'macOS, Linux or Windows')
  assert.equal(describePlatforms({ platforms: [] }), '')
  assert.ok(worksOn({ platforms: [] }, 'freebsd'))
  assert.ok(!worksOn({ platforms: ['darwin'] }, 'linux'))
  assert.deepEqual(linkToSkill({ ...example, path: 'skills/my bread' }), {
    project: `https://github.com/EthanSK/bread/tree/${'a'.repeat(40)}`,
    file: `https://github.com/EthanSK/bread/blob/${'a'.repeat(40)}/skills/my%20bread/SKILL.md`
  })
})

test('copied commands say exactly what was chosen', () => {
  assert.equal(writeSetupCommands(), 'git clone https://github.com/EthanSK/master-agent-instructions.git\ncd master-agent-instructions\nnode scripts/master.mjs setup')
  assert.equal(
    writeSetupCommands({ skills: ['whats-next', 'response-preferences'], startup: false, codexHome: ' ~/My Codex ' }).split('\n').at(-1),
    "node scripts/master.mjs setup whats-next response-preferences --no-startup --codex-home ~/'My Codex'"
  )
  const prompt = writeAgentPrompt({ skills: ['whats-next', 'response-preferences'], startup: false, codexHome: '~/work' })
  for (const part of ['whats-next and response-preferences', '~/work', 'Leave AGENTS.md alone', '--dry-run', 'ask before']) assert.ok(prompt.includes(part), part)
})

test('quoted paths survive a real shell', { skip: process.platform === 'win32' }, () => {
  const paths = ['/plain/path', '/with space', "/it's here", '/a"b', '/$HOME/`id`', '/back\\slash', '/semi;colon&more', '/日本語', '/new\nline', '-dash', '*', '']
  for (const path of paths) {
    const { stdout } = spawnSync('/bin/sh', ['-c', `printf %s ${quoteForShell(path)}`], { env: {}, encoding: 'utf8' })
    assert.equal(stdout, path, JSON.stringify(path))
  }
  const { stdout } = spawnSync('/bin/sh', ['-c', `printf %s ${quoteForShell('~/My Codex')}`], { env: { HOME: '/home/me' }, encoding: 'utf8' })
  assert.equal(stdout, '/home/me/My Codex')
  assert.equal(quoteForShell('C:\\Users\\me\\codex', 'win32'), 'C:\\Users\\me\\codex')
  assert.equal(quoteForShell("C:\\It's here", 'win32'), "'C:\\It''s here'")
})
