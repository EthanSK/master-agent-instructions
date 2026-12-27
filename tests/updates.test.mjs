// Checks that updates and removals never lose anyone's edits.
// Run with `node --test tests/updates.test.mjs`. — Claude Opus 5.6
import assert from 'node:assert/strict'
import { chmodSync, readdirSync, renameSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { test } from 'node:test'
import { compareSkillFiles, createSkillFolder, fingerprintAll, readSkillFile, updateSkillFolder } from '../scripts/lib/skill-files.mjs'
import { makeSandbox, writeSkillText } from './helpers/sandbox.mjs'

const SKILLS = 'home/.codex/skills'
const STATE = 'home/.codex/master-agent-instructions'
const AGENTS = 'home/.codex/AGENTS.md'
const NEWER = 'b'.repeat(40)

/** Sets up two skills, then makes a newer download that has another version of both. — Claude Opus 5.6 */
function setUpWithNewerVersion(t, before, after) {
  const box = makeSandbox(t)
  const { folder, skill } = box.download()
  box.publish(skill('whats-next'), before)
  box.publish(skill('response-preferences'), { 'SKILL.md': writeSkillText('response-preferences', 'First.') })
  const setup = box.run(folder, ['setup', 'whats-next', 'response-preferences', '--yes'])
  assert.equal(setup.code, 0, setup.err)
  box.publish(skill('whats-next'), after, NEWER)
  box.publish(skill('response-preferences'), { 'SKILL.md': writeSkillText('response-preferences', 'Second.') }, NEWER)
  const newer = box.download('newer', skills => skills.map(other => (['whats-next', 'response-preferences'].includes(other.id) ? { ...other, revision: NEWER } : other)))
  return { box, folder, newer: newer.folder }
}

test('an update changes untouched files and keeps edited ones', t => {
  const { box, newer } = setUpWithNewerVersion(t, {
    'SKILL.md': writeSkillText('whats-next', 'First.'),
    'keep.md': 'Same in both.\n',
    'edited.md': 'Same in both.\n',
    'deleted-here.md': 'Same in both.\n',
    'dropped.md': 'Gone from the new version.\n',
    'dropped-but-edited.md': 'Gone from the new version.\n',
    'old/deep/file.md': 'Moves away.\n',
    'run.sh': 'echo hi\n'
  }, {
    'SKILL.md': writeSkillText('whats-next', 'Second.'),
    'keep.md': 'Same in both.\n',
    'edited.md': 'Same in both.\n',
    'deleted-here.md': 'Same in both.\n',
    'new/file.md': 'Only in the new version.\n',
    'run.sh': { text: 'echo hi\n', executable: true }
  })
  box.write(`${SKILLS}/whats-next/edited.md`, 'My words.\n')
  box.write(`${SKILLS}/whats-next/dropped-but-edited.md`, 'My words.\n')
  box.write(`${SKILLS}/whats-next/mine.md`, 'A file I added.\n')
  rmSync(join(box.root, SKILLS, 'whats-next/deleted-here.md'))

  const preview = box.run(newer, ['update', '--dry-run'])
  assert.match(preview.out, /whats-next, 5 files\. 3 files you changed stay as they are/)
  assert.match(box.read(`${SKILLS}/whats-next/SKILL.md`), /First/)

  const update = box.run(newer, ['update', '--yes'])
  assert.equal(update.code, 0, update.err)
  assert.match(box.read(`${SKILLS}/whats-next/SKILL.md`), /Second/)
  assert.equal(box.read(`${SKILLS}/whats-next/edited.md`), 'My words.\n')
  assert.equal(box.read(`${SKILLS}/whats-next/dropped-but-edited.md`), 'My words.\n')
  assert.equal(box.read(`${SKILLS}/whats-next/mine.md`), 'A file I added.\n')
  assert.equal(box.read(`${SKILLS}/whats-next/new/file.md`), 'Only in the new version.\n')
  for (const gone of ['deleted-here.md', 'dropped.md', 'old']) assert.ok(!box.exists(`${SKILLS}/whats-next/${gone}`), gone)
  assert.match(box.snapshot(SKILLS)[`${SKILLS}/whats-next/run.sh`], /^755 /)
  assert.match(box.read(`${SKILLS}/response-preferences/SKILL.md`), /Second/)

  const again = box.run(newer, ['update'])
  assert.equal(again.code, 0, again.err)
  assert.match(again.out, /Nothing to change/)
})

test('a file changed on both sides leaves the whole skill alone', t => {
  const { box, newer } = setUpWithNewerVersion(t,
    { 'SKILL.md': writeSkillText('whats-next', 'First.'), 'other.md': 'First.\n' },
    { 'SKILL.md': writeSkillText('whats-next', 'Second.'), 'other.md': 'Second.\n' })
  box.write(`${SKILLS}/whats-next/SKILL.md`, writeSkillText('whats-next', 'Mine.'))
  const before = box.snapshot(`${SKILLS}/whats-next`)

  const update = box.run(newer, ['update', '--yes'])
  assert.equal(update.code, 0, update.err)
  assert.match(update.out, /Left as is\n {2}whats-next\. You and the new version both changed SKILL\.md/)
  assert.deepEqual(box.snapshot(`${SKILLS}/whats-next`), before)
  // Other skills don't wait for that one to be sorted out.
  assert.match(box.read(`${SKILLS}/response-preferences/SKILL.md`), /Second/)

  // The plan says how to take the new version. The edited folder is still there afterwards.
  assert.equal(box.run(newer, ['remove', 'whats-next', '--yes']).code, 0)
  assert.equal(box.run(newer, ['add', 'whats-next', '--yes']).code, 0)
  assert.match(box.read(`${SKILLS}/whats-next/SKILL.md`), /Second/)
  const [kept] = readdirSync(join(box.root, STATE, 'removed'))
  assert.match(box.read(`${STATE}/removed/${kept}/SKILL.md`), /Mine/)
})

test('the same edit on both sides is not a conflict', t => {
  const { box, newer } = setUpWithNewerVersion(t,
    { 'SKILL.md': writeSkillText('whats-next', 'First.') },
    { 'SKILL.md': writeSkillText('whats-next', 'Second.') })
  box.write(`${SKILLS}/whats-next/SKILL.md`, writeSkillText('whats-next', 'Second.'))
  const update = box.run(newer, ['update', 'whats-next', '--yes'])
  assert.equal(update.code, 0, update.err)
  assert.match(update.out, /Already up to date\n {2}whats-next/)
  assert.doesNotMatch(box.run(newer, ['status']).out, /whats-next, newer version available/)
})

test('a reviewed commit applies only to the skill it was given for', t => {
  const box = makeSandbox(t)
  const { folder, skill } = box.download()
  const needed = ['response-preferences', 'whats-next', 'learned-user-preferences']
  for (const id of ['voice-mode-skill', ...needed]) box.publish(skill(id), { 'SKILL.md': writeSkillText(id, 'First.') })
  assert.equal(box.run(folder, ['setup', 'voice-mode-skill', '--yes']).code, 0)
  box.publish(skill('voice-mode-skill'), { 'SKILL.md': writeSkillText('voice-mode-skill', 'Reviewed.') }, NEWER)
  const update = box.run(folder, ['update', 'voice-mode-skill', '--revision', NEWER, '--yes'])
  assert.equal(update.code, 0, update.err)
  assert.match(box.read(`${SKILLS}/voice-mode-skill/SKILL.md`), /Reviewed/)
  for (const id of needed) assert.match(box.read(`${SKILLS}/${id}/SKILL.md`), /First/)
})

test('a reviewed commit stays until the catalogue has something new', t => {
  const { box, folder, newer } = setUpWithNewerVersion(t, { 'SKILL.md': writeSkillText('whats-next', 'First.') }, { 'SKILL.md': writeSkillText('whats-next', 'Second.') })
  const catalog = JSON.parse(box.read('download/master-agent-instructions/catalog.json'))
  const listed = catalog.skills.find(skill => skill.id === 'whats-next')
  const reviewed = 'c'.repeat(40)
  box.publish(listed, { 'SKILL.md': writeSkillText('whats-next', 'Reviewed.') }, reviewed)
  assert.equal(box.run(folder, ['update', 'whats-next', '--revision', reviewed, '--yes']).code, 0)

  // This catalogue still names the older commit, so none of these may go back to it.
  for (const args of [['update'], ['update', 'whats-next'], ['add', 'whats-next'], ['setup', 'whats-next']]) {
    const result = box.run(folder, [...args, '--yes'])
    assert.equal(result.code, 0, result.err)
    assert.match(result.out, /Nothing to change/, args.join(' '))
  }
  assert.match(box.read(`${SKILLS}/whats-next/SKILL.md`), /Reviewed/)
  assert.doesNotMatch(box.run(folder, ['status']).out, /newer version available/)

  // Someone can still go back by naming the commit.
  assert.equal(box.run(folder, ['update', 'whats-next', '--revision', listed.revision, '--yes']).code, 0)
  assert.match(box.read(`${SKILLS}/whats-next/SKILL.md`), /First/)
  assert.equal(box.run(folder, ['update', 'whats-next', '--revision', reviewed, '--yes']).code, 0)

  assert.match(box.run(newer, ['status']).out, /whats-next, newer version available/)
  assert.equal(box.run(newer, ['update', '--yes']).code, 0)
  assert.match(box.read(`${SKILLS}/whats-next/SKILL.md`), /Second/)
})

test('setup from a newer download updates Master Agent Instructions and keeps edits to it', t => {
  const { box, newer } = setUpWithNewerVersion(t, { 'SKILL.md': writeSkillText('whats-next') }, { 'SKILL.md': writeSkillText('whats-next') })
  const mine = `${box.read(`${SKILLS}/master-agent-instructions/references/setup.md`)}\nMy note.\n`
  box.write(`${SKILLS}/master-agent-instructions/references/setup.md`, mine)
  const result = box.run(newer, ['setup', '--yes'])
  assert.equal(result.code, 0, result.err)
  assert.match(result.out, /Will be updated\n {2}master-agent-instructions, 1 file\. 1 file you changed stays as it is/)
  assert.equal(box.read(`${SKILLS}/master-agent-instructions/catalog.json`), box.read('newer/master-agent-instructions/catalog.json'))
  assert.equal(box.read(`${SKILLS}/master-agent-instructions/references/setup.md`), mine)
})

test('a deleted skill stays deleted until it is added again', t => {
  const { box, newer } = setUpWithNewerVersion(t, { 'SKILL.md': writeSkillText('whats-next', 'First.') }, { 'SKILL.md': writeSkillText('whats-next', 'Second.') })
  rmSync(join(box.root, SKILLS, 'whats-next'), { recursive: true })
  assert.equal(box.run(newer, ['update', '--yes']).code, 0)
  assert.ok(!box.exists(`${SKILLS}/whats-next`))
  assert.match(box.run(newer, ['update', 'whats-next', '--yes']).err, /no longer in the skills folder\. Use add to bring it back/)
  assert.equal(box.run(newer, ['add', 'whats-next', '--yes']).code, 0)
  assert.match(box.read(`${SKILLS}/whats-next/SKILL.md`), /Second/)
})

test('a skill replaced by a link stops being updated', t => {
  const { box, newer } = setUpWithNewerVersion(t, { 'SKILL.md': writeSkillText('whats-next', 'First.') }, { 'SKILL.md': writeSkillText('whats-next', 'Second.') })
  renameSync(join(box.root, SKILLS, 'whats-next'), join(box.root, 'my-checkout'))
  box.link(`${SKILLS}/whats-next`, 'my-checkout')
  const update = box.run(newer, ['update', 'whats-next', '--yes'])
  assert.equal(update.code, 0, update.err)
  assert.match(update.out, /whats-next is already at/)
  assert.match(box.read('my-checkout/SKILL.md'), /First/)
})

test('removing moves folders away and can be undone', t => {
  const { box, folder } = setUpWithNewerVersion(t, { 'SKILL.md': writeSkillText('whats-next') }, { 'SKILL.md': writeSkillText('whats-next') })
  box.write(`${SKILLS}/whats-next/mine.md`, 'A file I added.\n')
  const before = box.snapshot(`${SKILLS}/whats-next`)

  const preview = box.run(folder, ['remove', 'whats-next', '--dry-run'])
  assert.match(preview.out, /Will be moved to ~\/\.codex\/master-agent-instructions\/removed\n {2}whats-next/)
  assert.deepEqual(box.snapshot(`${SKILLS}/whats-next`), before)

  assert.equal(box.run(folder, ['remove', 'whats-next', '--yes']).code, 0)
  assert.ok(!box.exists(`${SKILLS}/whats-next`))
  const [moved] = readdirSync(join(box.root, STATE, 'removed'))
  renameSync(join(box.root, STATE, 'removed', moved), join(box.root, SKILLS, 'whats-next'))
  assert.deepEqual(box.snapshot(`${SKILLS}/whats-next`), before)
})

test('a skill that another one needs is not removed by itself', t => {
  const box = makeSandbox(t)
  const { folder, skill } = box.download()
  for (const id of ['voice-mode-skill', 'response-preferences', 'whats-next', 'learned-user-preferences']) box.publish(skill(id), { 'SKILL.md': writeSkillText(id) })
  assert.equal(box.run(folder, ['setup', 'voice-mode-skill', '--yes']).code, 0)
  const before = box.snapshot()
  const refused = box.run(folder, ['remove', 'whats-next', '--yes'])
  assert.equal(refused.code, 1)
  assert.match(refused.err, /voice-mode-skill still needs whats-next/)
  assert.deepEqual(box.snapshot(), before)
  assert.equal(box.run(folder, ['remove', 'voice-mode-skill', 'whats-next', '--yes']).code, 0)
  assert.ok(box.exists(`${SKILLS}/response-preferences`))
})

test('removing Master Agent Instructions also takes its lines out', t => {
  const box = makeSandbox(t)
  const { folder } = box.download()
  box.write(AGENTS, '# My rules\n\nKeep it short.')
  assert.equal(box.run(folder, ['setup', '--yes']).code, 0)
  assert.notEqual(box.read(AGENTS), '# My rules\n\nKeep it short.')
  // This runs from the folder that is being moved.
  const installed = join(box.codexHome, 'skills/master-agent-instructions')
  const result = box.run(installed, ['remove', 'master-agent-instructions', '--yes'])
  assert.equal(result.code, 0, result.err)
  assert.equal(box.read(AGENTS), '# My rules\n\nKeep it short.')
  assert.ok(!box.exists(`${SKILLS}/master-agent-instructions`))
  // Removing it wasn't a choice about startup, so setting it up again adds the lines again.
  assert.equal(box.run(folder, ['setup', '--yes']).code, 0)
  assert.match(box.read(AGENTS), /master-agent-instructions:start/)
})

test('status shows edits, missing folders and newer versions', t => {
  const { box, newer } = setUpWithNewerVersion(t,
    { 'SKILL.md': writeSkillText('whats-next', 'First.') },
    { 'SKILL.md': writeSkillText('whats-next', 'Second.') })
  box.write(`${SKILLS}/whats-next/SKILL.md`, 'Mine.')
  rmSync(join(box.root, SKILLS, 'response-preferences'), { recursive: true })
  const { out } = box.run(newer, ['status'])
  assert.match(out, /Every chat {5}On/)
  assert.match(out, /whats-next, 1 file changed by you, newer version available/)
  assert.match(out, /response-preferences, no longer in the skills folder/)
})

test('a failed write puts every file back', { skip: process.getuid?.() === 0 && 'root can write anywhere' }, t => {
  const box = makeSandbox(t)
  const folder = join(box.root, 'skill')
  const text = contents => ({ data: Buffer.from(contents), executable: false })
  const first = new Map([['a.md', text('First.')], ['b.md', text('First.')], ['locked/c.md', text('First.')]])
  createSkillFolder(folder, first, join(box.root, 'state'))
  const before = box.snapshot('skill')

  const second = new Map([['a.md', text('Second.')], ['locked/c.md', text('Second.')], ['new.md', text('Second.')]])
  const changes = compareSkillFiles(folder, second, fingerprintAll(first))
  assert.deepEqual(changes, { write: ['a.md', 'locked/c.md', 'new.md'], remove: ['b.md'], kept: [], conflicts: [] })
  chmodSync(join(folder, 'locked'), 0o555)
  try {
    assert.throws(() => updateSkillFolder(folder, second, changes), /EACCES/)
  } finally {
    chmodSync(join(folder, 'locked'), 0o755)
  }
  assert.deepEqual(box.snapshot('skill'), before)
})

test('a file can become a folder, and a folder a file', t => {
  const box = makeSandbox(t)
  const folder = join(box.root, 'skill')
  const text = contents => ({ data: Buffer.from(contents), executable: false })
  const first = new Map([['guide', text('A file.')], ['notes/one.md', text('In a folder.')]])
  const second = new Map([['guide/start.md', text('In a folder.')], ['notes', text('A file.')]])
  createSkillFolder(folder, first, join(box.root, 'state'))
  const changes = compareSkillFiles(folder, second, fingerprintAll(first))
  assert.deepEqual(changes.conflicts, [])
  updateSkillFolder(folder, second, changes)
  assert.equal(box.read('skill/guide/start.md'), 'In a folder.')
  assert.equal(box.read('skill/notes'), 'A file.')

  // A file someone added keeps its folder, so the new file there is a conflict.
  box.write('skill/guide/mine.md', 'Mine.')
  assert.deepEqual(compareSkillFiles(folder, first, fingerprintAll(second)).conflicts, ['guide'])
})

test('a new name that only changes letter case replaces the old one', t => {
  const box = makeSandbox(t)
  const text = contents => ({ data: Buffer.from(contents), executable: false })
  const first = new Map([['skill.md', text('First.')], ['Notes/one.md', text('First.')]])
  const add = name => createSkillFolder(join(box.root, name), first, join(box.root, 'state'))
  for (const words of ['First.', 'Second.']) {
    add(words)
    const folder = join(box.root, words)
    const second = new Map([['SKILL.md', text(words)], ['notes/one.md', text(words)]])
    const changes = compareSkillFiles(folder, second, fingerprintAll(first))
    assert.deepEqual(changes, { write: ['SKILL.md', 'notes/one.md'], remove: ['Notes/one.md', 'skill.md'], kept: [], conflicts: [] })
    updateSkillFolder(folder, second, changes)
    assert.deepEqual(Object.keys(box.snapshot(words)).sort(), [`${words}/SKILL.md`, `${words}/notes`, `${words}/notes/one.md`])
    assert.equal(box.read(`${words}/SKILL.md`), words)

    // Someone's edits count as edits to the same file, even where both names could exist.
    add(`edited ${words}`)
    box.write(`edited ${words}/skill.md`, 'Mine.')
    assert.deepEqual(compareSkillFiles(join(box.root, `edited ${words}`), second, fingerprintAll(first)).conflicts, ['SKILL.md'])
  }
})

test('a skill still works after its skill.md becomes SKILL.md', t => {
  const box = makeSandbox(t)
  const withEntry = (entry, revision) => skills => skills.map(skill => (skill.id === 'whats-next' ? { ...skill, entry, revision } : skill))
  const older = box.download('download', withEntry('skill.md', 'a'.repeat(40)))
  const newer = box.download('newer', withEntry('SKILL.md', NEWER))
  for (const { skill } of [older, newer]) box.publish(skill('whats-next'), { [skill('whats-next').entry]: writeSkillText('whats-next') })
  assert.equal(box.run(older.folder, ['setup', 'whats-next', '--yes']).code, 0)
  const update = box.run(newer.folder, ['update', '--yes'])
  assert.equal(update.code, 0, update.err)
  assert.deepEqual(readdirSync(join(box.root, SKILLS, 'whats-next')), ['SKILL.md'])
})

test('an update never writes through a link someone added', t => {
  const box = makeSandbox(t)
  const folder = join(box.root, 'skill')
  const text = contents => ({ data: Buffer.from(contents), executable: false })
  const first = new Map([['SKILL.md', text('First.')], ['notes/one.md', text('First.')]])
  createSkillFolder(folder, first, join(box.root, 'state'))
  renameSync(join(folder, 'notes'), join(box.root, 'my-notes'))
  box.link('skill/notes', 'my-notes')
  const second = new Map([['SKILL.md', text('Second.')], ['notes/one.md', text('Second.')]])
  const changes = compareSkillFiles(folder, second, fingerprintAll(first))
  assert.deepEqual(changes.conflicts, ['notes/one.md'])
  assert.throws(() => updateSkillFolder(folder, second, changes), /conflicts/)
  assert.equal(readSkillFile(join(box.root, 'my-notes/one.md')).data.toString(), 'First.')
})
