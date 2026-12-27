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
    'live Voice interruptions': 'voice-mode-skill',
    'learn about the kinds of things the user wants': 'learned-user-preferences'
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
  const [best] = matchSkills('Please recover missed dictation', skills)
  assert.equal(best.skill.id, 'recover-missed-speech')
  assert.deepEqual(best.words, ['recover', 'missed', 'dictation'])
})

test('small typos and unfinished words still match', () => {
  assert.equal(matchSkills('dictaton', skills)[0].skill.id, 'recover-missed-speech')
  assert.equal(matchSkills('dictat', skills)[0].skill.id, 'recover-missed-speech')
})

test('a request with nothing useful in it matches nothing', () => {
  for (const request of ['', '   ', '?!', 'please can you help me with this', 'xyzzy']) {
    assert.deepEqual(matchSkills(request, skills), [])
  }
  assert.deepEqual(matchSkills('anything', []), [])
})

test('results stay in the same order and respect the limit', () => {
  const first = matchSkills('voice', skills)
  assert.deepEqual(matchSkills('voice', [...skills].reverse()).map(r => r.skill.id), first.map(r => r.skill.id))
  assert.equal(matchSkills('voice', skills, { limit: 2 }).length, 2)
})
