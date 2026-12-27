// Checks that skills are found where they really live, once each, without
// writing anything down. Run with `node --test tests/local-skills.test.mjs`.
// — Claude Opus 5.6
import assert from 'node:assert/strict'
import { chmodSync, realpathSync } from 'node:fs'
import { join } from 'node:path'
import { test } from 'node:test'
import { readSkillDetails } from '../scripts/lib/frontmatter.mjs'
import { findLocalSkills } from '../scripts/lib/local-skills.mjs'
import { choosePlaces, listCodexRoots, listSkillRoots, showPath } from '../scripts/lib/places.mjs'
import { makeSandbox, writeSkillText } from './helpers/sandbox.mjs'

const SKILLS = 'home/.codex/skills'

/** Reads the sandbox's own folders only, so skills on the computer running the test can't affect it. — Claude Opus 5.6 */
function findIn(box, options = {}) {
  const places = choosePlaces({ env: {}, home: box.home, cwd: box.project, ...options })
  const { skills, notes } = findLocalSkills(listSkillRoots(places).filter(root => root.path.startsWith(box.root)))
  return { skills, notes, names: skills.map(skill => skill.name).sort(), byName: name => skills.find(skill => skill.name === name) }
}

test('names and descriptions are read from every common way of writing them', () => {
  const read = fields => readSkillDetails(`---\n${fields}\n---\n\n# Title\n\nname: not this one\n`)
  const expected = { name: 'bread', description: 'Bake bread: slowly, at home.' }
  for (const fields of [
    'name: bread\ndescription: "Bake bread: slowly, at home."',
    "name: 'bread'\ndescription: 'Bake bread: slowly, at home.'",
    'description: Bake bread: slowly, at home.\nname: bread # the short name',
    'name: bread\ndescription: >\n  Bake bread:\n  slowly, at home.',
    'name: bread\ndescription: |-\n  Bake bread: slowly,\n  at home.\nmetadata:\n  name: other',
    'name: bread\ndescription: Bake bread:\n  slowly,\n  at home.',
    'name: bread\r\ndescription: "Bake bread: slowly,\r\n  at home."'
  ]) assert.deepEqual(read(fields), expected, fields)
  assert.equal(read('name: a\ndescription: "Say \\"hi\\" \\u2026"').description, 'Say "hi" …')
  assert.equal(read("name: a\ndescription: 'It''s here'").description, "It's here")
  for (const text of ['', '# No details', '---\nname: never closed', '\uFEFF---\ndescription:\n---\n']) {
    assert.deepEqual(readSkillDetails(text), { name: '', description: '' }, JSON.stringify(text))
  }
  assert.equal(readSkillDetails('\uFEFF---\nname: with-mark\n---\n').name, 'with-mark')
})

test('links lead to one entry at the real file', t => {
  const box = makeSandbox(t)
  const real = realpathSync(box.writeSkill('checkouts/bread', { description: 'Bake bread.' }))
  box.link(`${SKILLS}/bread`, 'checkouts/bread')
  box.link('home/.agents/skills/bread', 'checkouts/bread')
  box.link('home/.claude/skills/also-bread/SKILL.md', 'checkouts/bread/SKILL.md')
  const { skills, notes } = findIn(box)
  assert.equal(skills.length, 1)
  assert.equal(skills[0].file, real)
  assert.equal(skills[0].folder, join(realpathSync(box.root), 'checkouts/bread'))
  assert.equal(skills[0].source, 'Codex')
  assert.deepEqual(skills[0].alsoAt, [join(box.home, '.agents/skills/bread/SKILL.md'), join(box.home, '.claude/skills/also-bread/SKILL.md')])
  assert.deepEqual(notes, [])
})

test('links that go round in circles still finish', t => {
  const box = makeSandbox(t)
  box.writeSkill(`${SKILLS}/bread`)
  box.link(`${SKILLS}/bread/everything`, SKILLS)
  box.link(`${SKILLS}/again`, 'home')
  box.link(`${SKILLS}/myself`, `${SKILLS}/myself`)
  assert.deepEqual(findIn(box).names, ['bread'])
})

test('a skill inside another skill names its owner, however it was reached', t => {
  const box = makeSandbox(t)
  box.writeSkill('checkouts/baking', { name: 'baking' })
  box.writeSkill('checkouts/baking/skills/bread', { name: 'bread' })
  box.link('home/.claude/skills/bread', 'checkouts/baking/skills/bread')
  box.link(`${SKILLS}/baking`, 'checkouts/baking')
  const { byName, names } = findIn(box)
  assert.deepEqual(names, ['baking', 'bread'])
  assert.equal(byName('bread').insideSkill, 'baking')
  assert.equal(byName('baking').insideSkill, null)
})

