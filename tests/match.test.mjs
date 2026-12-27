// Checks that ordinary requests reach the skill a person would expect.
// Run with `node --test tests/match.test.mjs`. — Claude Opus 5.6
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { matchSkills } from '../scripts/lib/match.mjs'

const { skills } = JSON.parse(readFileSync(new URL('../catalog.json', import.meta.url), 'utf8'))

test('ordinary requests reach the right skill in the real catalogue', () => {
  const expected = {
    'make replies easier to scan': 'response-preferences',
    'what should I do next': 'whats-next',
    'recover the dictation I lost': 'recover-missed-speech',
    'transcribe a voice note': 'deepgram-stt',
    'plan an air fryer dinner': 'agentic-air-frying',
    'make a Rekordbox playlist': 'agent-flow-rekordbox',
    'solder the magic wand': 'magic-wand-wiring',
    "my windows won't restore": 'repair-stay-window-layouts',
    'review my code before I commit': 'pre-commit-codex-review',
    'debug a local web app': 'local-web-debug-mode',
    'expand short links': 'repost-url-expand'
  }
  const reached = Object.fromEntries(
    Object.keys(expected).map(request => [request, matchSkills(request, skills, { limit: 1 })[0]?.skill.id])
  )
  assert.deepEqual(reached, expected)
})

test('a skill named in the request always comes first', () => {
  for (const skill of skills) {
    const [best] = matchSkills(`use ${skill.id} for this playlist and voice note`, skills)
    assert.equal(best.skill.id, skill.id)
  }
  assert.equal(matchSkills('What’s next?', skills)[0].skill.id, 'whats-next')
})

test('results say which words matched', () => {
  const [best] = matchSkills('Please repair my broken window layouts', skills)
  assert.equal(best.skill.id, 'repair-stay-window-layouts')
  assert.deepEqual(best.words, ['repair', 'broken', 'window', 'layouts'])
})

test('small typos and unfinished words still match', () => {
  assert.equal(matchSkills('rekordbx', skills)[0].skill.id, 'agent-flow-rekordbox')
  assert.equal(matchSkills('dictat', skills)[0].skill.id, 'recover-missed-speech')
})

test('a request with nothing useful in it matches nothing', () => {
  for (const request of ['', '   ', '?!', 'please can you help me with this', 'xyzzy']) {
    assert.deepEqual(matchSkills(request, skills), [])
  }
  assert.deepEqual(matchSkills('anything', []), [])
})

test('results stay in the same order and respect the limit', () => {
  const first = matchSkills('magic wand', skills)
  assert.deepEqual(matchSkills('magic wand', [...skills].reverse()).map(r => r.skill.id), first.map(r => r.skill.id))
  assert.equal(matchSkills('magic wand', skills, { limit: 2 }).length, 2)
})
