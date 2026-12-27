// Checks that a download is complete and can't write outside its own folder.
// Uses the stand-in for Git, so it needs no network. git-download.test.mjs runs
// the same code with real Git. Run with `node --test tests/download.test.mjs`.
// — Claude Opus 5.6
import assert from 'node:assert/strict'
import { readdirSync } from 'node:fs'
import { test } from 'node:test'
import { downloadSkills } from '../scripts/lib/download.mjs'
import { makeSandbox, writeSkillText } from './helpers/sandbox.mjs'

function open(t, path = '.') {
  const box = makeSandbox(t)
  // Downloads are unpacked in the temporary folder, so point it at the sandbox.
  process.env.TMPDIR = box.temporary
  const skill = { id: 'bread', name: 'bread', repository: 'https://github.com/EthanSK/bread', revision: 'a'.repeat(40), path, entry: 'SKILL.md' }
  return { box, skill, get: (...skills) => downloadSkills(skills.length ? skills : [skill], { env: box.env }) }
}

test('files, links and permissions arrive exactly as published', async t => {
  const { box, skill, get } = open(t)
  box.publish(skill, {
    'SKILL.md': writeSkillText('bread'),
    'empty.txt': '',
    'notes/日本語 and spaces.md': 'Line one\nLine two\0with a zero byte\n',
    'run.sh': { text: '#!/bin/sh\n', executable: true },
    'latest.md': { link: 'notes/日本語 and spaces.md' },
    'notes/up.md': { link: '../SKILL.md' }
  })
  const files = (await get()).get('bread')
  assert.equal(files.size, 6)
  assert.equal(files.get('SKILL.md').data.toString(), writeSkillText('bread'))
  assert.equal(files.get('empty.txt').data.length, 0)
  assert.equal(files.get('notes/日本語 and spaces.md').data.toString(), 'Line one\nLine two\0with a zero byte\n')
  assert.equal(files.get('run.sh').executable, true)
  assert.equal(files.get('SKILL.md').executable, false)
  assert.deepEqual(files.get('latest.md'), { link: 'notes/日本語 and spaces.md' })
  assert.deepEqual(files.get('notes/up.md'), { link: '../SKILL.md' })
  assert.deepEqual(readdirSync(box.temporary), [])
})

test('a skill in a subfolder brings only that folder', async t => {
  const { box, skill, get } = open(t, 'skills/bread')
  box.publish(skill, { 'SKILL.md': writeSkillText('bread'), 'notes/one.md': 'One.' })
  const files = (await get()).get('bread')
  assert.deepEqual([...files.keys()], ['SKILL.md', 'notes/one.md'])
})

test('skills from one commit share one download', async t => {
  const { box, skill, get } = open(t)
  box.publish(skill, { 'SKILL.md': writeSkillText('bread') })
  const files = await get(skill, { ...skill, id: 'same-bread' })
  assert.deepEqual([...files.keys()], ['bread', 'same-bread'])
  assert.equal(box.gitCalls().filter(call => call.includes('fetch')).length, 1)
  assert.equal((await downloadSkills([], { env: {} })).size, 0)
})

test('anything unsafe or incomplete is refused as a whole', async t => {
  const { box, skill, get } = open(t)
  const cases = [
    [{ 'README.md': 'No skill file.' }, /It has no SKILL\.md/],
    [{ parts: { mode: '160000', type: 'commit', text: '' } }, /parts comes from another repository/],
    [{ '../outside.md': 'x' }, /isn't a safe file name/],
    [{ 'notes/../../outside.md': 'x' }, /isn't a safe file name/],
    [{ '/etc/outside.md': 'x' }, /isn't a safe file name/],
    [{ '.git/hooks/post-checkout': 'x' }, /isn't a safe file name/],
    [{ 'notes/.GIT/config': 'x' }, /isn't a safe file name/],
    [{ 'C:\\outside.md': 'x' }, /isn't a safe file name/],
    [{ 'Notes.md': 'x', 'notes.md': 'y' }, /would overwrite another file with the same name/],
    [{ 'notes.md': { link: '/etc/passwd' } }, /notes\.md links to something outside the skill/],
    [{ 'notes.md': { link: '../bread-two/SKILL.md' } }, /links to something outside the skill/],
    [{ 'a/notes.md': { link: '../../outside.md' } }, /links to something outside the skill/],
    // The first link leads into a folder. Climbing out of it from there would leave the skill.
    [{ folder: { link: 'deep/inside' }, 'deep/inside/x.md': 'x', 'notes.md': { link: 'folder/../../../outside.md' } }, /links to something outside the skill/],
    [{ 'odd.md': { mode: '100664', text: 'x' } }, /has an unknown file type/]
  ]
  for (const [files, message] of cases) {
    box.publish(skill, 'README.md' in files ? files : { 'SKILL.md': writeSkillText('bread'), ...files })
    await assert.rejects(get(), message, JSON.stringify(files))
    assert.deepEqual(readdirSync(box.temporary), [])
  }
})

test('Git is asked for one exact commit and never for a working copy', async t => {
  const { box, skill, get } = open(t)
  box.publish(skill, { 'SKILL.md': writeSkillText('bread') })
  await get()
  const calls = box.gitCalls()
  assert.ok(calls.every(call => call.includes('core.hooksPath=/dev/null')))
  assert.ok(!calls.some(call => ['checkout', 'clone', 'submodule', 'pull'].some(name => call.includes(name))))
  const fetch = calls.find(call => call.includes('fetch'))
  assert.deepEqual(fetch.slice(-2), [skill.repository, skill.revision])
  assert.ok(calls.find(call => call.includes('init')).includes('--template='))
})