test('separate copies with one name are pointed out', t => {
  const box = makeSandbox(t)
  box.writeSkill(`${SKILLS}/bread`, { description: 'Bake bread.' })
  box.writeSkill('home/.agents/skills/bread', { description: 'Bake bread.' })
  box.writeSkill('home/.claude/skills/bread', { description: 'An older recipe.' })
  const [first] = findIn(box).skills
  assert.equal(first.source, 'Codex')
  assert.deepEqual(first.sameName.map(other => [showPath(other.file, realpathSync(box.home)), other.identical]), [
    ['~/.agents/skills/bread/SKILL.md', true],
    ['~/.claude/skills/bread/SKILL.md', false]
  ])
})

test('samples, tools and hidden folders are left out', t => {
  const box = makeSandbox(t)
  box.writeSkill(`${SKILLS}/baking`)
  for (const folder of ['templates/new-skill', 'tests/fixtures/broken', 'node_modules/some-package', '.git/hidden']) box.writeSkill(`${SKILLS}/baking/${folder}`)
  box.writeSkill(`${SKILLS}/examples`, { name: 'real-skill-in-a-folder-called-examples' })
  box.writeSkill(`${SKILLS}/.system/built-in`)
  box.writeSkill(`${SKILLS}/.trash/old`)
  assert.deepEqual(findIn(box).names, ['baking', 'built-in', 'real-skill-in-a-folder-called-examples'])
})

test('a lowercase skill.md counts, and a missing name falls back to the folder', t => {
  const box = makeSandbox(t)
  box.write(`${SKILLS}/bread/skill.md`, '# Bread\n')
  const [skill] = findIn(box).skills
  assert.equal(skill.name, 'bread')
  assert.equal(skill.description, '')
  assert.match(skill.file, /\/skill\.md$/)
})

test('broken links and unreadable folders are reported without hiding other skills', t => {
  const box = makeSandbox(t)
  box.writeSkill(`${SKILLS}/bread`)
  box.link(`${SKILLS}/gone`, 'nowhere')
  box.link(`${SKILLS}/half/SKILL.md`, 'nowhere/SKILL.md')
  const locked = join(box.root, SKILLS, 'locked')
  box.writeSkill(`${SKILLS}/locked`)
  chmodSync(locked, 0o000)
  try {
    const { names, notes } = findIn(box)
    if (process.getuid?.() !== 0) {
      assert.deepEqual(names, ['bread'])
      assert.ok(notes.some(note => note.includes('locked could not be read (EACCES)')), notes.join('\n'))
    }
    assert.ok(notes.some(note => note.includes('/gone is a link to something that no longer exists')))
    assert.ok(notes.some(note => note.includes('/half/SKILL.md is a link to something that no longer exists')))
  } finally {
    chmodSync(locked, 0o755)
  }
})

test('project skills come first, from the current folder up to the repository', t => {
  const box = makeSandbox(t)
  box.writeSkill('project/.agents/skills/bread', { description: 'For this project.' })
  box.writeSkill('project/app/.claude/skills/cakes')
  box.writeSkill('.agents/skills/outside')
  box.writeSkill(`${SKILLS}/bread`, { description: 'For everything.' })
  box.write('project/app/deep/file.txt', '')
  const { skills, names, byName } = findIn(box, { cwd: join(box.project, 'app/deep') })
  assert.deepEqual(names, ['bread', 'bread', 'cakes'])
  assert.equal(byName('bread').description, 'For this project.')
  assert.equal(skills.find(skill => skill.name === 'cakes').source, 'This project')
})

test('personal skills are not mistaken for project skills in the home folder', t => {
  const box = makeSandbox(t)
  box.writeSkill('home/.agents/skills/bread')
  box.writeSkill(`${SKILLS}/cakes`)
  box.write('home/.git/HEAD', '')
  const { byName } = findIn(box, { cwd: box.home })
  assert.equal(byName('bread').source, 'Shared agent skills')
  assert.equal(byName('cakes').source, 'Codex')
})

test('the Codex folder follows the option, then the installed copy, then CODEX_HOME', t => {
  const box = makeSandbox(t)
  const { folder } = box.download()
  const chosen = options => choosePlaces({ home: box.home, cwd: box.project, env: {}, ...options }).codexHome
  assert.equal(chosen(), join(box.home, '.codex'))
  assert.equal(chosen({ env: { CODEX_HOME: '~/other' } }), join(box.home, 'other'))
  assert.equal(chosen({ env: { CODEX_HOME: '~/other' }, codexHome: 'relative' }), join(box.project, 'relative'))
  assert.equal(box.run(folder, ['setup', '--codex-home', join(box.home, 'work'), '--yes']).code, 0)
  const packageFolder = join(box.home, 'work/skills/master-agent-instructions')
  assert.equal(chosen({ env: { CODEX_HOME: '~/other' }, packageFolder }), join(box.home, 'work'))
  assert.equal(chosen({ env: { CODEX_HOME: '~/other' }, packageFolder: folder }), join(box.home, 'other'))
})

