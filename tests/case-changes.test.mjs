// A change to the spelling of a file must respect local choices on either type of volume.
import {test} from 'node:test'
import assert from 'node:assert/strict'
import {existsSync, unlinkSync} from 'node:fs'
import {join} from 'node:path'
import {makeSandbox} from './helpers/sandbox.mjs'
import {compareSkillFiles, fingerprintAll, updateSkillFolder} from '../scripts/lib/skill-files.mjs'

test('a case change keeps a local deletion and protects independent destination files', t => {
  const box = makeSandbox(t)
  const folder = join(box.root, 'skill')
  const file = {data: Buffer.from('original'), executable: false}
  const old = fingerprintAll(new Map([['notes.md', file]]))
  const next = new Map([['Notes.md', file]])
  const original = box.write('skill/notes.md', 'original')
  const second = join(folder, 'Notes.md')
  if (!existsSync(second)) {
    box.write('skill/Notes.md', 'local')
    assert.deepEqual(compareSkillFiles(folder, next, old).conflicts, ['Notes.md'])
    unlinkSync(second)
  }
  unlinkSync(original)
  const changes = compareSkillFiles(folder, next, old)
  assert.deepEqual(changes.write, [])
  assert.deepEqual(changes.kept, ['Notes.md'])
})

test('an update leaves unrelated files beside the destination intact', t => {
  const box = makeSandbox(t)
  const folder = join(box.root, 'skill')
  const note = `skill/notes.md.incoming-${process.pid}`
  box.write(note, 'personal notes')
  const next = new Map([['notes.md', {data: Buffer.from('published'), executable: false}]])
  updateSkillFolder(folder, next, compareSkillFiles(folder, next, {}))
  assert.equal(box.read(note), 'personal notes')
  assert.equal(box.read('skill/notes.md'), 'published')
})
