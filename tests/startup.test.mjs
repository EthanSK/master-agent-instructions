// Checks that the lines in AGENTS.md respect everything already in the file.
// Run with `node --test tests/startup.test.mjs`. — Claude Opus 5.6
import assert from 'node:assert/strict'
import { chmodSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { test } from 'node:test'
import { choosePlaces } from '../scripts/lib/places.mjs'
import { applyStartup, planStartupOff, planStartupOn, writeStartupLines } from '../scripts/lib/startup.mjs'
import { makeSandbox } from './helpers/sandbox.mjs'

const AGENTS = 'home/.codex/AGENTS.md'

function open(t) {
  const box = makeSandbox(t)
  const places = choosePlaces({ env: {}, home: box.home, cwd: box.project })
  const on = (saved = null, asked = false) => planStartupOn({ places, saved, asked })
  const off = saved => planStartupOff({ places, saved })
  return { box, places, on, off }
}

test('turning startup on and off gives back exactly the same file', t => {
  const { box, places, on, off } = open(t)
  const originals = ['', '\n', 'One line', 'One line\n', '# Rules\n\n1. First\n2. Second\n\n\n', 'Windows\r\nlines\r\n', 'Windows\r\nwithout an end', '日本語 and emoji 🎛️\n']
  for (const original of originals) {
    box.write(AGENTS, original)
    const plan = on()
    assert.equal(plan.action, 'add')
    applyStartup(plan)
    const text = box.read(AGENTS)
    assert.ok(text.startsWith(original), JSON.stringify(original))
    assert.equal(text.replaceAll('\r\n', '\n').split(writeStartupLines(places)).length, 2)
    if (original.includes('\r\n')) assert.doesNotMatch(text, /[^\r]\n/)
    assert.equal(on(plan.saved).reason, 'already on')
    applyStartup(off(plan.saved))
    assert.equal(box.read(AGENTS), original, JSON.stringify(original))
  }
})

test('a file that setup made is removed again, and one with new text stays', t => {
  const { box, on, off } = open(t)
  const plan = on()
  applyStartup(plan)
  assert.equal(off(plan.saved).action, 'delete')
  applyStartup(off(plan.saved))
  assert.ok(!box.exists(AGENTS))

  applyStartup(on())
  box.write(AGENTS, `${box.read(AGENTS)}\nAdded later.\n`)
  applyStartup(off(plan.saved))
  assert.equal(box.read(AGENTS), '\nAdded later.\n')
})

test('text written after the lines keeps its place', t => {
  const { box, on, off } = open(t)
  box.write(AGENTS, 'Before.\n')
  const plan = on()
  applyStartup(plan)
  box.write(AGENTS, `${box.read(AGENTS)}After.\n`)
  assert.equal(on(plan.saved).reason, 'already on')
  applyStartup(off(plan.saved))
  assert.equal(box.read(AGENTS), 'Before.\nAfter.\n')
})

test('a mention someone wrote by hand is enough', t => {
  const { box, on, off } = open(t)
  box.write(AGENTS, '1. Read master-agent-instructions first.\n2. Then the rest.\n')
  for (const plan of [on(), on(null, true)]) {
    assert.equal(plan.action, 'leave')
    assert.equal(plan.reason, 'mentioned')
  }
  assert.equal(off(null).action, 'none')
})

test('edited lines are left alone, and kept when they are removed', t => {
  const { box, on, off } = open(t)
  const plan = on()
  applyStartup(plan)
  box.write(AGENTS, box.read(AGENTS).replace('For written replies and live Voice', 'Only when I ask'))
  assert.equal(on(plan.saved).reason, 'edited')
  assert.equal(on(plan.saved, true).reason, 'edited')
  assert.match(off(plan.saved).edited, /Only when I ask/)
})

test('lines from an older version are updated where they are', t => {
  const { box, places, on } = open(t)
  const older = '<!-- master-agent-instructions:start -->\nOlder words.\n<!-- master-agent-instructions:end -->'
  box.write(AGENTS, `Before.\n\n${older}\n\nAfter.\n`)
  const plan = on({ block: older, before: '\n', createdFile: false, skillsDir: places.skillsDir })
  assert.equal(plan.action, 'update')
  applyStartup(plan)
  assert.equal(box.read(AGENTS), `Before.\n\n${writeStartupLines(places)}\n\nAfter.\n`)
})

test('missing or repeated markers are reported and left alone', t => {
  const { box, places, on, off } = open(t)
  const lines = writeStartupLines(places)
  const [start, end] = ['<!-- master-agent-instructions:start -->', '<!-- master-agent-instructions:end -->']
  for (const text of [lines.replace(end, ''), lines.replace(start, ''), `${lines}\n${lines}`, `${end}\n${start}`]) {
    box.write(AGENTS, text)
    assert.equal(on().reason, 'damaged')
    assert.equal(off(null).reason, 'damaged')
  }
})

test('a file that is not plain text is left alone', t => {
  const { box, on, off } = open(t)
  box.write(AGENTS, Buffer.from([0x4d, 0x79, 0xff, 0xfe, 0x00, 0x81]))
  assert.equal(on().reason, 'unreadable')
  assert.equal(off(null).reason, 'unreadable')
})

test('a linked AGENTS.md stays a link and keeps its permissions', t => {
  const { box, places, on } = open(t)
  const real = box.write('dotfiles/agents.md', 'Mine.\n')
  chmodSync(real, 0o600)
  box.link(AGENTS, 'dotfiles/agents.md')
  applyStartup(on())
  assert.match(box.snapshot()[AGENTS], /^link to /)
  assert.ok(readFileSync(real, 'utf8').includes(writeStartupLines(places)))
  assert.equal(statSync(real).mode & 0o777, 0o600)
})

test('a file that changes after the plan is not overwritten', t => {
  const { box, on } = open(t)
  box.write(AGENTS, 'Mine.\n')
  const plan = on()
  box.write(AGENTS, 'Changed.\n')
  assert.throws(() => applyStartup(plan), /changed while this was running/)
  assert.equal(box.read(AGENTS), 'Changed.\n')
})

test('an override file that Codex reads instead is pointed out', t => {
  const { box, on } = open(t)
  assert.deepEqual(on().notes, [])
  box.write('home/.codex/AGENTS.override.md', '  \n')
  assert.deepEqual(on().notes, [])
  box.write('home/.codex/AGENTS.override.md', 'Something else.\n')
  assert.deepEqual(on().notes, ['Codex reads ~/.codex/AGENTS.override.md instead of AGENTS.md while that file has text in it'])
})

test('startup on and off from the command line', t => {
  const { box } = open(t)
  const { folder } = box.download()
  box.write(AGENTS, 'Mine.\n')
  assert.equal(box.run(folder, ['startup', 'on']).code, 1)
  assert.equal(box.read(AGENTS), 'Mine.\n')
  assert.equal(box.run(folder, ['startup', 'on', '--yes']).code, 0)
  assert.match(box.run(folder, ['startup', 'on']).out, /already has the lines\nNothing to change/)
  box.write(AGENTS, box.read(AGENTS).replace('For written replies and live Voice', 'Only when I ask'))
  assert.equal(box.run(folder, ['startup', 'on', '--yes']).code, 1)

  const off = box.run(folder, ['startup', 'off', '--yes'])
  assert.equal(off.code, 0, off.err)
  assert.match(off.out, /Your version of them will be kept/)
  assert.equal(box.read(AGENTS), 'Mine.\n')
  const kept = off.out.match(/Your version of the lines is at ~\/(.+)/)[1]
  assert.match(box.read(`home/${kept}`), /Only when I ask/)
  assert.match(box.run(folder, ['status']).out, /Every chat {5}Off/)
})

test('another instructions file is remembered for turning startup off', t => {
  const { box } = open(t)
  const { folder } = box.download()
  const file = box.write('home/notes/agents.md', 'Mine.\n')
  assert.equal(box.run(folder, ['setup', '--startup-file', file, '--yes']).code, 0)
  assert.ok(!box.exists(AGENTS))
  assert.match(box.read('home/notes/agents.md'), /master-agent-instructions:start/)
  assert.equal(box.run(folder, ['startup', 'off', '--yes']).code, 0)
  assert.equal(box.read('home/notes/agents.md'), 'Mine.\n')
})

test('setup leaves a hand-written mention and its order alone', t => {
  const { box } = open(t)
  const { folder } = box.download()
  const mine = '# Startup order\n\n1. my-title-skill owns chat titles.\n2. Use `master-agent-instructions` last.\n'
  box.write(AGENTS, mine)
  const result = box.run(folder, ['setup', '--yes'])
  assert.equal(result.code, 0, result.err)
  assert.match(result.out, /already mentions master-agent-instructions, so it will be left as is/)
  assert.equal(box.read(AGENTS), mine)
  assert.match(box.run(folder, ['status']).out, /Every chat {5}Set up by hand in ~\/\.codex\/AGENTS\.md/)
  assert.equal(join(box.codexHome, 'AGENTS.md'), join(box.root, AGENTS))
})