test('only folders Codex reads count when setup looks for an existing skill', t => {
  const box = makeSandbox(t)
  const paths = options => listCodexRoots(choosePlaces({ env: {}, home: box.home, cwd: box.project, ...options })).map(root => root.path)
  assert.deepEqual(paths(), [join(box.home, '.codex/skills'), join(box.home, '.agents/skills'), '/etc/codex/skills'])
  assert.deepEqual(paths({ skillsDir: '~/.agents/skills' }), paths())
  assert.deepEqual(paths({ skillsDir: '~/.claude/skills' }), [join(box.home, '.claude/skills')])
})

test('find separates installed, other project and public skills, and writes nothing', t => {
  const box = makeSandbox(t)
  const { folder } = box.download()
  box.writeSkill(`${SKILLS}/secret-bread`, { description: 'Bake bread for a private party.' })
  box.writeSkill('checkouts/bakery/.git-placeholder', { name: 'unrelated' })
  box.write('checkouts/bakery/.git/HEAD', '')
  box.writeSkill('checkouts/bakery/.agents/skills/oven', { description: 'Run the bakery oven for bread.' })
  box.write('home/.codex/master-agent-instructions/roots.json', JSON.stringify({ communication: ['secret-bread','oven'], workspaces: [join(box.root, 'checkouts')] }))
  const before = box.snapshot('.')

  const result = box.run(folder, ['find', 'bake', 'bread', '--json'])
  assert.equal(result.code, 0, result.err)
  const found = JSON.parse(result.out)
  assert.equal(found.request, 'bake bread')
  assert.deepEqual(found.installed.map(skill => skill.name), ['secret-bread'])
  assert.deepEqual(found.installed[0].matched, ['bake', 'bread'])
  assert.deepEqual(found.otherProjects.map(skill => [skill.name, skill.source]), [['oven', 'Project reference (bakery)']])
  assert.ok(!('fingerprint' in found.installed[0]))

  const text = box.run(folder, ['find', 'bake bread']).out
  assert.match(text, /^1 installed skill fits “bake bread”\n\nsecret-bread\n {2}Bake bread for a private party\.\n {2}~\/\.codex\/skills\/secret-bread\/SKILL\.md\n\nIn other projects\n {2}oven /)
  assert.match(box.run(folder, ['list']).out, /secret-bread/)
  assert.deepEqual(box.snapshot('.'), before)
  assert.deepEqual(box.gitCalls(), [])
})

test('find offers public skills that are not here, with a command that works', t => {
  const box = makeSandbox(t)
  const { folder, skill } = box.download()
  box.publish(skill('recover-missed-speech'), { 'SKILL.md': writeSkillText('recover-missed-speech', skill('recover-missed-speech').description) })
  const request = 'recover the dictation I lost'
  const offered = box.run(folder, ['find', request])
  assert.match(offered.out, /^No installed skills found for “recover the dictation I lost”\n\nPublic skills you could add\n {2}recover-missed-speech\. /)
  assert.match(offered.out, / {4}node .+\/scripts\/master\.mjs add recover-missed-speech/)
  assert.equal(box.run(folder, ['add', 'recover-missed-speech', '--yes']).code, 0)
  const found = JSON.parse(box.run(folder, ['find', request, '--json']).out)
  assert.equal(found.installed[0].name, 'recover-missed-speech')
  assert.ok(!found.available.some(other => other.id === 'recover-missed-speech'))
})

test('extra folders can be given once or saved privately', t => {
  const box = makeSandbox(t)
  const { folder } = box.download()
  box.writeSkill('shared one/bread', { description: 'Bake bread.' })
  box.writeSkill('shared-two/cakes', { description: 'Bake cakes.' })
  const names = args => JSON.parse(box.run(folder, ['list', '--json', ...args]).out).skills.filter(skill => skill.file.includes('/shared')).map(skill => skill.name)
  assert.deepEqual(names([]), [])
  assert.deepEqual(names(['--look-in', join(box.root, 'shared one')]), [])
  box.write('home/.codex/master-agent-instructions/roots.json', JSON.stringify({ communication: ['bread','cakes'] }))
  assert.deepEqual(names(['--look-in', join(box.root, 'shared one'), '--look-in', '../shared-two']), ['bread', 'cakes'])
  box.write('home/.codex/master-agent-instructions/roots.json', JSON.stringify({ communication: ['bread','cakes'], folders: [join(box.root, 'shared one')] }))
  assert.deepEqual(names([]), ['bread'])

  box.write('home/.codex/master-agent-instructions/roots.json', '{ "folders": ["bread"] }')
  const wrong = box.run(folder, ['find', 'bread'])
  assert.equal(wrong.code, 1)
  assert.match(wrong.err, /~\/\.codex\/master-agent-instructions\/roots\.json needs a fix\. Use absolute paths/)
})

test('Master Agent Instructions never suggests itself', t => {
  const box = makeSandbox(t)
  const { folder } = box.download()
  assert.equal(box.run(folder, ['setup', '--yes']).code, 0)
  const found = JSON.parse(box.run(folder, ['find', 'find the right master agent skill', '--json']).out)
  assert.ok(![...found.installed, ...found.available].some(skill => skill.name === 'master-agent-instructions'))
})
